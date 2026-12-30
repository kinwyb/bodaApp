import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildUIResponse, parseUIRequest } from './ui.ts';

describe('ui protocol screenshot op', () => {
  it('accepts the screenshot request op', () => {
    assert.deepEqual(parseUIRequest({ op: 'screenshot', targetID: 'tab-1', mode: 'action' }), {
      op: 'screenshot',
      targetID: 'tab-1',
      mode: 'action',
    });
  });

  it('ignores unknown ops', () => {
    assert.equal(parseUIRequest({ op: 'shot' }), null);
  });

  it('carries the screenshot file reference on the response', () => {
    const env = buildUIResponse(
      { ok: true, screenshot: { fileID: 'f-1', name: 'ui-shot.jpg', mime: 'image/jpeg' } },
      { replyTo: 'req-1', sessionID: 's-1' },
    );
    assert.equal(env.replyTo, 'req-1');
    assert.equal(env.sessionID, 's-1');
    assert.deepEqual((env.data as { screenshot?: unknown }).screenshot, {
      fileID: 'f-1',
      name: 'ui-shot.jpg',
      mime: 'image/jpeg',
    });
  });
});
