import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {
  AGENT_SESSION_ID_STORAGE_KEY,
  AGENT_VIEWER_ID_STORAGE_KEY,
  resetAgentSession,
} from './agent-session.ts';
import type {AgentSessionStorage} from './agent-session.ts';

class MemoryStorage implements AgentSessionStorage {
  values = new Map<string, string>();

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

describe('resetAgentSession', () => {
  it('clears agent session and viewer ids while keeping other keys', () => {
    const storage = new MemoryStorage();
    storage.values.set(AGENT_SESSION_ID_STORAGE_KEY, 'ws_user_chat');
    storage.values.set(AGENT_VIEWER_ID_STORAGE_KEY, 'viewer-1');
    storage.values.set('buibui.agent.executor-enabled', 'true');

    resetAgentSession(storage);

    assert.equal(storage.values.has(AGENT_SESSION_ID_STORAGE_KEY), false);
    assert.equal(storage.values.has(AGENT_VIEWER_ID_STORAGE_KEY), false);
    assert.equal(storage.values.get('buibui.agent.executor-enabled'), 'true');
  });

  it('ignores missing storage', () => {
    assert.doesNotThrow(() => resetAgentSession(null));
    assert.doesNotThrow(() => resetAgentSession(undefined));
  });
});
