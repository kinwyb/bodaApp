import type {ZodType} from 'zod';
import type {ApiResponse, RequestOptions} from './types';
import {fetchParsed} from './parse';
import {API_BASE_URL} from '@/utils/runtime-config';
import {captureServiceOrg} from '@/utils/service-org';
import {getCurrentLocale} from '@/i18n';
import {
    domainOf,
    getActiveView,
    isHttpTraceEnabled,
    newTraceId,
    recordHttpTrace,
    stringifyForLog,
    truncateForLog,
} from './http-trace';

/**
 * 接口基础路径。后端接口统一带 /v1/boda 前缀。
 *
 * 取值优先级在 `@/utils/runtime-config` 里：桌面端设置窗口配过就用那条绝对地址
 * （内嵌页面没有服务器反代可用），否则用构建期值（web 部署时就是相对路径 /v1/boda）。
 */
const BASE_URL: string = API_BASE_URL;
const TOKEN_KEY = 'boda_token';
const MOCK_ENABLED = import.meta.env.DEV && import.meta.env.VITE_USE_MOCK !== 'false';

/**
 * 表示「凭证无效 / 已过期」的 code。
 * - 401 / 403：HTTP 状态码直接透传的情况；
 * - 10001：本项目后端的业务码，`{"code":10001,"errmsg":"用户未登入"}`（2026-10-12 实测）。
 */
const UNAUTHORIZED_CODES = new Set([401, 403, 10001]);

/** 接口返回 code 非 0，或网络/解析异常时抛出 */
export class ApiError extends Error {
    readonly code: number;

    constructor(code: number, errmsg: string) {
        super(errmsg || `请求失败 (code: ${code})`);
        this.name = 'ApiError';
        this.code = code;
    }
}

type SessionExpiredListener = () => void;

/**
 * 会话失效监听器。
 *
 * 请求层刻意不 import 任何 store —— 那会形成「请求 → store → 请求」的循环依赖。
 * 改为由 store 反向注册：接口拿到未授权响应时请求层只负责广播，
 * 具体怎么处理（清 token、退回登录页）交给 store 决定。
 */
let sessionExpiredListener: SessionExpiredListener | null = null;

/** 注册会话失效监听，返回注销函数 */
export function onSessionExpired(listener: SessionExpiredListener): () => void {
    sessionExpiredListener = listener;
    return () => {
        if (sessionExpiredListener === listener) sessionExpiredListener = null;
    };
}

/** 该错误是否属于「凭证失效」。网络异常、5xx、响应解析失败都不算。 */
export function isUnauthorizedError(error: unknown): boolean {
    return error instanceof ApiError && UNAUTHORIZED_CODES.has(error.code);
}

/**
 * 统一抛错出口：凭证失效时先广播再抛出。
 * 收敛到一处，避免以后新增分支时漏掉广播。
 */
function fail(code: number, errmsg: string): never {
    const error = new ApiError(code, errmsg);
    if (isUnauthorizedError(error)) sessionExpiredListener?.();
    throw error;
}

export function getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
    localStorage.removeItem(TOKEN_KEY);
}

function joinUrl(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    const base = BASE_URL.replace(/\/$/, '');
    const suffix = path.startsWith('/') ? path : `/${path}`;
    return `${base}${suffix}`;
}

/**
 * query 与 form body 共用的取值规则：跳过空值，日期转 ISO 串，数组按重复键展开。
 * 两者只差「输出到 URL 还是请求体」，规则必须一致，所以抽出来一份。
 */
function appendParams(search: URLSearchParams, source: Record<string, unknown>): void {
    Object.entries(source).forEach(([key, value]) => {
        if (value === undefined || value === null || value === '') return;
        if (Array.isArray(value)) {
            value.forEach((item) => search.append(key, String(item)));
        } else if (value instanceof Date) {
            search.append(key, value.toISOString());
        } else {
            search.append(key, String(value));
        }
    });
}

function buildQuery(params?: RequestOptions['params']): string {
    if (!params) return '';
    const search = new URLSearchParams();
    appendParams(search, params as Record<string, unknown>);
    const qs = search.toString();
    return qs ? `?${qs}` : '';
}

/** 表单编码的请求体（application/x-www-form-urlencoded） */
function buildFormBody(body: unknown): string {
    if (typeof body !== 'object' || body === null) return String(body);
    const search = new URLSearchParams();
    appendParams(search, body as Record<string, unknown>);
    return search.toString();
}

/**
 * 统一请求入口。所有服务都通过 method + path + 参数调用，
 * 返回值固定为 { code, data, errmsg?, page? }，code 非 0 时抛 ApiError。
 *
 * 打开「请求日志」时额外做两件事（见 ./http-trace）：
 * - 给 query 追加 `sqlTrace=<guid>`，后端按它记录本次请求执行的 SQL；
 * - 把请求 / 响应收进内存缓冲，供工作台的日志抽屉查看。
 * 开关关闭时这里的行为与以前完全一致（不生成 ID、不记录）。
 */
