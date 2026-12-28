import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runCommandItem } from './commandItem.ts';
import type { CommandItem } from './CommandBar.tsx';

const command = (overrides: Partial<CommandItem>): CommandItem => ({
  key: 'cancel',
  label: '取消',
  icon: null,
  ...overrides,
});

describe('runCommandItem', () => {
  it('非分身模式把 agent 的 params 交给 onClick 预填确认框，并说明用户仍需确认', () => {
    const seen: Array<Record<string, unknown> | undefined> = [];
    const item = command({
      waitConfirm: true,
      onClick: (params) => {
        seen.push(params);
      },
    });

    const result = runCommandItem(item, { approved: false, params: { reason: '客户取消' } });

    assert.deepEqual(seen, [{ reason: '客户取消' }]);
    assert.match(String(result), /还没有生效/);
    assert.match(String(result), /已带入确认框/);
  });

  it('没有参数时不宣称预填', () => {
    const item = command({ waitConfirm: true, onClick: () => {} });
    const result = runCommandItem(item, { params: {} });
    assert.match(String(result), /还没有生效/);
    assert.doesNotMatch(String(result), /已带入确认框/);
  });

  it('审批通过后直接执行 execute，不再走 onClick', () => {
    let clicked = false;
    let executed: Record<string, unknown> | undefined;
    const item = command({
      waitConfirm: true,
      onClick: () => {
        clicked = true;
      },
      execute: (params) => {
        executed = params;
        return '已删除';
      },
    });

    const result = runCommandItem(item, { approved: true, params: { reason: '客户取消' } });

    assert.equal(result, '已删除');
    assert.equal(clicked, false);
    assert.deepEqual(executed, { reason: '客户取消' });
  });

  it('审批通过但缺少 execute 时抛错，绝不退回确认弹窗', () => {
    const item = command({ waitConfirm: true, onClick: () => {} });
    assert.throws(() => runCommandItem(item, { approved: true }), /缺少执行入口/);
  });

  it('非 waitConfirm 命令把 params 交给 onClick 并回执已执行', () => {
    let received: Record<string, unknown> | undefined;
    const item = command({
      onClick: (params) => {
        received = params;
      },
    });
    const result = runCommandItem(item, { params: { keyword: 'abc' } });
    assert.deepEqual(received, { keyword: 'abc' });
    assert.equal(result, '已执行：取消');
  });
});
