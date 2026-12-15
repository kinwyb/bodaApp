import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {toFlag} from './boolean.ts';

describe('toFlag', () => {
    it('识别常见的是值', () => {
        assert.equal(toFlag(true), true);
        assert.equal(toFlag('true'), true);
        assert.equal(toFlag(1), true);
        assert.equal(toFlag('1'), true);
    });

    it('其余都按否处理', () => {
        assert.equal(toFlag(false), false);
        assert.equal(toFlag(0), false);
        assert.equal(toFlag('0'), false);
        assert.equal(toFlag(''), false);
        assert.equal(toFlag(null), false);
        assert.equal(toFlag(undefined), false);
    });
});
