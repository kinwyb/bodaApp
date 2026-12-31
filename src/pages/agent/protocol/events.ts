/**
 * 语义事件：协议报文翻译成「界面能直接吃的动作」。
 *
 * 传输层（transport/）产出这些事件，状态层（chat/）消费它们；
 * 页面永远不接触 envelope / kind / type 这些协议概念。
 */

import type {
  AgentApproval,
  AgentHistoryThread,
  AgentMedia,
  AgentSource,
  AgentTokenUsage,
  AgentToolStep,
  AgentUserInput,
} from '../types';

/** 下行映射选项：普通聊天由本地插入用户消息，数字分身观测流才回放远端用户消息。 */
export type AgentMapContext = {
  includeUserMessages?: boolean;
};

/** 媒体来源：实时帧 / 历史重建。自动预览只接受 live。 */
export type AgentMediaOrigin = 'live' | 'history';

export type AgentStreamEvent =
  /** 一条回答开始（message_start）；reqID 用于和历史轮次对齐。 */
  | { type: 'reply-start'; conversationId: string; reqID?: string }
  /**
   * 正文增量；replace=true 表示 data.delta=false，是全量内容。
   * eventId 是上游实体（codex item）标识：换 id 说明是同一轮里的另一段正文。
   */
  | {
      type: 'text';
      conversationId: string;
      text: string;
      replace: boolean;
      eventId?: string;
      /** 该段已结束（completed 帧）：结束流式光标 */
      done?: boolean;
    }
  | {
      type: 'reasoning';
      conversationId: string;
      text: string;
      replace: boolean;
      eventId?: string;
      /** 这段思考已结束：折叠块的转圈据此停下 */
      done?: boolean;
    }
  /** 数字分身任务来自远端渠道，由服务端 user_message_completed 帧还原成用户气泡。 */
  | {
      type: 'user-message';
      conversationId: string;
      text: string;
      media?: import('../types').AgentMedia[];
      eventId?: string;
      source?: import('../types').AgentTaskSource;
    }
  /** 工具调用的一步（tool_start → loading，tool_completed → success/error） */
  | { type: 'tool'; conversationId: string; step: AgentToolStep }
  | { type: 'approval'; conversationId: string; approval: AgentApproval }
  /**
   * 审批回传失败（服务端拒绝或连接错误）：把这条审批从「已表态」退回 pending，
   * 让用户能重试；具体原因交给全局错误提示。
   */
  | { type: 'approval-error'; conversationId: string; approvalId: string; message: string }
  /** 结构化提问到达（user_input 帧）：渲染问题列表，等待用户作答 */
  | { type: 'user-input'; conversationId: string; userInput: AgentUserInput }
  /** 作答回传失败：把这条提问退回 pending 让用户能重试 */
  | { type: 'user-input-error'; conversationId: string; requestId: string; message: string }
  /**
   * 挂起的请求已落定（request_resolved 帧）：已作答 / 超时自动落空 / turn 中断。
   * requestId 匹配审批或提问，把仍是 pending 的那条置为 expired。
   */
  | { type: 'request-resolved'; conversationId: string; requestId: string }
  | { type: 'media'; conversationId: string; media: AgentMedia[]; origin: AgentMediaOrigin }
  | { type: 'sources'; conversationId: string; sources: AgentSource[] }
  /**
   * token 用量更新（token_usage 帧）。
   *
   * 与其他事件不同，它**不影响消息内容**：只更新输入框下方的用量面板。
   * 同一轮会多次到达（每次模型调用后一次），整体覆盖即可。
   */
  | { type: 'usage'; conversationId: string; usage: AgentTokenUsage }
  /**
   * 历史消息：
   * - replace 首次打开整体替换
   * - prepend 往上翻页（插到前面）
   * - append  断线增量补发（接在后面）
   *
   * frames 是「与实时流同构」的逐帧过程（思考 / 工具 / 审批 / 错误），
   * 同一轮共享 reqID，状态层按它还原出带过程的消息，比 turns 的问答摘要完整。
   */
  | {
      type: 'history';
      conversationId: string;
      threads: AgentHistoryThread[];
      frames: import('./envelope').AgentEnvelope[];
      /** 有轮次的过程被服务端截断（可通过 replay 拉完整版） */
      framesTruncated: boolean;
      mode: 'replace' | 'prepend' | 'append';
    }
  /** 单轮完整过程回放（session.turn.replay 的响应） */
  | {
      type: 'replay';
      conversationId: string;
      turnId: string;
      frames: import('./envelope').AgentEnvelope[];
      hasMore: boolean;
      nextAfterSeq?: number;
      truncated: boolean;
    }
  /** 一轮回答结束（finished） */
  | { type: 'reply-done'; conversationId: string }
  /**
   * 服务端确认了这条会话的 sessionID（来自 ack / 历史响应）。
   *
   * 状态层据此把本地草稿和「会话列表」里的同一条对上：
   * 草稿没有 threadID，靠 sessionID 才能认领自己在列表里的那一项，避免刷新列表后重复出现。
   */
  | { type: 'session-bound'; conversationId: string; sessionId: string; reqID?: string }
  /** 服务端确认对话已软删除 */
  | { type: 'session-deleted'; conversationId: string; threadId: string }
  /** 删除失败，保持列表项不变并把原因交给全局错误提示 */
  | { type: 'session-delete-error'; conversationId: string; threadId: string; message: string }
  /** 当前 agent 的技能列表读取失败；不影响聊天连接本身 */
  | { type: 'skills-error'; agent?: string; message: string }
  /** 历史消息加载失败（手动按 ID 加载时参数无效、越权等） */
  | { type: 'history-error'; conversationId: string; message: string }
  /** 单轮完整过程回放失败 */
  | { type: 'replay-error'; conversationId: string; message: string }
  /** conversationId 为空表示连接级错误 */
  | { type: 'error'; conversationId: string; message: string };

/** 单个下行事件处理函数的签名；返回 undefined 表示「不是我的事件」 */
export type AgentEventHandler = (
  name: string,
  data: import('./payloads').AgentEventData,
  conversationId: string,
  /** 原始信封，用来取 eventID（按实体归并需要的） */
  envelope: import('./envelope').AgentEnvelope,
  /** 映射上下文；普通聊天与数字分身观测流共用同一套 handler。 */
  context?: AgentMapContext,
) => AgentStreamEvent[] | undefined;
