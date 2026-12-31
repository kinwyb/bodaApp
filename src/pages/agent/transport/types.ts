/**
 * 传输层接口：页面/状态层只依赖这里的形状，不关心底下是 WebSocket 还是演示脚本。
 */

import type { AgentConnectionStatus } from '../types';
import type {
  AgentSessionPage,
  AgentSkillList,
  AgentStreamEvent,
  HelloInfo,
  UIRequestPayload,
  UIResponsePayload,
} from '../protocol';
import type { AppLocale } from '@/i18n';

export type AgentExecutorEvent =
  | { type: 'ready'; sessionId?: string }
  | { type: 'unready' }
  | { type: 'revoked'; reason: string }
  | { type: 'error'; code?: string; message: string };

export type AgentSendPayload = {
  /** 前端会话 key；会话还没落库时它就当后端 chatID 用 */
  conversationId: string;
  /**
   * 已落库会话的 sessionID（来自会话列表）。带了它就不再传 chatID ——
   * 服务端会用 chatID 建连接上下文，把 threadID 当 chatID 传会串到另一个对话上。
   */
  sessionId?: string;
  /** 已选中的历史 thread；服务端直接把消息投到该 thread，而不是会话里最近的 thread */
  threadId?: string;
  content: string;
  /** 指定 agent，为空用服务端默认 */
  agent?: string;
  /**
   * 已上传文件的 fileID（上传走 HTTP，见 files/client.ts）。
   * 只传 ID：文件内容不进 ws 帧，服务端按 ID 还原成 media。
   */
  fileIds?: string[];
  attachments?: { name: string; size: number }[];
  /** 本轮发送时的界面语言 */
  locale: AppLocale;
};

export type AgentHistoryQuery = {
  conversationId: string;
  /** 已落库会话的 sessionID（传了它就不传 chatID） */
  sessionId?: string;
  /** 线程标识：一个 thread 是一次完整对话，只取该线程的轮次 */
  threadID?: string;
  /** 翻页游标：只取 seq 小于该值的轮次（加载更早的消息） */
  beforeSeq?: number;
  /** 增量补发：毫秒时间戳 */
  since?: number;
  /** 每线程条数，0 用服务端默认，负数取全量 */
  limit?: number;
  /** 是否附带逐帧执行过程（默认 true：历史里要显示思考与工具链） */
  includeFrames?: boolean;
  /**
   * 响应怎么并入本地消息（前端内部用，不发给后端）：
   * replace = 首次打开整体替换，prepend = 往上翻页，append = 断线增量补发
   */
  mode?: 'replace' | 'prepend' | 'append';
  /**
   * 只读排查（前端内部用，不发给后端）：
   * 不把响应里的 sessionID 绑定到会话或续连上下文，避免查看别人的历史时改掉当前会话身份。
   */
  readOnly?: boolean;
};

/** 单轮回放：拿某一轮未截断的完整过程 */
export type AgentReplayQuery = {
  conversationId: string;
  /** 已落库会话的 sessionID（传了它就不传 chatID） */
  sessionId?: string;
  /** 轮次标识（HistoryTurn.turnID） */
  turnId: string;
  /** 续拉：只取 seq 大于该值的事件 */
  afterSeq?: number;
  limit?: number;
  /** 只读排查：不把回放响应里的 sessionID 写进会话映射 */
  readOnly?: boolean;
};

/** 会话列表查询：limit 0 用服务端默认（50），负数取全量（上限 200） */
export type AgentSessionQuery = {
  limit?: number;
  /** 翻页游标：只取最后更新时间早于该时刻（毫秒）的对话 */
  beforeLastUpdate?: number;
  /** 与 beforeLastUpdate 组成复合游标 */
  beforeThreadID?: string;
};

/** 删除一个已落库对话线程；threadID 由服务端反查所属会话并校验归属 */
export type AgentSessionDeleteQuery = {
  conversationId: string;
  threadId: string;
};

/** 回传一次审批决定；approvalId 取下行 approval.id */
export type AgentApprovalQuery = {
  conversationId: string;
  /** 已落库会话的 sessionID（传了它就不传 chatID） */
  sessionId?: string;
  approvalId: string;
  decision: 'accept' | 'decline';
};

/** 回传一次结构化提问的作答；requestId 取下行 userInput.id */
export type AgentUserInputQuery = {
  conversationId: string;
  /** 已落库会话的 sessionID（传了它就不传 chatID） */
  sessionId?: string;
  requestId: string;
  /** 按问题 ID 组织的答案；空对象表示跳过全部问题 */
  answers: Record<string, string[]>;
};

/** hello 握手信息 */
export type AgentHello = HelloInfo;

/**
 * 服务端发起的一次界面操作请求（ui.request）。
 *
 * 这是全项目唯一「服务端问、浏览器答」的通道，对应 agent 的 ui_observe / ui_act 工具。
 * 处理器必须调用 `respond` **恰好一次**：服务端在同步等待回执，不回应就是超时，
 * 模型会因此收到一条失败结果而不是拿到页面快照。
 */
export type AgentUIRequest = {
  /** 请求信封的 id，回执靠它做 replyTo */
  id: string;
  /** 会话标识，回执必须原样带回（服务端用它校验会话一致性） */
  sessionID?: string;
  payload: UIRequestPayload;
  respond: (payload: UIResponsePayload) => void;
};

export type AgentTransport = {
  kind: 'mock' | 'websocket';
  connect(): void;
  disconnect(): void;
  send(payload: AgentSendPayload): void;
  /** 拉取历史（同时让服务端订阅该会话，重连后仍能收实时事件） */
  history(query: AgentHistoryQuery): void;
  /** 拉取对话列表（session.list），结果通过 onSessions 回调 */
  sessions(query?: AgentSessionQuery): void;
  /** 拉取指定 agent 实际加载的技能，结果通过 onSkills 回调 */
  skills(agent?: string): void;
  /** 软删除一个已落库对话线程（session.delete） */
  deleteSession(query: AgentSessionDeleteQuery): void;
  /** 回放某一轮的完整执行过程（不限帧数、不截断） */
  replay(query: AgentReplayQuery): void;
  /** 中断当前会话；已知 sessionID 时带上，避免用本地 key 去推导 */
  abort(conversationId: string, sessionId?: string): void;
  /** 回传审批决定（chat.approval）；结果经 ack / approval-error 事件回到状态层 */
  approve(query: AgentApprovalQuery): void;
  /** 回传结构化提问的作答（chat.user_input）；结果经 ack / user-input-error 事件回到状态层 */
  answerUserInput(query: AgentUserInputQuery): void;
  /** 声明当前标签页为数字分身执行器；页面桥就绪后才可调用 */
  readyExecutor(): void;
  /** 取消当前标签页的数字分身执行器身份 */
  unreadyExecutor(): void;
  onEvent(listener: (event: AgentStreamEvent) => void): () => void;
  onStatusChange(listener: (status: AgentConnectionStatus) => void): () => void;
  onHello(listener: (hello: AgentHello) => void): () => void;
  onSessions(listener: (page: AgentSessionPage) => void): () => void;
  onSkills(listener: (result: AgentSkillList) => void): () => void;
  onLatency(listener: (ms: number) => void): () => void;
  /** 订阅界面操作请求（见 AgentUIRequest） */
  onUIRequest(listener: (request: AgentUIRequest) => void): () => void;
  /** 订阅执行器 ready/unready/revoked/error 结果 */
  onExecutorChange(listener: (event: AgentExecutorEvent) => void): () => void;
};
