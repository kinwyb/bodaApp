/**
 * 请求追踪（HTTP 日志 + SQL 追踪）的运行时状态。
 *
 * 迁移自旧客户端的日志窗口（`Log.cs` / `Views/Dialog/HttpLog.cs`）：开关一开，请求层
 * 给每个请求的 query 追加 `sqlTrace=<guid>`，后端按这个 ID 记录本次请求执行的 SQL；
 * 界面据此展示「请求 → SQL」。与旧版的差别只有一处：SQL 不再跳浏览器看后端 HTML 页，
 * 而是直接取 `/sqltrace2` 的 JSON 自己渲染。
 *
 * 为什么状态放在 `api/` 而不是 `store/`：请求层（`api/request.ts`）要用它，而 store 会
 * 反向 import 请求层，放在 store 里必然成环。这里刻意**不含 React**，与
 * `utils/service-org.ts` 同一套做法：模块级状态 + 订阅，界面用 `useSyncExternalStore` 读。
 */

import {pickByEnv} from '@/utils/env';
import {API_BASE_URL} from '@/utils/runtime-config';

/** 一条请求记录。表格里当行数据用，所以字段都是扁平的基础类型。 */
export type HttpTraceEntry = {
    /** 自增序号，同时当表格 rowKey */
    id: number;
    /** 传给后端的 sqlTrace 值，取 SQL 时用它 */
    traceId: string;
    /** 结束时间（毫秒） */
    time: number;
    method: string;
    /** 展示用 URL：path + query，**已去掉 sqlTrace** */
    url: string;
    /** 实际请求的完整地址（含 sqlTrace），复制排查用 */
    fullUrl: string;
    /** HTTP 状态码；0 表示没拿到响应（网络异常 / 取消） */
    status: number;
    /** 后端业务码（0 = 成功）；没解析出响应体时为空 */
    code?: number;
    ok: boolean;
    /** 耗时（毫秒） */
    duration: number;
    /** 发起时激活的页签 view；空串表示工作台 / 全局请求 */
    view: string;
    /** 接口路径首段，用来按功能域归类（`/plm/knitProcess` → `plm`） */
    domain: string;
    /** 请求体（已脱敏、已截断） */
    requestBody?: string;
    /** 响应原文（已截断） */
    responseText?: string;
    /** 失败原因（网络异常、非法 JSON 这类） */
    error?: string;
    /** 是否命中 mock（dev 下没发真请求） */
    mock?: boolean;
    /** 请求体或响应被截断过 */
    truncated?: boolean;
};

/** `/sqltrace2` 数组里的一条：SQL 原文、参数、执行错误（均为后端原样字段名） */
export type SqlTraceItem = {
    SQL?: string;
    Args?: unknown[] | null;
    Err?: string | null;
};

/** 界面订阅的快照：一次变更换一个新对象，未变化时引用不变（useSyncExternalStore 的要求） */
export type HttpTraceSnapshot = {
    enabled: boolean;
    records: HttpTraceEntry[];
};

/** 开关的持久化键。默认关闭：开着会让后端为每个请求记一次 SQL，用完该关。 */
const STORAGE_KEY = 'boda_http_trace';
/** 缓冲上限：旧版是 BindingList 无上限，这里封顶，避免长时间开着吃内存 */
const MAX_RECORDS = 500;
/** 单条请求体 / 响应体的字符上限，超出截断并标记 */
export const MAX_BODY_CHARS = 8192;
/** SQL 结果缓存条数：同一个 traceID 反复点开不重复请求后端 */
const SQL_CACHE_LIMIT = 100;
/** 脱敏字段（登录的 password 是 hex，但一样是凭据） */
const SECRET_KEYS = /^(password|pwd|passwd|token|authorization)$/i;

function readEnabled(): boolean {
    try {
        return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        // 隐私模式 / 非浏览器环境：当作关闭，不影响请求
        return false;
    }
}

let enabled = readEnabled();
let records: HttpTraceEntry[] = [];
let seq = 0;
let snapshot: HttpTraceSnapshot = {enabled, records};
const listeners = new Set<() => void>();
let notifyPending = false;

