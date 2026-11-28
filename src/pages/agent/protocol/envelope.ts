/**
 * 传输信封与协议常量（对齐 buibuiCodex/core/ws/protocol/envelope.go）。
 *
 * 上下行统一结构：{ v, id, kind, type, sessionID, reqID, replyTo, seq, chunk, ts, data }
 * - kind 分域：client（上行）/ system（握手、应答、错误、心跳）/ agent（流式事件）
 * - 未知 kind 与未知 type 一律忽略，服务端可平滑扩展
 */

import { DIGITAL_TWIN_CONVERSATION_ID, isDigitalTwinSession } from './digital-twin.ts';

export type AgentEnvelope = {
  v: number;
  id: string;
  kind: string;
  type: string;
  sessionID?: string;
  reqID?: string;
  /**
   * 产生本帧的上游实体标识（codex item ID / callId）。
   *
   * 消息、思考、工具类帧的 start / delta / completed 共享同一个值，
   * 前端据此把同一实体的多次更新归并到一份，**不必依赖到达顺序**。
   * 审批帧不填（用 data.approval.id），系统类帧可能为空。
   */
  eventID?: string;
  replyTo?: string;
  seq?: number;
  chunk?: number;
  ts: number;
  data?: unknown;
};

export const PROTOCOL_VERSION = 1;

/** 消息域 */
export const KIND = {
  agent: 'agent',
  system: 'system',
  client: 'client',
  /** 服务端 → 浏览器的界面操作请求（反向 RPC，见 ui.ts） */
  ui: 'ui',
} as const;

/** 上行命令（kind=client） */
export const CLIENT_TYPE = {
  chatSend: 'chat.send',
  chatCancel: 'chat.cancel',
  /** 回传审批决定（允许 / 拒绝），approvalID 取下行 approval.id */
  chatApproval: 'chat.approval',
  /** 回传结构化提问的作答，requestID 取下行 userInput.id */
  chatUserInput: 'chat.user_input',
  sessionHistory: 'session.history',
  /** 拉取对话列表（一条对应一个 thread） */
  sessionList: 'session.list',
  /** 软删除一个对话线程 */
  sessionDelete: 'session.delete',
  /** 回放单轮的完整执行过程 */
  turnReplay: 'session.turn.replay',
  ping: 'ping',
  agentList: 'agent.list',
  agentSkills: 'agent.skills',
  /** 当前浏览器标签页声明可作为数字分身执行器 */
  executorReady: 'executor.ready',
  /** 当前浏览器标签页取消数字分身执行器 */
  executorUnready: 'executor.unready',
} as const;

/** 下行控制消息（kind=system） */
export const SYSTEM_TYPE = {
  hello: 'hello',
  ack: 'ack',
  pong: 'pong',
  error: 'error',
  shutdown: 'shutdown',
  /** 历史响应与上行同名 */
  sessionHistory: 'session.history',
  /** 对话列表响应与上行同名 */
  sessionList: 'session.list',
  /** 删除对话响应与上行同名 */
  sessionDelete: 'session.delete',
  /** 单轮回放响应与上行同名 */
  turnReplay: 'session.turn.replay',
  /** agent 技能列表响应与上行同名 */
  agentSkills: 'agent.skills',
  /** 当前 Web 执行器被同一用户的另一个标签页接管 */
  executorRevoked: 'executor.revoked',
} as const;

/**
 * 界面操作域：下行是 kind=ui，上行回执是 kind=client。
 *
 * 这是本项目里唯一「服务端先问、浏览器后答」的通道：agent 通过它取页面快照、
 * 下发操作命令，回执靠 replyTo 关联（对应 buibuiCodex 的 core/ws/server/ui.go）。
 */
export const UI_TYPE = {
  /** 服务端下发：observe 取快照 / act 执行命令 */
  request: 'ui.request',
  /** 浏览器回执（kind=client，replyTo 指回 ui.request 的 id） */
  response: 'ui.response',
} as const;

