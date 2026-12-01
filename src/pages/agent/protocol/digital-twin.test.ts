import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AGENT_EVENT, CLIENT_TYPE, ERROR_CODE, KIND, SYSTEM_TYPE, conversationIdOf } from './envelope.ts';
import { parseHello } from './downlink/system.ts';
import { mapLifecycleEvent } from './downlink/lifecycle.ts';
import { DIGITAL_TWIN_CONVERSATION_ID, isDigitalTwinSession } from './digital-twin.ts';
import { buildExecutorReady } from './uplink/executor-ready.ts';
import { buildExecutorUnready } from './uplink/executor-unready.ts';
import { taskSourceLabel } from '../types.ts';

describe('digital twin protocol', () => {
  it('parses digitalTwin state from hello with defaults', () => {
    const hello = parseHello({
      userID: 'Emp001',
      viewerID: 'tab-7',
      digitalTwin: { enabled: true, activeTargetID: 'tab-7', mode: 'read' },
    });
    assert.deepEqual(hello.digitalTwin, {
      enabled: true,
      activeTargetID: 'tab-7',
      mode: 'read',
    });
    assert.deepEqual(parseHello({}).digitalTwin, {
      enabled: false,
      activeTargetID: '',
      mode: '',
    });
  });

  it('builds executor ready and unready frames', () => {
    const ready = buildExecutorReady({
      targetID: 'tab-7',
      uiReady: true,
      bridgeVersion: 1,
      capabilities: ['ui.observe'],
    });
    assert.equal(ready.type, CLIENT_TYPE.executorReady);
    assert.deepEqual(ready.data, {
      targetID: 'tab-7',
      mode: 'action',
      uiReady: true,
      bridgeVersion: 1,
      capabilities: ['ui.observe'],
    });

    const unready = buildExecutorUnready();
    assert.equal(unready.type, CLIENT_TYPE.executorUnready);
    assert.deepEqual(unready.data, {});
  });

  it('keeps executor and delegation constants aligned', () => {
    assert.equal(SYSTEM_TYPE.executorRevoked, 'executor.revoked');
    assert.equal(ERROR_CODE.executorBusy, 'executor_busy');
    assert.equal(ERROR_CODE.digitalTwinDisabled, 'digital_twin_disabled');
  });

  it('routes remote user messages only into the digital twin observer feed', () => {
    const envelope = {
      v: 1,
      id: 'evt-1',
      kind: KIND.agent,
      type: AGENT_EVENT.userMessageCompleted,
      eventID: 'item-1',
      ts: Date.now(),
      data: {
        event: AGENT_EVENT.userMessageCompleted,
        role: 'user',
        content: '查询今天的预订单',
        source: { channel: 'wxcom:work', accountID: 'bot-1' },
      },
    };

    assert.deepEqual(mapLifecycleEvent(envelope.type, envelope.data, 'conv-1', envelope), []);
    assert.deepEqual(
      mapLifecycleEvent(
        envelope.type,
        envelope.data,
        DIGITAL_TWIN_CONVERSATION_ID,
        envelope,
        { includeUserMessages: true },
      ),
      [
        {
          type: 'user-message',
          conversationId: DIGITAL_TWIN_CONVERSATION_ID,
          text: '查询今天的预订单',
          eventId: 'item-1',
          source: { channel: 'wxcom:work', accountID: 'bot-1' },
        },
      ],
    );

    const started = {
      ...envelope,
      type: AGENT_EVENT.userMessageStart,
      data: { ...envelope.data, event: AGENT_EVENT.userMessageStart },
    };
    assert.deepEqual(
      mapLifecycleEvent(
        started.type,
        started.data,
        DIGITAL_TWIN_CONVERSATION_ID,
        started,
        { includeUserMessages: true },
      ),
      [
        {
          type: 'user-message',
          conversationId: DIGITAL_TWIN_CONVERSATION_ID,
          text: '查询今天的预订单',
          eventId: 'item-1',
          source: { channel: 'wxcom:work', accountID: 'bot-1' },
        },
      ],
    );
  });

  it('labels task sources without assuming every channel is WeCom', () => {
    assert.equal(taskSourceLabel({ channel: 'wxcom:work' }), '企业微信 · work');
    assert.equal(taskSourceLabel({ channel: 'feishu:main' }), '飞书 · main');
    assert.equal(taskSourceLabel({ channel: 'custom:prod' }), 'custom · prod');
    assert.equal(taskSourceLabel(undefined), '数字分身任务');
  });

  it('keeps user image media on remote observer messages', () => {
    const envelope = {
      v: 1,
      id: 'evt-img',
      kind: KIND.agent,
      type: AGENT_EVENT.userMessageCompleted,
      eventID: 'item-img',
      ts: Date.now(),
      data: {
        event: AGENT_EVENT.userMessageCompleted,
        role: 'user',
        content: '看图',
        media: [
          {
            type: 'image',
            base64: 'iVBORw0KGgo=',
            mimetype: 'image/png',
          },
        ],
        source: { channel: 'wxcom:work', accountID: 'bot-1' },
      },
    };

    assert.deepEqual(
      mapLifecycleEvent(
        envelope.type,
        envelope.data,
        DIGITAL_TWIN_CONVERSATION_ID,
        envelope,
        { includeUserMessages: true },
      ),
      [
        {
          type: 'user-message',
          conversationId: DIGITAL_TWIN_CONVERSATION_ID,
          text: '看图',
          media: [
            {
              type: 'image',
              base64: 'iVBORw0KGgo=',
              mimetype: 'image/png',
              name: undefined,
              size: undefined,
              fileId: undefined,
            },
          ],
          eventId: 'item-img',
          source: { channel: 'wxcom:work', accountID: 'bot-1' },
        },
      ],
    );
  });

  it('recognizes server digital twin sessions', () => {
    assert.equal(isDigitalTwinSession('ws_Emp001_twin_tab-7'), true);
    assert.equal(isDigitalTwinSession('ws_Emp001_conv-7'), false);
    assert.equal(
      conversationIdOf('ws_Emp001_twin_tab-7', new Map(), { userId: 'Emp001' }),
      DIGITAL_TWIN_CONVERSATION_ID,
    );
  });
});
