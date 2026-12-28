import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  findUIEventDefinition,
  hasWaitConfirmAutoFollow,
  matchesWaitConfirmFor,
} from './event-definition.ts';
import type { UIEventDefinition } from './types.ts';

const outcome: UIEventDefinition = {
  id: 'action.outcome',
  label: '确认结果',
  delivery: 'immediate',
  waitConfirmFor: ['cancel', 'publish'],
  payload: [
    { name: 'actionId', type: 'text', required: true },
    { name: 'outcome', type: 'text', required: true },
  ],
};

/** 确认框宿主：只描述快照，不声明事件 */
const confirmDialogHost = { events: [] };

describe('findUIEventDefinition', () => {
  it('弹窗宿主没有声明事件时回退到页面宿主（确认框打开时 action.outcome 不能丢）', () => {
    const pageHost = { events: [outcome] };
    assert.equal(findUIEventDefinition([confirmDialogHost, pageHost], 'action.outcome'), outcome);
  });

  it('弹窗和页面都声明同一事件时弹窗优先', () => {
    const dialogOutcome: UIEventDefinition = { ...outcome, label: '弹窗的结果' };
    const pageOutcome: UIEventDefinition = { ...outcome, label: '页面的结果' };
    assert.equal(
      findUIEventDefinition(
        [{ events: [dialogOutcome] }, { events: [pageOutcome] }],
        'action.outcome',
      ),
      dialogOutcome,
    );
  });

  it('都没有声明时返回 null', () => {
    assert.equal(
      findUIEventDefinition([confirmDialogHost, { events: [] }, null, undefined], 'action.outcome'),
      null,
    );
  });
});

describe('hasWaitConfirmAutoFollow', () => {
  const autoOutcome: UIEventDefinition = {
    id: 'action.outcome',
    label: '确认结果',
    delivery: 'immediate',
    autoFollow: true,
    waitConfirmFor: ['report.query'],
  };

  it('弹窗没声明事件时回退到页面的 autoFollow 声明', () => {
    assert.equal(
      hasWaitConfirmAutoFollow([confirmDialogHost, { events: [autoOutcome] }], 'report.query'),
      true,
    );
  });

  it('只认 immediate + autoFollow + 匹配 actionId', () => {
    assert.equal(hasWaitConfirmAutoFollow([{ events: [autoOutcome] }], 'cancel'), false);
    assert.equal(
      hasWaitConfirmAutoFollow([{ events: [{ ...autoOutcome, autoFollow: false }] }], 'report.query'),
      false,
    );
    assert.equal(
      hasWaitConfirmAutoFollow([{ events: [{ ...autoOutcome, delivery: 'batch' }] }], 'report.query'),
      false,
    );
  });

  it('waitConfirmFor 支持单个字符串', () => {
    const single: UIEventDefinition = { ...autoOutcome, waitConfirmFor: 'report.query' };
    assert.equal(hasWaitConfirmAutoFollow([{ events: [single] }], 'report.query'), true);
    assert.equal(hasWaitConfirmAutoFollow([{ events: [single] }], 'cancel'), false);
  });
});

describe('matchesWaitConfirmFor', () => {
  it('支持数组与单值，空 actionId 不匹配', () => {
    assert.equal(matchesWaitConfirmFor({ waitConfirmFor: ['cancel', 'publish'] }, 'cancel'), true);
    assert.equal(matchesWaitConfirmFor({ waitConfirmFor: 'cancel' }, 'cancel'), true);
    assert.equal(matchesWaitConfirmFor({ waitConfirmFor: 'cancel' }, 'publish'), false);
    assert.equal(matchesWaitConfirmFor({ waitConfirmFor: ['cancel'] }, ''), false);
    assert.equal(matchesWaitConfirmFor({}, 'cancel'), false);
  });
});