export async function request<T = unknown>(
    method: string,
    path: string,
    options: RequestOptions = {},
): Promise<ApiResponse<T>> {
    const {params, body, headers, signal, contentType = 'json'} = options;
    const upperMethod = method.toUpperCase();
    // GET / DELETE 的查询条件放在 URL query 中，其余方法放在 body
    const useQuery = upperMethod === 'GET' || upperMethod === 'DELETE' || upperMethod === 'HEAD' || upperMethod === 'POST';
    const queryString = useQuery ? buildQuery(params) : '';

    /*
     * 追踪。ID 拼在 query 上而不是请求头：后端读的是 `sqlTrace` 查询参数（旧客户端同样做法，
     * 用 `sqlTrace=` 拼在 URL 上）。POST 的查询条件本来也走 query，所以不分方法。
     */
    const traceId = isHttpTraceEnabled() ? newTraceId() : '';
    const tracedQuery = traceId
        ? `${queryString}${queryString ? '&' : '?'}sqlTrace=${encodeURIComponent(traceId)}`
        : queryString;
    const startedAt = performance.now();
    const displayUrl = `${path}${queryString}`;
    const fullUrl = `${joinUrl(path)}${tracedQuery}`;
    const requestView = getActiveView();
    const requestDomain = domainOf(path);
    let recorded = false;

    /**
     * 记录的收口。每个出口（成功 / 业务失败 / HTTP 失败 / 非法 JSON / 网络异常 / mock）
     * 都必须过这里 —— 最该看的恰恰是失败请求，漏记等于白开。
     *
     * `recorded` 保证同一条请求只记一次：失败分支先记再抛出，外层的 catch 会再调一次。
     */
    const finish = (outcome: {
        ok: boolean;
        status?: number;
        code?: number;
        responseText?: string;
        error?: string;
        mock?: boolean;
    }): void => {
        if (recorded || !traceId) return;
        recorded = true;
        const requestBody = truncateForLog(stringifyForLog(body));
        const responseBody = outcome.responseText === undefined
            ? undefined
            : truncateForLog(outcome.responseText);
        recordHttpTrace({
            traceId,
            time: Date.now(),
            method: upperMethod,
            url: displayUrl,
            fullUrl,
            status: outcome.status ?? 0,
            code: outcome.code,
            ok: outcome.ok,
            duration: Math.round(performance.now() - startedAt),
            view: requestView,
            domain: requestDomain,
            requestBody: requestBody.text || undefined,
            responseText: responseBody?.text,
            error: outcome.error,
            mock: outcome.mock,
            truncated: requestBody.truncated || responseBody?.truncated || undefined,
        });
    };

    if (MOCK_ENABLED) {
        const {mockRequest} = await import('./mock');
        const mocked = await mockRequest<T>({
            method: upperMethod,
            path,
            params: useQuery ? params : undefined,
            body,
        });
        if (mocked) {
            finish({
                ok: mocked.code === 0,
                status: 200,
                code: mocked.code,
                responseText: stringifyForLog(mocked),
                mock: true,
            });
            if (mocked.code !== 0) {
                fail(mocked.code, mocked.errmsg ?? '请求失败');
            }
            return mocked;
        }
    }

    const useForm = contentType === 'form';
    const token = getToken();
    try {
        const response = await fetch(fullUrl, {
            method: upperMethod,
            headers: {
                'Content-Type': useForm
                    ? 'application/x-www-form-urlencoded'
                    : 'application/json',
                'Accept-Language': getCurrentLocale(),
                // ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(token ? {token: `${token}`} : {}),
                ...headers,
            },
            body: body === undefined ? undefined : useForm ? buildFormBody(body) : JSON.stringify(body),
            signal,
        });

        // 服务器组织随响应头下发（nginx 的 Service-Org）。在判定成败之前先捕获，
        // 这样 401/502 这类响应（nginx 带 always 也会加头）同样能确定当前组织。
        captureServiceOrg(response.headers);

        /*
         * 读 text 而不是 json：`Response.json()` 只能读一次，而我们还要把原文留进日志。
         * 空 body 时 `JSON.parse('')` 抛错，与原实现的 `json()` 行为一致。
         */
        const responseText = await response.text();

        if (!response.ok) {
            const message = `网络请求失败：${response.status} ${response.statusText}`;
            finish({ok: false, status: response.status, responseText, error: message});
            fail(response.status, message);
        }

        let payload: ApiResponse<T>;
        try {
            payload = JSON.parse(responseText) as ApiResponse<T>;
        } catch {
            finish({ok: false, status: response.status, responseText, error: '响应内容不是合法的 JSON'});
            fail(-1, '响应内容不是合法的 JSON');
        }

        if (typeof payload?.code !== 'number') {
            finish({ok: false, status: response.status, responseText, error: '响应格式不符合约定'});
            fail(-1, '响应格式不符合约定');
        }
        if (payload.code !== 0) {
            const message = payload.errmsg ?? '请求失败';
            finish({ok: false, status: response.status, code: payload.code, responseText, error: message});
            fail(payload.code, message);
        }
        finish({ok: true, status: response.status, code: payload.code, responseText});
        return payload;
    } catch (error) {
        // 走到这里可能是网络异常 / 取消，也可能是上面 fail() 抛出的 ApiError（已记过，跳过）
        finish({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
            code: error instanceof ApiError ? error.code : undefined,
        });
        throw error;
    }
}

