import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { actionEffect, applyActionMode, writeActionBlocked } from './action-policy.ts';
import type { UIAction } from '../protocol/ui.ts';

const action = (id: string, effect?: UIAction['effect']): UIAction => ({ id, label: id, effect });

describe('ui action policy', () => {
  it('classifies known read and state actions', () => {
    assert.equal(actionEffect(action('order.page')), 'read');
    assert.equal(actionEffect(action('order.row')), 'read');
    assert.equal(actionEffect(action('order.filter.options')), 'read');
    assert.equal(actionEffect(action('order.filter')), 'state');
    assert.equal(actionEffect(action('order.select')), 'state');
    assert.equal(actionEffect(action('query.set')), 'state');
    assert.equal(actionEffect(action('form.setMany')), 'state');
  });

  it('defaults unknown business actions to write', () => {
    assert.equal(actionEffect(action('order.submit')), 'write');
    assert.equal(actionEffect(action('delete')), 'write');
    assert.equal(actionEffect(action('custom.read', 'read')), 'read');
  });

  it('disables writes in read mode and blocks direct invocation', () => {
    const submit = action('order.submit');
    const actions = applyActionMode([action('order.page'), submit], 'read');
    assert.equal(actions[1]?.disabled, true);
    assert.match(actions[1]?.disabledReason ?? '', /只读数字分身/);
    assert.equal(writeActionBlocked(submit, 'read'), true);
    assert.equal(writeActionBlocked(submit, 'write'), false);
  });
});