function emit(): void {
    listeners.forEach((listener) => listener());
}

/**
 * 发布新快照。用 microtask 合并同一轮里的多次写入：
 * 一个页面进来并发七八个请求是常事，逐条通知会让抽屉连续重渲染。
 */
function publish(): void {
    if (notifyPending) return;
    notifyPending = true;
    queueMicrotask(() => {
        notifyPending = false;
        emit();
    });
}

/** 订阅快照变化（useSyncExternalStore 用），返回取消订阅 */
export function subscribeHttpTrace(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** 当前快照。引用稳定：没变更时返回同一个对象。 */
export function getHttpTraceSnapshot(): HttpTraceSnapshot {
    return snapshot;
}

/** 开关是否打开（请求层每次请求读一次，不缓存到调用点） */
export function isHttpTraceEnabled(): boolean {
    return enabled;
}

/**
 * 只关心开关状态的订阅快照。
 *
 * 与 `getHttpTraceSnapshot` 分开是为了顶栏那个入口按钮：它只需要知道「开着没有」，
 * 用这个布尔值当快照，记录再多也不会让它重渲染（useSyncExternalStore 按 Object.is 比较）。
 */
export function getHttpTraceEnabled(): boolean {
    return snapshot.enabled;
}

/** 开 / 关追踪。开启后立刻对后续请求生效，已记录的历史不清空。 */
export function setHttpTraceEnabled(next: boolean): void {
    if (enabled === next) return;
    enabled = next;
    try {
        localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
        // 存不了就只在本次运行内生效
    }
    snapshot = {enabled, records};
    publish();
}

/** 清空已记录（开关状态不动） */
export function clearHttpTraces(): void {
    if (records.length === 0) return;
    records = [];
    snapshot = {enabled, records};
    publish();
}

/** 追加一条记录；只在开关打开时由请求层调用。 */
export function recordHttpTrace(entry: Omit<HttpTraceEntry, 'id'>): void {
    seq += 1;
    const next = [...records, {id: seq, ...entry}];
    records = next.length > MAX_RECORDS ? next.slice(next.length - MAX_RECORDS) : next;
    snapshot = {enabled, records};
    publish();
}

/**
 * 生成 traceID。
 *
 * **不能直接用 `crypto.randomUUID`**：内网 http 页面不是安全上下文，那个方法根本不存在，
 * 直接调会抛 TypeError 把整个请求打断。退化成 UUID v4 形状的随机串 —— 后端只把它当字符串键，
 * 不校验格式。
 */
export function newTraceId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    const hex = (length: number) => {
        let out = '';
        for (let i = 0; i < length; i += 1) out += Math.floor(Math.random() * 16).toString(16);
        return out;
    };
    return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}

/**
 * 日志服务根地址：与接口**同一前缀**（`API_BASE_URL`，web/dev 是 `/v1/boda`，
 * 桌面端是本地代理的绝对地址）。
 *
 * 为什么不是「页面 origin + 根路径」：后端这两个接口挂在应用根上（`/sqltrace2`），
 * 但前端只能走已经通了的那条代理 —— 也就是 `/v1/boda`。nginx 侧把
 * `/v1/boda/sqltrace*` 剥掉前缀再转发（等价 rewrite），于是：
 *
 *   dev      `/v1/boda/sqltrace2`        → vite proxy → 后端
 *   web      `/v1/boda/sqltrace2`        → nginx → 后端
 *   桌面端   `127.0.0.1:<port>/v1/boda/…` → Go 内嵌代理 → 后端
 *
 * 三种环境共用同一条路径，不需要额外给 vite 配 `/sqltrace` 代理。
 */
function traceUrl(path: string, traceId: string): string {
    const base = API_BASE_URL.replace(/\/+$/, '');
    return `${base}${path}?traceID=${encodeURIComponent(traceId)}`;
}

