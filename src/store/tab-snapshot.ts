import type {ViewTrailItem} from '../pages/types.ts';

/**
 * 主界面页签快照（L1 页签集合 + L2 页面参数）。
 *
 * 刷新会重建整个 JS 运行时，ContextTabs 的 keep-alive 缓存也会消失。
 * 这里把「哪些页签开着、当前激活哪个、每个页签的 view/params」写进 sessionStorage，
 * 下次挂载时恢复。
 *
 * 只恢复页签与页面入参，不恢复页面内部状态（筛选、表单草稿、滚动位置、弹窗等）——
 * 那些状态属于各页面自己的语义，不能用一个通用快照假装能恢复。
 *
 * 本模块只做纯函数，并把 Storage 作为参数注入，方便 node:test。
 */

export const TAB_SNAPSHOT_VERSION = 1;
/** 最多恢复多少个业务页签；超出的保留靠前的，当前激活页优先保留 */
export const MAX_SNAPSHOT_TABS = 30;

const STORAGE_PREFIX = 'boda_tabs';

export type TabSnapshotStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface TabSnapshotMeta {
  /** 页签唯一标识：`view` 或 `view::实例标识`，规则见 tab-key.ts */
  key: string;
  /** 菜单 View，用来解析页面组件（registry）与面包屑 */
  view: string;
  /** 菜单名（中文 source key），不要存翻译后的文本 */
  label: string;
  /** 页面运行时指定的标题（优先于 label），见 useTabTitle */
  customTitle?: string;
  /** 从根到当前菜单的层级，用于面包屑 */
  trail: ViewTrailItem[];
  /** 页面入参；必须是 JSON 可表示的简单对象 */
  params?: Record<string, unknown>;
}

export interface TabSnapshot {
  version: number;
  orgId: string;
  activeKey: string;
  tabs: TabSnapshotMeta[];
}

export interface TabSnapshotInput {
  /** 当前服务器组织；空串表示启动阶段还没拿到 */
  orgId?: string;
  activeKey?: string;
  tabs: readonly TabSnapshotMeta[];
}

export function tabSnapshotStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}.v${TAB_SNAPSHOT_VERSION}.${userId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isTrail(value: unknown): value is ViewTrailItem[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        isRecord(item) &&
        isNonEmptyString(item.view) &&
        typeof item.name === 'string',
    )
  );
}

/**
 * params 必须是 JSON 可表示的值。
 *
 * 业务页签参数本来就约定是 view + 简单对象；这里拒绝函数、Date、循环引用、NaN 等，
 * 避免一个坏页签把整份快照序列化弄坏。被拒绝的只是该页签的持久化，不影响页面本身。
 */
function isJsonSafe(value: unknown, depth = 0, seen = new Set<object>()): boolean {
  if (value === null || value === undefined) return true;
  if (depth > 12) return false;

  const type = typeof value;
  if (type === 'string' || type === 'boolean') return true;
  if (type === 'number') return Number.isFinite(value as number);
  if (type !== 'object') return false;

  const object = value as object;
  if (seen.has(object)) return false;
  seen.add(object);

  let ok = false;
  if (Array.isArray(value)) {
    ok = value.every((item) => isJsonSafe(item, depth + 1, seen));
  } else if (isPlainRecord(value)) {
    ok = Object.values(value).every((item) => isJsonSafe(item, depth + 1, seen));
  }

  seen.delete(object);
  return ok;
}

function parseTab(value: unknown): TabSnapshotMeta | null {
  if (!isRecord(value)) return null;

  const {key, view, label, customTitle, trail, params} = value;
  if (!isNonEmptyString(key) || !isNonEmptyString(view) || !isNonEmptyString(label)) {
    return null;
  }

  // 页签 key 只能是 view 本身，或 view + "::" + 实例标识。
  // 不要把本地存储里的任意字符串当成 key 直接挂到 ContextTabs 上。
  if (key !== view && !key.startsWith(`${view}::`)) return null;
  if (customTitle !== undefined && typeof customTitle !== 'string') return null;
  if (!isTrail(trail)) return null;

  const tab: TabSnapshotMeta = {key, view, label, trail};
  if (customTitle !== undefined) tab.customTitle = customTitle;

  // 兼容旧调用可能传 null 的 params；实际页面按 undefined 处理。
  if (params !== undefined && params !== null) {
    if (!isPlainRecord(params) || !isJsonSafe(params)) return null;
    tab.params = params;
  }

  return tab;
}

function limitTabs(
  tabs: TabSnapshotMeta[],
  activeKey: string,
): TabSnapshotMeta[] {
  if (tabs.length <= MAX_SNAPSHOT_TABS) return tabs;

  const kept = tabs.slice(0, MAX_SNAPSHOT_TABS);
  if (activeKey && !kept.some((tab) => tab.key === activeKey)) {
    const active = tabs.find((tab) => tab.key === activeKey);
    if (active) kept[kept.length - 1] = active;
  }
  return kept;
}

function normalizeTabs(values: readonly unknown[], activeKey: string): TabSnapshotMeta[] {
  const tabs: TabSnapshotMeta[] = [];
  const seen = new Set<string>();

  for (const value of values) {
    const tab = parseTab(value);
    if (!tab || seen.has(tab.key)) continue;
    seen.add(tab.key);
    tabs.push(tab);
  }

  return limitTabs(tabs, activeKey);
}

export function readTabSnapshot(
  storage: TabSnapshotStorage | null | undefined,
  userId: string | null | undefined,
): TabSnapshot | null {
  if (!storage || !userId) return null;

  let raw: string | null;
  try {
    raw = storage.getItem(tabSnapshotStorageKey(userId));
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== TAB_SNAPSHOT_VERSION) return null;

  const orgId = typeof parsed.orgId === 'string' ? parsed.orgId : '';
  const activeKey = typeof parsed.activeKey === 'string' ? parsed.activeKey : '';
  const values = Array.isArray(parsed.tabs) ? parsed.tabs : [];

  return {
    version: TAB_SNAPSHOT_VERSION,
    orgId,
    activeKey,
    tabs: normalizeTabs(values, activeKey),
  };
}

export function writeTabSnapshot(
  storage: TabSnapshotStorage | null | undefined,
  userId: string | null | undefined,
  input: TabSnapshotInput,
): boolean {
  if (!storage || !userId) return false;

  const activeKey = input.activeKey ?? '';
  let serialized: string;
  try {
    serialized = JSON.stringify({
      version: TAB_SNAPSHOT_VERSION,
      orgId: input.orgId ?? '',
      activeKey,
      tabs: normalizeTabs(input.tabs, activeKey),
    });
  } catch {
    return false;
  }

  try {
    storage.setItem(tabSnapshotStorageKey(userId), serialized);
    return true;
  } catch {
    return false;
  }
}

export function clearTabSnapshot(
  storage: TabSnapshotStorage | null | undefined,
  userId: string | null | undefined,
): void {
  if (!storage || !userId) return;
  try {
    storage.removeItem(tabSnapshotStorageKey(userId));
  } catch {
    // 存不下/删不掉就算了，不能因为清理快照影响退出登录
  }
}
