import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {pickPartByKeyword} from './partMatch.ts';

const parts = [
    {Code: 'A01', Name: '袖口'},
    {Code: 'A02', Name: '袖口罗纹'},
    {Code: 'B01', Name: '下摆'},
    {Code: 'B02', Name: '下摆罗纹'},
    {Code: 'C01', Name: null},
];

describe('pickPartByKeyword', () => {
    it('matches a code before a name and ignores case and surrounding spaces', () => {
        assert.equal(pickPartByKeyword(parts, ' a01 ')?.Name, '袖口');
    });

    it('matches an exact name', () => {
        assert.equal(pickPartByKeyword(parts, '袖口')?.Code, 'A01');
    });

    it('accepts a fuzzy keyword when exactly one part contains it', () => {
        assert.equal(pickPartByKeyword(parts, '下摆罗')?.Code, 'B02');
    });

    it('returns undefined when a fuzzy keyword matches multiple parts', () => {
        assert.equal(pickPartByKeyword(parts, '罗纹'), undefined);
    });

    it('returns undefined for blank input', () => {
        assert.equal(pickPartByKeyword(parts, '   '), undefined);
    });

    it('matches a part that only has a code', () => {
        assert.equal(pickPartByKeyword(parts, 'C01')?.Code, 'C01');
    });
});
