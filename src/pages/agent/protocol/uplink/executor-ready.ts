/** 上行命令：executor.ready（当前标签页声明成为数字分身执行器）。 */

import type { AgentEnvelope } from '../envelope.ts';
import { CLIENT_TYPE, KIND, newEnvelope } from '../envelope.ts';
import type { ExecutorReadyData } from '../payloads';

export type ExecutorReadyInput = {
  targetID: string;
  mode?: 'read' | 'action';
  uiReady: boolean;
  bridgeVersion: number;
  capabilities?: string[];
};

export function buildExecutorReady(input: ExecutorReadyInput): AgentEnvelope {
  const data: ExecutorReadyData = {
    targetID: input.targetID,
    mode: input.mode ?? 'action',
    uiReady: input.uiReady,
    bridgeVersion: input.bridgeVersion,
    capabilities: input.capabilities?.length ? input.capabilities : undefined,
  };
  return newEnvelope({ kind: KIND.client, type: CLIENT_TYPE.executorReady, data });
}
