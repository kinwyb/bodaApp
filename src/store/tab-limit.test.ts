import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {MAX_OPEN_TABS, tabsToRecycle} from './tab-limit.ts';

const tabsOf = (count: number) => Array.from({length: count}, (_, index) => ({key: `T${index}`}));

describe('tab limit', () => {
    it('未到上限时不回收旧页签', () => {
        const tabs = tabsOf(MAX_OPEN_TABS - 1);
        assert.deepEqual(tabsToRecycle(tabs, 'NEW', 'T0'), []);
    });

    it('到上限后关掉除当前激活页以外的旧页签', () => {
        const tabs = tabsOf(MAX_OPEN_TABS);
        const expected = tabs.map((tab) => tab.key).filter((key) => key !== 'T3');
        assert.deepEqual(tabsToRecycle(tabs, 'NEW', 'T3'), expected);
    });

    it('当前激活页签永远不在回收列表里', () => {
        const tabs = tabsOf(MAX_OPEN_TABS + 5);
        assert.equal(tabsToRecycle(tabs, 'NEW', 'T7').includes('T7'), false);
    });

    it('目标页签已经开着时只激活、不回收', () => {
        const tabs = tabsOf(MAX_OPEN_TABS);
        assert.deepEqual(tabsToRecycle(tabs, 'T2', 'T3'), []);
    });
});
