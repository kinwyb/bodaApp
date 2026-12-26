/**
 * 数据新鲜度：表格数据的「年龄」判定与读前刷新闸门。
 *
 * 三条定死的约定：
 *
 * 1. **只有一条判据**：`now - loadedAt > T`。不引入「页签激活触发」—— 用户频繁切页签时，
 *    激活触发会让 T 之内的切回也重查；超过 T 的切回，同一条判据自然会刷。
 * 2. **时间算术留在桥里**：模型没有时钟（快照的 `ts` 也不发给它），所以只给结论 `stale`，
 *    不给 `loadedAt`、当前时间或「数据截至几点」。
 * 3. **TTL 只判定、不触发**：定时刷新会打没人看的页签、毁掉 keep-alive 页签里没保存的编辑、
 *    让数据在用户眼前自己跳。刷新由**读**驱动（`data.page` / `data.row` 之前检查），
 *    且要过页面忙/脏的闸门与失败冷却。
 */

/** 允许的数据年龄（ms）：超过它，读之前先刷新 */
export const DEFAULT_FRESH_MS = 60_000;

/** 刷新失败后的冷却：这段时间内再来读，直接沿用旧数据，不再等一次超时 */
export const REFRESH_COOLDOWN_MS = 10_000;

/**
 * 单次刷新最多等多久。
 *
 * 后端的 ui.request 是同步等回执的（默认 10s 超时），这里必须留出余量：
 * 超时就带 stale 回执，不能拖到整条请求超时 —— 那样模型连旧数据都拿不到。
 */
export const REFRESH_TIMEOUT_MS = 4_000;

/** 快照里给模型的结论：是否过期 + 为什么没法自动刷（页面忙 / 没提供刷新） */
export type Staleness = {
  stale: boolean;
  staleReason?: string;
};

/** 这份数据是否已过期；页面没接（没有 loadedAt）一律不算过期 */
export function isStale(
  loadedAt: number | undefined,
  now: number,
  freshForMs = DEFAULT_FRESH_MS,
): boolean {
  if (loadedAt === undefined) return false;
  return now - loadedAt > freshForMs;
}

/** 读前刷新要不要发起；不发起时说明原因（测试也靠它断言） */
export type RefreshDecision =
  | { go: true }
  | { go: false; reason: 'fresh' | 'in-flight' | 'cooldown' };

export function decideRefresh(input: {
  loadedAt: number | undefined;
  now: number;
  freshForMs?: number;
  inFlight: boolean;
  lastAttemptAt?: number;
  cooldownMs?: number;
}): RefreshDecision {
  const {
    loadedAt,
    now,
    freshForMs,
    inFlight,
    lastAttemptAt,
    cooldownMs = REFRESH_COOLDOWN_MS,
  } = input;
  if (!isStale(loadedAt, now, freshForMs)) return { go: false, reason: 'fresh' };
  if (inFlight) return { go: false, reason: 'in-flight' };
  if (lastAttemptAt !== undefined && now - lastAttemptAt < cooldownMs) {
    return { go: false, reason: 'cooldown' };
  }
  return { go: true };
}

/** 一次刷新等待的结果：done = 在预算内 resolve；failed = reject；timeout = 超时（底下仍在跑） */
export type RefreshWait = 'done' | 'failed' | 'timeout';

export function waitWithin(promise: Promise<unknown>, ms = REFRESH_TIMEOUT_MS): Promise<RefreshWait> {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (outcome: RefreshWait) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(outcome);
    };
    const timer = setTimeout(() => settle('timeout'), ms);
    promise.then(
      () => settle('done'),
      () => settle('failed'),
    );
  });
}

/**
 * 读前刷新的运行态（并发共享 + 失败冷却）。
 *
 * 为什么不放在 `createTableBridge` 的闭包里：页面每次状态变化都会重建桥对象
 * （bridgeContext 变 = 新 bridge），闭包里的 in-flight / 冷却时间会跟着丢 ——
 * 刷新失败后冷却就白设了。所以按 `view + 表名` 存在模块级，跨重建存活。
 */
export type RefreshRuntime = {
  inFlight?: Promise<unknown>;
  lastAttemptAt?: number;
};

const runtimes = new Map<string, RefreshRuntime>();

export function refreshRuntimeOf(view: string, table: string): RefreshRuntime {
  const key = `${view}\u0000${table}`;
  let runtime = runtimes.get(key);
  if (!runtime) {
    runtime = {};
    runtimes.set(key, runtime);
  }
  return runtime;
}

/** 页面卸载时清掉这个 view 的运行态（由 store.registerPageHost 的注销回调调用） */
export function clearRefreshRuntimes(view: string): void {
  const prefix = `${view}\u0000`;
  for (const key of [...runtimes.keys()]) {
    if (key.startsWith(prefix)) runtimes.delete(key);
  }
}
