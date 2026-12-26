import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_FRESH_MS,
  REFRESH_COOLDOWN_MS,
  REFRESH_TIMEOUT_MS,
  clearRefreshRuntimes,
  decideRefresh,
  isStale,
  refreshRuntimeOf,
  waitWithin,
} from './freshness.ts';

describe('isStale', () => {
  it('页面没接（没有 loadedAt）永远不算过期', () => {
    assert.equal(isStale(undefined, 1_000_000), false);
  });

  it('刚好等于 T 不算过期，超过才算', () => {
    const loadedAt = 1_000_000;
    assert.equal(isStale(loadedAt, loadedAt + DEFAULT_FRESH_MS), false);
    assert.equal(isStale(loadedAt, loadedAt + DEFAULT_FRESH_MS + 1), true);
  });

  it('freshForMs 可覆盖默认年龄', () => {
    const loadedAt = 1_000_000;
    assert.equal(isStale(loadedAt, loadedAt + 5_000, 10_000), false);
    assert.equal(isStale(loadedAt, loadedAt + 10_001, 10_000), true);
  });
});

describe('decideRefresh', () => {
  const loadedAt = 1_000_000;
  const staleNow = loadedAt + DEFAULT_FRESH_MS + 1;

  it('没过期就不刷', () => {
    const decision = decideRefresh({ loadedAt, now: loadedAt + 1, inFlight: false });
    assert.deepEqual(decision, { go: false, reason: 'fresh' });
  });

  it('过期且没人刷、没在冷却 → 刷', () => {
    assert.deepEqual(decideRefresh({ loadedAt, now: staleNow, inFlight: false }), { go: true });
  });

  it('已经有刷新在飞 → 不重复发，交给调用方等那一个', () => {
    const decision = decideRefresh({ loadedAt, now: staleNow, inFlight: true });
    assert.deepEqual(decision, { go: false, reason: 'in-flight' });
  });

  it('刚失败过（冷却期内）→ 不再等一次超时', () => {
    const decision = decideRefresh({
      loadedAt,
      now: staleNow,
      inFlight: false,
      lastAttemptAt: staleNow - 1_000,
    });
    assert.deepEqual(decision, { go: false, reason: 'cooldown' });
  });

  it('冷却结束 → 可以再试', () => {
    const decision = decideRefresh({
      loadedAt,
      now: staleNow,
      inFlight: false,
      lastAttemptAt: staleNow - REFRESH_COOLDOWN_MS,
    });
    assert.deepEqual(decision, { go: true });
  });
});

describe('waitWithin', () => {
  it('预算内 resolve → done', async () => {
    assert.equal(await waitWithin(Promise.resolve('ok'), 50), 'done');
  });

  it('reject → failed（刷新失败也要能继续回执）', async () => {
    assert.equal(await waitWithin(Promise.reject(new Error('boom')), 50), 'failed');
  });

  it('等不到 → timeout，且不让底下的 Promise 把测试挂住', async () => {
    assert.equal(await waitWithin(new Promise(() => {}), 10), 'timeout');
  });
});

describe('刷新运行态', () => {
  it('同一 view + 表名复用同一份运行态，跨桥对象重建不丢冷却', () => {
    const first = refreshRuntimeOf('V0001', 'data');
    first.lastAttemptAt = 123;
    const second = refreshRuntimeOf('V0001', 'data');
    assert.equal(second, first);
    assert.equal(second.lastAttemptAt, 123);
  });

  it('不同 view 互不影响', () => {
    refreshRuntimeOf('V0001', 'data').lastAttemptAt = 1;
    assert.equal(refreshRuntimeOf('V0002', 'data').lastAttemptAt, undefined);
  });

  it('页面卸载只清自己的运行态', () => {
    refreshRuntimeOf('V0003', 'data').lastAttemptAt = 1;
    refreshRuntimeOf('V0004', 'data').lastAttemptAt = 2;
    clearRefreshRuntimes('V0003');
    assert.equal(refreshRuntimeOf('V0003', 'data').lastAttemptAt, undefined);
    assert.equal(refreshRuntimeOf('V0004', 'data').lastAttemptAt, 2);
  });
});

describe('预算', () => {
  it('刷新超时必须小于后端 ui.request 的 10s 超时，留出余量', () => {
    assert.ok(REFRESH_TIMEOUT_MS <= 5_000);
  });
});