/** 二进制响应：导出接口直接返回文件流，不能再走 request 的 JSON 解析 */
export type BlobResponse = {
    blob: Blob;
    headers: Headers;
};

/**
 * GET 二进制文件。
 *
 * 保留 request 的统一边界：token、Accept-Language、Service-Org 捕获，
 * 以及 401/403/10001 的会话失效广播；只是响应体按 Blob 读，不做 JSON 解析。
 * 二进制响应不写 HTTP 日志（日志体按文本展示），其余请求行为与 request 一致。
 */
export async function requestBlob(
    path: string,
    options: Pick<RequestOptions, 'params' | 'headers' | 'signal'> = {},
): Promise<BlobResponse> {
    const {params, headers, signal} = options;
    const token = getToken();
    const response = await fetch(`${joinUrl(path)}${buildQuery(params)}`, {
        method: 'GET',
        headers: {
            'Accept-Language': getCurrentLocale(),
            ...(token ? {token: `${token}`} : {}),
            ...headers,
        },
        signal,
    });

    captureServiceOrg(response.headers);
    if (!response.ok) {
        let message = `网络请求失败：${response.status} ${response.statusText}`;
        try {
            const payload = await response.json() as {errmsg?: string; message?: string};
            message = payload.errmsg ?? payload.message ?? message;
        } catch {
            // 错误体不是 JSON 时保留状态码文案
        }
        fail(response.status, message);
    }

    // 后端业务失败仍可能返回 200 + JSON；正常文件流不会走这里
    if ((response.headers.get('Content-Type') ?? '').includes('application/json')) {
        const payload = await response.json() as {code?: number; errmsg?: string};
        fail(payload.code ?? -1, payload.errmsg ?? '接口没有返回文件');
    }

    return {blob: await response.blob(), headers: response.headers};
}

/** 按 HTTP 方法封装的快捷调用 */
export const http = {
    get: <T = unknown>(path: string, params?: RequestOptions['params'], options?: Omit<RequestOptions, 'params' | 'body'>) =>
        request<T>('GET', path, {params, ...options}),
    post: <T = unknown>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>) =>
        request<T>('POST', path, {body, ...options}),
    put: <T = unknown>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>) =>
        request<T>('PUT', path, {body, ...options}),
    patch: <T = unknown>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>) =>
        request<T>('PATCH', path, {body, ...options}),
    delete: <T = unknown>(path: string, params?: RequestOptions['params'], options?: Omit<RequestOptions, 'params'>) =>
        request<T>('DELETE', path, {params, ...options}),

    /*
     * 以下五个是带 schema 的变体，命名规则就是原方法名 + Schema。
     * 与原生方法的唯一区别：紧跟 path 多一个 `schema` 参数，其余位置一一对应。
     * 响应体先按 schema 校验/转换再返回；data 为 null/undefined 时跳过校验
     * （后端用 null 表示「没查到」，不是错误）。数组传 `XxxSchema.array()`，
     * 单体传 `XxxSchema` —— 类型由 schema 自动推导，写错编译期就报。
     */
    getSchema: <T>(path: string, schema: ZodType<T>, params?: RequestOptions['params'], options?: Omit<RequestOptions, 'params' | 'body'>) =>
        fetchParsed(request('GET', path, {params, ...options}), schema),
    postSchema: <T>(path: string, schema: ZodType<T>, body?: unknown, options?: Omit<RequestOptions, 'body'>) =>
        fetchParsed(request('POST', path, {body, ...options}), schema),
    putSchema: <T>(path: string, schema: ZodType<T>, body?: unknown, options?: Omit<RequestOptions, 'body'>) =>
        fetchParsed(request('PUT', path, {body, ...options}), schema),
    patchSchema: <T>(path: string, schema: ZodType<T>, body?: unknown, options?: Omit<RequestOptions, 'body'>) =>
        fetchParsed(request('PATCH', path, {body, ...options}), schema),
    deleteSchema: <T>(path: string, schema: ZodType<T>, params?: RequestOptions['params'], options?: Omit<RequestOptions, 'params'>) =>
        fetchParsed(request('DELETE', path, {params, ...options}), schema),
};

/**
 * 错误消息转换
 * @param error
 * @param defaultMsg
 * @constructor
 */
export const ErrorMessage = (error: any, defaultMsg: string) => {
    return error instanceof ApiError ? error.message : defaultMsg;
}