/** 下行流式事件（kind=agent，取值与 types.EventType 一致） */
export const AGENT_EVENT = {
  userMessageStart: 'user_message_start',
  userMessageCompleted: 'user_message_completed',
  reasoningStart: 'reasoning_start',
  reasoningDelta: 'reasoning_delta',
  reasoningCompleted: 'reasoning_completed',
  messageStart: 'message_start',
  messageDelta: 'message_delta',
  messageCompleted: 'message_completed',
  toolStart: 'tool_start',
  toolCompleted: 'tool_completed',
  /**
   * token 用量更新：delta 恒为 false、content 恒为空，
   * 只更新用量面板（同一轮会多次到达，eventID 固定是该轮的 turnID）。
   */
  tokenUsage: 'token_usage',
  error: 'error',
  approval: 'approval',
  /** 结构化提问：data.userInput 带问题列表，等待用户作答 */
  userInput: 'user_input',
  /** 挂起的请求（审批 / 提问）已落定：eventID 为请求 ID，据此收起交互卡片 */
  requestResolved: 'request_resolved',
  finished: 'finished',
} as const;

/** 错误码（protocol/envelope.go 的 Code*） */
export const ERROR_CODE = {
  badRequest: 'bad_request',
  /** 鉴权失败：token 无效或缺失 */
  unauthorized: 'unauthorized',
  /** 越权访问其他用户的会话 */
  forbidden: 'forbidden',
  unsupported: 'unsupported',
  agentNotFound: 'agent_not_found',
  skillNotFound: 'skill_not_found',
  busy: 'busy',
  tooManyClients: 'too_many_clients',
  internal: 'internal',
  /** 文件不存在或已过期（文件 HTTP 端点也用它） */
  fileNotFound: 'file_not_found',
  /** 超过单文件上限 */
  fileTooLarge: 'file_too_large',
  /** 上传写入失败 */
  uploadFailed: 'upload_failed',
  /** 上传未带文件字段 */
  fileRequired: 'file_required',
  digitalTwinDisabled: 'digital_twin_disabled',
  executorNotReady: 'executor_not_ready',
  executorTargetMismatch: 'executor_target_mismatch',
  executorBusy: 'executor_busy',
  executorNotFound: 'executor_not_found',
  identityMismatch: 'identity_mismatch',
  delegationDenied: 'delegation_denied',
} as const;

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 新建一条信封（默认划给 client 域，调用方通常只改 type/data） */
export function newEnvelope(env: {
  kind: string;
  type: string;
  sessionID?: string;
  chunk?: number;
  data?: unknown;
}): AgentEnvelope {
  const envelope: AgentEnvelope = {
    v: PROTOCOL_VERSION,
    id: uid(),
    kind: env.kind,
    type: env.type,
    ts: Date.now(),
  };
  if (env.sessionID) envelope.sessionID = env.sessionID;
  if (env.chunk !== undefined) {
    envelope.chunk = env.chunk;
    envelope.seq = env.chunk;
  }
  if (env.data !== undefined) envelope.data = env.data;
  return envelope;
}

/**
 * 从 sessionID 反解会话 key。
 *
 * 服务端会话键 = `{channel}_{userID}_{chatID}`（command.SessionKey）。
 * **channel 不是固定的**：真实后端是 `wxcom:work` 这类值，所以不能拼 `ws_` 前缀，
 * 而是用 userID 定位分隔符 `_<userID>_`，左边是 channel、右边就是 chatID ——
 * 这样 chatID 里带下划线也不会截错。
 *
 * 优先级：ack/历史里登记过的映射 → 按 userID 定位 → 兜底取最后一段。
 */
export function conversationIdOf(
  sessionID: string | undefined,
  sessions: Map<string, string>,
  identity?: { userId?: string },
): string {
  if (!sessionID) return '';
  if (isDigitalTwinSession(sessionID)) return DIGITAL_TWIN_CONVERSATION_ID;

  const mapped = sessions.get(sessionID);
  if (mapped) return mapped;

  const userId = identity?.userId;
  if (userId) {
    const marker = `_${userId}_`;
    const index = sessionID.indexOf(marker);
    if (index >= 0) return sessionID.slice(index + marker.length);
  }

  // 兜底：chatID 由前端生成（conv- 前缀、不含下划线），取最后一段
  const parts = sessionID.split('_');
  return parts[parts.length - 1] ?? '';
}

/** 展示用：把字符串压成一行，超长截断（工具参数经常是 JSON 串） */
export function clip(text: string | undefined, max: number): string | undefined {
  if (!text) return undefined;
  const oneLine = text.replace(/\s+/g, ' ').trim();
  if (!oneLine) return undefined;
  return oneLine.length > max ? `${oneLine.slice(0, max)}…` : oneLine;
}