/** 某次请求的 SQL 追踪**接口**地址：后端返回 JSON 数组 `[{SQL, Args, Err}]` */
export function sqlTraceApiUrl(traceId: string): string {
    return traceUrl(pickByEnv({debug: '/sqltrace2', release: '/release/sqltrace2'}), traceId);
}

/** 同一次追踪的**网页版**（后端渲染的 HTML 表格）：给人看 / 接口不可用时兜底 */
export function sqlTracePageUrl(traceId: string): string {
    return traceUrl(pickByEnv({debug: '/sqltrace', release: '/release/sqltrace'}), traceId);
}

const sqlCache = new Map<string, SqlTraceItem[]>();

/**
 * 取某次请求执行的 SQL。
 *
 * **必须用裸 fetch**：走 `request()` 会再记一条日志，开关开着时就是无限自我记录。
 * 返回空数组表示「本次请求没有 SQL」（后端给的是字面量 `null`），不是错误。
 */
export async function fetchSqlTrace(traceId: string, force = false): Promise<SqlTraceItem[]> {
    if (!force) {
        const cached = sqlCache.get(traceId);
        if (cached) return cached;
    }
    const response = await fetch(sqlTraceApiUrl(traceId), {headers: {Accept: 'application/json'}});
    if (!response.ok) {
        throw new Error(`SQL 追踪接口不可用（HTTP ${response.status}）`);
    }
    const text = (await response.text()).trim();
    let parsed: unknown = null;
    if (text) {
        try {
            parsed = JSON.parse(text);
        } catch {
            // 最常见的两种原因：网关没转发 /sqltrace2（拿回了前端 index.html），或追踪已过期
            throw new Error('SQL 追踪接口返回了非 JSON 内容（网关可能没有转发 /sqltrace2）');
        }
    }
    // 后端无记录时返回 null（不是 []），两种都归一成空数组
    const items: SqlTraceItem[] = Array.isArray(parsed)
        ? parsed
            .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
            .map((item) => ({
                SQL: typeof item.SQL === 'string' ? item.SQL : '',
                Args: Array.isArray(item.Args) ? item.Args : null,
                Err: typeof item.Err === 'string' ? item.Err : null,
            }))
            .filter((item) => item.SQL != '')
        : [];
    sqlCache.set(traceId, items);
    if (sqlCache.size > SQL_CACHE_LIMIT) {
        const oldest = sqlCache.keys().next().value;
        if (oldest !== undefined) sqlCache.delete(oldest);
    }
    return items;
}

/** 清空 SQL 缓存（清空日志时一起调，避免旧 traceID 一直占着） */
export function clearSqlTraceCache(): void {
    sqlCache.clear();
}

/**
 * 当前发起请求的页面 view，由 MainLayout 在页签切换时写入。
 *
 * 请求层只能读到「这一刻屏幕上是谁」，读不到「这个请求是哪个组件发的」——
 * 所以 keep-alive 后台页签的轮询会被记到当前显示的页上。这是已知偏差，
 * 排障时看「发起页签 + 时间」足以判断。
 */
let activeView = '';

export function setActiveView(view: string): void {
    activeView = view;
}

export function getActiveView(): string {
    return activeView;
}

/** 接口路径的功能域（首段）：`/plm/knitProcess` → `plm`；空路径返回空串 */
export function domainOf(path: string): string {
    const clean = path.split('?')[0].replace(/^\/+/, '');
    return clean.split('/')[0] ?? '';
}

/** 序列化请求体：脱敏 + 循环引用兜底。返回空串表示没有请求体。 */
export function stringifyForLog(value: unknown): string {
    if (value === undefined) return '';
    try {
        return JSON.stringify(value, (key, item) => (SECRET_KEYS.test(key) ? '***' : item));
    } catch {
        return '[无法序列化]';
    }
}

/** 按上限截断，返回是否真的截断过 */
export function truncateForLog(text: string): { text: string; truncated: boolean } {
    if (text.length <= MAX_BODY_CHARS) return {text, truncated: false};
    return {
        text: `${text.slice(0, MAX_BODY_CHARS)}\n…（已截断，原始长度 ${text.length} 字符）`,
        truncated: true,
    };
}
