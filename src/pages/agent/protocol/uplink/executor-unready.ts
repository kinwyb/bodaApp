/** 上行命令：executor.unready（当前标签页取消数字分身执行器）。 */

import type { AgentEnvelope } from '../envelope.ts';
import { CLIENT_TYPE, KIND, newEnvelope } from '../envelope.ts';
import type { ExecutorUnreadyData } from '../payloads';

export function buildExecutorUnready(): AgentEnvelope {
  return newEnvelope({
    kind: KIND.client,
    type: CLIENT_TYPE.executorUnready,
    data: {} satisfies ExecutorUnreadyData,
  });
}
