import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { overlapsDateRange } from './date.ts';

/** 两列合成区间筛选的默认口径：行区间 [start, end] 与所选区间 [min, max] 相交 */
describe('overlapsDateRange', () => {
  const min = '2026-12-03';
  const max = '2026-12-10';

  it('命中完全落在窗口内的区间', () => {
    assert.equal(overlapsDateRange('2026-12-02', '2026-12-04', min, max), true);
  });

  it('命中跨出窗口两端的区间（包含口径会漏掉的就是这些行）', () => {
    assert.equal(overlapsDateRange('2026-12-01', '2026-12-05', min, max), true);
    assert.equal(overlapsDateRange('2026-12-06', '2026-12-12', min, max), true);
  });

  it('窗口完全在行区间之外才不命中', () => {
    assert.equal(overlapsDateRange('2026-12-01', '2026-12-02', min, max), false);
    assert.equal(overlapsDateRange('2026-12-11', '2026-12-12', min, max), false);
  });

  it('贴着边界算相交（闭区间）', () => {
    assert.equal(overlapsDateRange('2026-12-01', min, min, max), true);
    assert.equal(overlapsDateRange(max, '2026-12-12', min, max), true);
  });

  it('空的一端当无穷：结束日期没填 = 一直有效', () => {
    assert.equal(overlapsDateRange('2026-12-06', '', min, max), true);
    assert.equal(overlapsDateRange('2026-12-05', null, min, max), true);
    assert.equal(overlapsDateRange('', '2026-12-04', min, max), true);
    assert.equal(overlapsDateRange('', '', min, max), true);
  });

  it('开始日期已经晚于窗口：即使结束日期没填也不相交', () => {
    assert.equal(overlapsDateRange('2026-12-20', null, min, max), false);
  });

  it('行区间空着、窗口只给了开始日期时仍算相交', () => {
    assert.equal(overlapsDateRange('', '', min, undefined), true);
  });
});
