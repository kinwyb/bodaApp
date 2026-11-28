import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CLIENT_TYPE, ERROR_CODE, SYSTEM_TYPE } from './envelope.ts';
import { parseHello } from './downlink/system.ts';
import { buildExecutorReady } from './uplink/executor-ready.ts';
import { buildExecutorUnready } from './uplink/executor-unready.ts';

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
      mode: 'read',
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
});
