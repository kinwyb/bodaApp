/**
 * Agent 对话状态（业务逻辑层）。
 *
 * 上游是 transport 产出的语义事件，下游是页面 ——
 * 这里不出现任何协议字段，也不 import 任何 antd / x 组件。
 *
 * 命名沿用项目约定：带 use 的才是 hook，纯函数不带 use。
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type {
  AgentConnectionStatus,
  AgentConversation,
  AgentDigitalTwinState,
  AgentExecutorStatus,
  AgentInfo,
  AgentMedia,
  AgentMessage,
  AgentAttachment,
  AgentSkill,
  AgentTokenUsage,
} from '../types';
import type { AgentSendPayload } from '../transport';
import { agentTransportMode, createAgentTransport } from '../transport';
import { getCurrentLocale } from '@/i18n';
import {
  clearWaitConfirms,
  consumeWaitConfirm,
  createUIRequestHandler,
  isUIWorkbenchReady,
  registerUIEventSink,
  setUIEventCaptureEnabled,
} from '../ui-bridge';
import type { UIEventDefinition } from '../ui-bridge';
import {
  composeUIEventMessage,
  DIGITAL_TWIN_CONVERSATION_ID,
  isDigitalTwinSession,
  mediaUrlOf,
} from '../protocol';
import { composeSteerMessage, steerGuidanceOf } from '../commands';
import { createInitialConversations } from '../mock/fixtures';
import type { AgentChatState } from './actions';
import { createConversation, DEFAULT_LABEL, nextMessageKey } from './actions';
import { chatReducer } from './reducer';
import { createStreamBuffer } from './stream-buffer';
import {
  mergeUIEvent,
  UI_EVENT_BATCH_THRESHOLD,
  type BufferedUIEvent,
} from './ui-event-buffer';

const EXECUTOR_DESIRED_STORAGE_KEY = 'buibui.agent.executor-enabled';

function readExecutorDesired(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(EXECUTOR_DESIRED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeExecutorDesired(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) window.sessionStorage.setItem(EXECUTOR_DESIRED_STORAGE_KEY, 'true');
    else window.sessionStorage.removeItem(EXECUTOR_DESIRED_STORAGE_KEY);
  } catch {
    // 隐私模式下不能持久化，不影响本次连接。
  }
}

/**
 * 发送时使用的 agent。
 *
 * 已知历史 thread 时以 thread 自己的 agent 为准；如果列表里没带 agent，
 * 宁可省略让服务端从 thread 反查，也不能用顶栏当前值去覆盖另一个 agent 的上下文。
 */
function sendAgentOf(conversation: AgentConversation | undefined, selected: string): string | undefined {
  if (conversation?.agent) return conversation.agent;
  if (conversation?.threadId) return undefined;
  return selected || undefined;
}

function createInitialState(): AgentChatState {
  // 两种模式都默认打开空白新对话。演示模式额外保留几条演示会话；
  // 真实模式的历史由用户从会话列表主动打开，不在首屏自动续接最近会话。
  if (agentTransportMode() === 'mock') {
    const conversations = createInitialConversations();
    const draft = createConversation();
    return { conversations: [draft, ...conversations], activeKey: draft.key };
  }
  const conversation = createConversation();
  return { conversations: [conversation], activeKey: conversation.key };
}

function createDigitalTwinState(): AgentChatState {
  const conversation: AgentConversation = {
    key: DIGITAL_TWIN_CONVERSATION_ID,
    label: '数字分身观测台',
    group: '',
    updatedAt: Date.now(),
    messages: [],
  };
  return { conversations: [conversation], activeKey: conversation.key };
}

export type AgentChatApi = {
  conversations: AgentConversation[];
  activeConversation: AgentConversation;
  activeKey: string;
  connection: AgentConnectionStatus;
  /** 当前用的传输方式：mock = 演示脚本，websocket = 已连后端 */
  mode: 'mock' | 'websocket';
  /** 当前会话是否有回答正在生成 */
  streaming: boolean;
  /** 当前会话是否还有更早的历史（决定要不要显示「加载更早」） */
  hasMore: boolean;
  /**
   * 当前会话的 token 用量（输入框下方展示）。
   *
   * 实时 `token_usage` 帧、`session.history` 与 `session.list` 三路合流；
   * 从来没产生过用量时（新对话 / 老数据没记录）为 undefined。
   */
  usage?: AgentTokenUsage;
  /**
   * 数字分身任务流的 token 用量。
   *
   * 分身事件走独立的 twinState，不能拿普通会话的 usage 顶替；
   * 观测台底部状态条用它，历史回看时则用所选会话自己的 usage。
   */
  twinUsage?: AgentTokenUsage;
  /** 历史请求进行中 */
  historyLoading: boolean;
  /** 后端 hello 下发的 agent 列表 */
  agents: AgentInfo[];
  /** 当前 agent 实际加载、且已启用的技能 */
  skills: AgentSkill[];
  /** 当前 agent 的技能列表加载中 */
  skillsLoading: boolean;
  /** 当前连接的用户身份（token 解析而来），mock 下为 mock-user */
  userId: string;
  /** 当前标签页标识 */
  viewerId: string;
  /** 服务端 hello 下发的当前对话（诊断用；本地会话 key 始终以本地为准） */
  serverChatId: string;
  /** 当前页面是否为同一用户的后续临时会话 */
  temporary: boolean;
  /** 服务端下发的数字分身能力 */
  digitalTwin: AgentDigitalTwinState;
  /** 用户是否希望当前标签页作为数字分身执行器 */
  executorEnabled: boolean;
  /** 当前标签页执行器状态 */
  executorStatus: AgentExecutorStatus;
  /** 数字分身实时任务流，独立于普通聊天历史。 */
  twinMessages: AgentMessage[];
  /** 执行器状态说明（用于按钮提示） */
  executorMessage: string;
  setExecutorEnabled: (enabled: boolean) => void;
  /** 当前选中的 agent */
  agent: string;
  setAgent: (name: string) => void;
  /** 用户是否手动开启了当前会话的界面联动 */
  uiFollow: boolean;
  setUIFollow: (enabled: boolean) => void;
  /** 心跳往返延迟（毫秒），未连真实服务时为 undefined */
  latency?: number;
  /** 连接级错误（投不到具体会话的那些） */
  lastError: string;
  clearError: () => void;
  /** 会话列表加载中 */
  sessionsLoading: boolean;
  /** 会话列表还有更早的（服务端 hasMore） */
  sessionsHasMore: boolean;
  /** 正在等待服务端确认删除的会话 key */
  deletingConversationKeys: string[];
  /** 重新拉会话列表（打开会话浮层时调） */
  refreshSessions: () => void;
  /** 翻页：拉更早的会话 */
  loadMoreSessions: () => void;
  /** 手动重连（鉴权失败或断线后） */
  reconnect: () => void;
  switchConversation: (key: string) => void;
  /** 按历史记录 ID 加载完整对话（与从会话列表打开历史同一条加载流程） */
  loadHistoryById: (id: string) => void;
  createConversation: () => void;
  renameConversation: (key: string, label: string) => void;
  deleteConversation: (key: string) => void;
  clearMessages: () => void;
  loadMore: () => void;
  /** 拉某一轮的完整过程（历史被截断时用） */
  replayTurn: (turnId: string) => void;
  send: (text: string, attachments?: AgentMessage['attachments']) => void;
  /** 在回答生成中补充一条 `/steer` 引导，不新建空回答气泡 */
  steer: (text: string, attachments?: AgentMessage['attachments']) => void;
  abort: () => void;
  /** 回传审批决定（允许 / 拒绝）；先乐观记进时间线，回传失败会退回 pending */
  respondApproval: (approvalId: string, decision: 'accept' | 'decline') => void;
  /** 分身观测台的审批表态；与普通会话分开，避免把决定发到错误会话 */
  respondTwinApproval: (approvalId: string, decision: 'accept' | 'decline') => void;
  /** 回传结构化提问的作答；空 answers 表示跳过。先乐观记录，回传失败退回 pending */
  respondUserInput: (requestId: string, answers: Record<string, string[]>) => void;
  retry: (messageKey: string) => void;
};

export type AgentChatOptions = {
  /**
   * 当前活动会话收到实时媒体时回调。
   *
   * 历史加载与回放不会触发；只用于打开文件面板，不参与消息状态。
   */
  onLiveMedia?: (media: AgentMedia[], conversationId: string, agent?: string) => void;
};

export function useAgentChat(options: AgentChatOptions = {}): AgentChatApi {
  const [state, dispatch] = useReducer(chatReducer, undefined, createInitialState);
  const [twinState, twinDispatch] = useReducer(chatReducer, undefined, createDigitalTwinState);
  const twinStateRef = useRef(twinState);
  useEffect(() => {
    twinStateRef.current = twinState;
  }, [twinState]);
  const [connection, setConnection] = useState<AgentConnectionStatus>('idle');
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [agent, setAgentState] = useState('');
  const [skills, setSkills] = useState<AgentSkill[]>([]);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [userId, setUserId] = useState('');
  const [viewerId, setViewerId] = useState('');
  const [serverChatId, setServerChatId] = useState('');
  const [temporary, setTemporary] = useState(false);
  const [digitalTwin, setDigitalTwin] = useState<AgentDigitalTwinState>({
    enabled: false,
    activeTargetID: '',
    mode: '',
  });
  const [executorEnabled, setExecutorEnabledState] = useState(readExecutorDesired);
  const [executorStatus, setExecutorStatus] = useState<AgentExecutorStatus>('off');
  const [executorMessage, setExecutorMessage] = useState('');
  const [latency, setLatency] = useState<number | undefined>(undefined);
  const [lastError, setLastError] = useState('');
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsHasMore, setSessionsHasMore] = useState(false);
  const [deletingConversationKeys, setDeletingConversationKeys] = useState<string[]>([]);
  // 传输方式是构建期就能确定的（看有没有配 VITE_AGENT_WS_URL），不需要 state
  const mode = agentTransportMode();

  const transportRef = useRef<ReturnType<typeof createAgentTransport> | null>(null);
  /** 供事件回调/命令读取最新状态（事件回调只注册一次，不能闭包旧 state） */
  const stateRef = useRef(state);
  /** send / retry 要读当前 agent，但它们的 useCallback 依赖是空的 */
  const agentRef = useRef(agent);
  /** 文字增量缓冲：send / retry 会动到「正在生成的那条消息」，动手前先把缓冲落地 */
  const streamBufferRef = useRef<ReturnType<typeof createStreamBuffer> | null>(null);
  /** 会话列表的复合翻页游标（服务端给什么就原样回传什么） */
  const sessionsCursorRef = useRef<{ beforeLastUpdate?: number; beforeThreadID?: string }>({});
  /** 本次会话列表请求是「整体刷新」还是「翻页追加」，响应回来时要按它合并 */
  const sessionsModeRef = useRef<'replace' | 'append'>('replace');
  /** 普通页面事件先按对象合并；只有达到阈值或用户发消息时才发送 */
  const uiEventBufferRef = useRef<BufferedUIEvent[]>([]);
  /** 一批自动事件还在处理中时，新事件继续攒下一批 */
  const uiEventBatchInFlightRef = useRef(false);
  /** 事件 sink 不应依赖 React 渲染闭包 */
  const connectionRef = useRef<AgentConnectionStatus>('idle');
  const temporaryRef = useRef(false);
  const digitalTwinRef = useRef(digitalTwin);
  const executorDesiredRef = useRef(executorEnabled);
  const deletingKeysRef = useRef(new Set<string>());
  const onLiveMediaRef = useRef(options.onLiveMedia);

  const beginDeletingConversation = useCallback((key: string): boolean => {
    if (deletingKeysRef.current.has(key)) return false;
    deletingKeysRef.current.add(key);
    setDeletingConversationKeys([...deletingKeysRef.current]);
    return true;
  }, []);

  const finishDeletingConversation = useCallback((key: string) => {
    if (!deletingKeysRef.current.delete(key)) return;
    setDeletingConversationKeys([...deletingKeysRef.current]);
  }, []);

  useEffect(() => {
    stateRef.current = state;
    const active = state.conversations.find((item) => item.key === state.activeKey);
    setUIEventCaptureEnabled(
      Boolean(active?.uiFollow && active.messages.some((message) => message.role === 'user')),
    );
  }, [state]);

  useEffect(() => {
    agentRef.current = agent;
  }, [agent]);

  useEffect(() => {
    onLiveMediaRef.current = options.onLiveMedia;
  }, [options.onLiveMedia]);

  useEffect(() => {
    const transport = createAgentTransport();
    transportRef.current = transport;

    /*
     * 正文 / 思考的增量按帧合并再进 reducer（chat/stream-buffer.ts）。
     * 后端 token 帧一秒能到上百条，逐条渲染会让主线程长期满载：
     * 服务端早就发完了，界面却还在慢慢追，还顺手拖慢 ui.request 的作答。
     */
    const streamBuffer = createStreamBuffer((action) => dispatch(action));
    streamBufferRef.current = streamBuffer;
    const twinStreamBuffer = createStreamBuffer((action) => twinDispatch(action));

    const activeConversationNow = () => {
      const current = stateRef.current;
      return current.conversations.find((item) => item.key === current.activeKey);
    };

    const sendUIEventBatch = (
      events: BufferedUIEvent['notice'][],
      conversation: ReturnType<typeof activeConversationNow>,
    ): boolean => {
      if (!conversation || connectionRef.current !== 'connected') return false;
      transport.send({
        conversationId: conversation.key,
        sessionId: conversation.sessionId,
        threadId: conversation.threadId,
        content: composeUIEventMessage(events),
        agent: sendAgentOf(conversation, agentRef.current),
        locale: getCurrentLocale(),
      });
      return true;
    };

    const flushAutoBatch = () => {
      const conversation = activeConversationNow();
      if (!conversation?.uiFollow || uiEventBatchInFlightRef.current) return;
      if (uiEventBufferRef.current.length < UI_EVENT_BATCH_THRESHOLD) return;

      const events = uiEventBufferRef.current.map((item) => item.notice);
      if (!sendUIEventBatch(events, conversation)) return;
      uiEventBufferRef.current = [];
      uiEventBatchInFlightRef.current = true;
    };

    /*
     * 业务页面只上报事实：这里决定是即时终态、普通合并，还是达到阈值后自动发送。
     * 没有真实用户消息时不记录，避免一个空白会话被页面点击意外开启。
     */
    const offUIEvent = registerUIEventSink((notice, definition: UIEventDefinition) => {
      if (connectionRef.current !== 'connected') return;
      const conversation = activeConversationNow();
      if (!conversation) return;
      const hasHumanMessage = conversation.messages.some((message) => message.role === 'user');
      if (!hasHumanMessage) return;

      /*
       * waitConfirm 弹窗的终态（确认 / 取消，delivery: 'immediate'）立即发送，不进普通事件缓冲：
       * 用户点完就是最终结果，等累计到阈值或下一条消息才发没有意义。
       * 界面联动关闭时仍受开关约束，只有声明了 autoFollow 的确认上下文例外。
       */
      const actionId = String(notice.payload?.actionId ?? '').trim();
      if (definition.delivery === 'immediate') {
        const pending = consumeWaitConfirm(notice.view, actionId);
        if (conversation.uiFollow || pending?.autoFollow) {
          // 确认终态只发这一条，不占用也不清空普通事件缓冲。
          sendUIEventBatch([notice], conversation);
        }
        return;
      }

      // 普通事件：受界面联动开关约束，按 mergeBy 合并，达到阈值或随用户下一条消息一起发送。
      if (!conversation.uiFollow) return;
      uiEventBufferRef.current = mergeUIEvent(uiEventBufferRef.current, notice, definition);
      flushAutoBatch();
    });

    const offEvent = transport.onEvent((event) => {
      if (event.type === 'skills-error') {
        if (event.agent && event.agent !== agentRef.current) return;
        setSkillsLoading(false);
        setLastError(event.message);
        return;
      }
      // conversationId 为空的是连接级错误
      if (!event.conversationId) {
        if (event.type === 'error') setLastError(event.message);
        return;
      }
      const isTwinEvent = event.conversationId === DIGITAL_TWIN_CONVERSATION_ID;
      const targetStreamBuffer = isTwinEvent ? twinStreamBuffer : streamBuffer;
      const targetDispatch = isTwinEvent ? twinDispatch : dispatch;
      if (event.type === 'text' || event.type === 'reasoning') {
        targetStreamBuffer.push(event);
        return;
      }
      // 其余事件顺序敏感（工具步、审批、一轮结束…）：先把缓冲里的文字落地
      targetStreamBuffer.flush();
      switch (event.type) {
        case 'reply-start':
          targetDispatch({
            type: 'replyStart',
            conversationKey: event.conversationId,
            messageKey: nextMessageKey('ai'),
            reqID: event.reqID,
          });
          break;
        case 'user-message': {
          const attachments = event.media?.map((media, index) => {
            const url = mediaUrlOf(media) ?? '';
            const direct = /^(https?:|data:|blob:)/i.test(url);
            const name =
              media.name ||
              (url.startsWith('data:')
                ? '图片附件'
                : url.split(/[?#]/)[0].split(/[/\\]/).pop()) ||
              `附件 ${index + 1}`;
            const attachment: AgentAttachment = {
              uid: `${event.eventId ?? nextMessageKey('remote-user')}-${index}`,
              name,
              size: media.size ?? 0,
              type: media.mimetype,
              status: 'done',
            };
            if (direct) attachment.url = url;
            else if (url) {
              attachment.filePath = url;
              attachment.agent = agentRef.current;
            }
            return attachment;
          });
          targetDispatch({
            type: 'append',
            conversationKey: event.conversationId,
            messages: [
              {
                key: event.eventId ? `remote-user-${event.eventId}` : nextMessageKey('remote-user'),
                role: 'user',
                content: event.text,
                attachments: attachments?.length ? attachments : undefined,
                source: event.source,
                createdAt: Date.now(),
                status: 'done',
              },
            ],
          });
          break;
        }
        case 'tool':
          targetDispatch({
            type: 'upsertStep',
            conversationKey: event.conversationId,
            step: event.step,
          });
          break;
        case 'approval':
          targetDispatch({
            type: 'setApproval',
            conversationKey: event.conversationId,
            approval: event.approval,
          });
          break;
        case 'approval-error':
          // 回传被拒：把这条审批退回 pending 让用户能重试，原因走全局提示
          targetDispatch({
            type: 'approvalError',
            conversationKey: event.conversationId,
            approvalId: event.approvalId,
          });
          setLastError(event.message);
          break;
        case 'user-input':
          targetDispatch({
            type: 'setUserInput',
            conversationKey: event.conversationId,
            userInput: event.userInput,
          });
          if (isTwinEvent) {
            targetDispatch({
              type: 'requestResolved',
              conversationKey: event.conversationId,
              requestId: event.userInput.id,
            });
          }
          break;
        case 'user-input-error':
          targetDispatch({
            type: 'userInputError',
            conversationKey: event.conversationId,
            requestId: event.requestId,
          });
          setLastError(event.message);
          break;
        case 'request-resolved':
          targetDispatch({
            type: 'requestResolved',
            conversationKey: event.conversationId,
            requestId: event.requestId,
          });
          break;
        case 'media': {
          const conversation = isTwinEvent
            ? undefined
            : stateRef.current.conversations.find((item) => item.key === event.conversationId);
          const owner =
            conversation?.agent ||
            (isTwinEvent || event.conversationId === stateRef.current.activeKey
              ? agentRef.current
              : '') ||
            undefined;
          const media = event.media.map((item) => {
            const filePath =
              typeof item.metadata?.filePath === 'string' ? item.metadata.filePath : '';
            if (!filePath || typeof item.metadata?.agent === 'string' || !owner) return item;
            return { ...item, metadata: { ...item.metadata, agent: owner } };
          });
          targetDispatch({
            type: 'setMedia',
            conversationKey: event.conversationId,
            media,
          });
          if (
            !isTwinEvent &&
            event.origin === 'live' &&
            event.conversationId === stateRef.current.activeKey
          ) {
            onLiveMediaRef.current?.(media, event.conversationId, owner);
          }
          break;
        }
        case 'sources':
          targetDispatch({
            type: 'setSources',
            conversationKey: event.conversationId,
            sources: event.sources,
          });
          break;
        case 'usage':
          // 用量只更新面板：不影响正文、不结束流式
          targetDispatch({
            type: 'usage',
            conversationKey: event.conversationId,
            usage: event.usage,
          });
          break;
        case 'history':
          targetDispatch({
            type: 'history',
            conversationKey: event.conversationId,
            threads: event.threads,
            frames: event.frames,
            framesTruncated: event.framesTruncated,
            mode: event.mode,
          });
          break;
        case 'history-error':
          targetDispatch({ type: 'historyFail', conversationKey: event.conversationId });
          if (!isTwinEvent) setLastError(event.message);
          break;
        case 'replay-error':
          if (!isTwinEvent) setLastError(event.message);
          break;
        case 'replay':
          targetDispatch({
            type: 'replayTurn',
            conversationKey: event.conversationId,
            turnId: event.turnId,
            frames: event.frames,
            truncated: event.truncated,
          });
          break;
        case 'reply-done':
          targetDispatch({ type: 'finish', conversationKey: event.conversationId });
          if (!isTwinEvent) {
            uiEventBatchInFlightRef.current = false;
            flushAutoBatch();
          }
          break;
        case 'session-bound':
          // 草稿落库了：记下 sessionID，刷新会话列表时靠它认领列表里的自己
          targetDispatch({
            type: 'bind',
            conversationKey: event.conversationId,
            sessionId: event.sessionId,
            reqID: event.reqID,
          });
          break;
        case 'session-deleted':
          finishDeletingConversation(event.conversationId);
          if (event.conversationId === stateRef.current.activeKey) {
            setUIEventCaptureEnabled(false);
            uiEventBufferRef.current = [];
            uiEventBatchInFlightRef.current = false;
            clearWaitConfirms();
          }
          targetDispatch({ type: 'remove', key: event.conversationId });
          break;
        case 'session-delete-error':
          finishDeletingConversation(event.conversationId);
          setLastError(event.message);
          break;
        case 'error':
          targetDispatch({
            type: 'fail',
            conversationKey: event.conversationId,
            message: event.message,
          });
          if (!isTwinEvent) {
            uiEventBatchInFlightRef.current = false;
            flushAutoBatch();
          }
          break;
        default:
          break;
      }
    });

    const leaveTwinHistory = () => {
      const current = stateRef.current;
      const active = current.conversations.find((item) => item.key === current.activeKey);
      if (!active || !isDigitalTwinSession(active.sessionId ?? '')) return;
      const fallback = current.conversations.find(
        (item) => !isDigitalTwinSession(item.sessionId ?? ''),
      );
      if (fallback) dispatch({ type: 'switch', key: fallback.key });
    };

    const offStatus = transport.onStatusChange((status) => {
      connectionRef.current = status;
      setConnection(status);
      if (status !== 'connected') {
        uiEventBatchInFlightRef.current = false;
        if (executorDesiredRef.current) {
          setExecutorStatus('off');
          setExecutorMessage('连接断开，恢复后自动重新上线');
        }
      }
    });
    const offExecutor = transport.onExecutorChange((event) => {
      switch (event.type) {
        case 'ready':
          setExecutorStatus('online');
          setExecutorMessage('当前标签页正在接收数字分身任务');
          break;
        case 'unready':
          leaveTwinHistory();
          setExecutorStatus('off');
          setExecutorMessage('');
          break;
        case 'revoked':
          leaveTwinHistory();
          executorDesiredRef.current = false;
          writeExecutorDesired(false);
          setExecutorEnabledState(false);
          setExecutorStatus('revoked');
          setExecutorMessage('已被另一个标签页接管');
          break;
        case 'error':
          leaveTwinHistory();
          executorDesiredRef.current = false;
          writeExecutorDesired(false);
          setExecutorEnabledState(false);
          setExecutorStatus('error');
          setExecutorMessage(event.message || '执行器启用失败');
          break;
      }
    });
    const offLatency = transport.onLatency(setLatency);
    const offHello = transport.onHello((hello) => {
      setAgents(hello.agents);
      setAgentState((current) => current || hello.defaultAgent || hello.agents[0]?.name || '');
      setUserId(hello.userId);
      setViewerId(hello.viewerId);
      setServerChatId(hello.chatId);
      setTemporary(hello.temporary);
      temporaryRef.current = hello.temporary;
      digitalTwinRef.current = hello.digitalTwin;
      setDigitalTwin(hello.digitalTwin);

      if (!hello.digitalTwin.enabled) {
        executorDesiredRef.current = false;
        writeExecutorDesired(false);
        setExecutorEnabledState(false);
        setExecutorStatus('unavailable');
        setExecutorMessage('');
      } else if (executorDesiredRef.current) {
        if (!isUIWorkbenchReady()) {
          setExecutorStatus('error');
          setExecutorMessage('页面桥尚未就绪，请进入工作台后再开启');
        } else {
          setExecutorStatus('readying');
          setExecutorMessage('正在向服务端注册执行器');
          transport.readyExecutor();
        }
      } else {
        setExecutorStatus('off');
        setExecutorMessage('');
      }

      /*
       * 普通页面首屏保持新对话，不认领 hello 带回的历史 sessionID ——
       * 否则刷新 / 进入工作台会自动加载最近一条历史。历史由用户从会话列表主动打开。
       * 临时页面仍固定在自己的 viewer 会话，继续走原来的绑定逻辑。
       */
      const active = stateRef.current;
      const conversation = active.conversations.find((item) => item.key === active.activeKey);
      if (hello.temporary && hello.sessionId && conversation && !conversation.sessionId) {
        dispatch({
          type: 'bind',
          conversationKey: conversation.key,
          sessionId: hello.sessionId,
        });
      }
    });

    // 会话列表（session.list）：服务端按 thread 返回，一条就是一次完整对话
    const offSessions = transport.onSessions((page) => {
      sessionsCursorRef.current = {
        beforeLastUpdate: page.nextBeforeLastUpdate,
        beforeThreadID: page.nextBeforeThreadID,
      };
      setSessionsHasMore(page.hasMore);
      setSessionsLoading(false);
      dispatch({
        type: 'sessions',
        items: page.items,
        mode: sessionsModeRef.current,
      });
    });

    const offSkills = transport.onSkills((result) => {
      if (result.agent && result.agent !== agentRef.current) return;
      setSkills(result.skills);
      setSkillsLoading(false);
    });

    /*
     * 界面操作请求（服务端 → 浏览器）：交给界面桥作答。
     * 页面没接入桥时也会回一条带原因的失败，不会让服务端空等到超时。
     */
    const offUI = transport.onUIRequest(createUIRequestHandler());

    transport.connect();

    const deletingKeys = deletingKeysRef.current;
    return () => {
      offEvent();
      offStatus();
      offExecutor();
      offLatency();
      offHello();
      offSessions();
      offSkills();
      offUI();
      offUIEvent();
      uiEventBufferRef.current = [];
      uiEventBatchInFlightRef.current = false;
      deletingKeys.clear();
      clearWaitConfirms();
      setUIEventCaptureEnabled(false);
      streamBuffer.cancel();
      twinStreamBuffer.cancel();
      streamBufferRef.current = null;
      transport.disconnect();
      transportRef.current = null;
    };
  }, [finishDeletingConversation]);

  const setExecutorEnabled = useCallback((enabled: boolean) => {
    const transport = transportRef.current;
    if (enabled && !digitalTwinRef.current.enabled) return;
    if (enabled && !isUIWorkbenchReady()) {
      setExecutorStatus('error');
      setExecutorMessage('页面桥尚未就绪，请进入工作台后再开启');
      return;
    }

    executorDesiredRef.current = enabled;
    writeExecutorDesired(enabled);
    setExecutorEnabledState(enabled);
    if (!enabled) {
      const current = stateRef.current;
      const active = current.conversations.find((item) => item.key === current.activeKey);
      if (active && isDigitalTwinSession(active.sessionId ?? '')) {
        const fallback = current.conversations.find(
          (item) => !isDigitalTwinSession(item.sessionId ?? ''),
        );
        if (fallback) dispatch({ type: 'switch', key: fallback.key });
      }
      setExecutorStatus('off');
      setExecutorMessage('');
      if (transport && connectionRef.current === 'connected') transport.unreadyExecutor();
      return;
    }
    if (!transport || connectionRef.current !== 'connected') {
      setExecutorStatus('off');
      setExecutorMessage('等待连接恢复后自动上线');
      return;
    }
    setExecutorStatus('readying');
    setExecutorMessage('正在向服务端注册执行器');
    transport.readyExecutor();
  }, []);

  useEffect(() => {
    const transport = transportRef.current;
    if (connection !== 'connected' || !agent || !transport) {
      setSkills([]);
      setSkillsLoading(false);
      return;
    }
    setSkills([]);
    setSkillsLoading(true);
    transport.skills(agent);
  }, [agent, connection]);

  /** 拉会话列表：refresh = 从第一页重来，append = 用游标续拉 */
  const requestSessions = useCallback((mode: 'replace' | 'append') => {
    const transport = transportRef.current;
    if (!transport) return;
    sessionsModeRef.current = mode;
    setSessionsLoading(true);
    transport.sessions(
      mode === 'append'
        ? {
            beforeLastUpdate: sessionsCursorRef.current.beforeLastUpdate,
            beforeThreadID: sessionsCursorRef.current.beforeThreadID,
          }
        : {},
    );
  }, []);

  const activeConversation = useMemo(() => {
    const found = state.conversations.find((conversation) => conversation.key === state.activeKey);
    return found ?? state.conversations[0];
  }, [state]);

  const streaming = useMemo(
    () => activeConversation.messages.some((message) => message.status === 'streaming'),
    [activeConversation],
  );
  const twinConversation = twinState.conversations[0];

  /**
   * 连上之后把当前会话的历史补齐：
   * - 首次：mode=replace 拉全量（服务端顺便订阅该会话，重连后还能收实时事件）
   * - 重连：mode=append + since，只补断线期间落库的轮次
   */
  useEffect(() => {
    if (connection !== 'connected') return;
    if (!userId) return;
    const transport = transportRef.current;
    if (!transport) return;

    // 会话列表与当前会话的历史互不依赖，一起发出去
    if (!temporaryRef.current) requestSessions('replace');

    const { activeKey, conversations } = stateRef.current;
    const active = conversations.find((item) => item.key === activeKey);
    const canLoad = (conversation: AgentConversation) =>
      mode === 'mock' || Boolean(conversation.sessionId || conversation.threadId);

    const loadHistory = (conversation: AgentConversation) => {
      if (!canLoad(conversation)) return;
      if (!conversation.historyLoaded) {
        transport.history({
          conversationId: conversation.key,
          sessionId: conversation.sessionId,
          threadID: conversation.threadId,
          mode: 'replace',
          readOnly: Boolean(conversation.manualHistory),
        });
        return;
      }
      // 增量补发用 turn 的创建时间（不是消息的 completedAt），否则短时间内的轮次会漏
      const since =
        conversation.lastTurnAt ?? conversation.messages[conversation.messages.length - 1]?.createdAt;
      transport.history({
        conversationId: conversation.key,
        sessionId: conversation.sessionId,
        threadID: conversation.threadId,
        since,
        mode: 'append',
        readOnly: Boolean(conversation.manualHistory),
      });
    };

    if (active) loadHistory(active);

    // 重连后其他会话的订阅已经随旧连接销毁；正在生成的会话必须逐个补订阅，
    // 否则切回来时只能看到断点前的内容。
    for (const conversation of conversations) {
      if (conversation.key === active?.key) continue;
      if (!conversation.messages.some((message) => message.status === 'streaming')) continue;
      loadHistory(conversation);
    }
  }, [connection, mode, requestSessions, temporary, userId]);

  /** 提交一条用户消息，同时插入一条空的助手消息等待流式填充 */
  const send = useCallback((text: string, attachments?: AgentMessage['attachments']) => {
    if (executorDesiredRef.current) return;
    const question = text.trim();
    if (!question) return;

    // 上一轮还没落屏的文字先落地：否则它会并进这次新插入的占位消息里
    streamBufferRef.current?.flush();

    const conversationKey = stateRef.current.activeKey;
    const bufferedEvents = uiEventBufferRef.current.map((item) => item.notice);
    uiEventBufferRef.current = [];
    const createdAt = Date.now();
    const userMessage: AgentMessage = {
      key: nextMessageKey('user'),
      role: 'user',
      content: question,
      createdAt,
      status: 'done',
      attachments,
    };
    const replyMessage: AgentMessage = {
      key: nextMessageKey('ai'),
      role: 'assistant',
      content: { text: '' },
      createdAt: createdAt + 1,
      status: 'streaming',
    };

    dispatch({
      type: 'append',
      conversationKey,
      messages: [userMessage, replyMessage],
      autoLabel: question,
    });

    const conversation = stateRef.current.conversations.find((item) => item.key === conversationKey);
    const payload: AgentSendPayload = {
      conversationId: conversationKey,
      sessionId: conversation?.sessionId,
      threadId: conversation?.threadId,
      // 页面变化与用户正文合成同一条消息，避免为上下文额外启动一轮模型。
      content: composeUIEventMessage(bufferedEvents, question),
      agent: sendAgentOf(conversation, agentRef.current),
      // 只有真正上传成功的附件才有 fileID（演示模式/失败的都是空），服务端按它还原 media
      fileIds: attachments
        ?.map((file) => file.fileId)
        .filter((id): id is string => Boolean(id)),
      attachments: attachments?.map((file) => ({ name: file.name, size: file.size })),
      locale: getCurrentLocale(),
    };
    transportRef.current?.send(payload);
  }, []);

  /**
   * 生成中的引导消息。
   *
   * 服务端把 `/steer` 当作当前这一轮的补充输入，因此本层只追加用户消息，
   * 不再插入空的助手占位：现有流式回答要继续接收同一会话的后续帧。
   */
  const steer = useCallback(
    (text: string, attachments?: AgentMessage['attachments']) => {
      const guidance = steerGuidanceOf(text);
      if (!guidance) return;

      const conversationKey = stateRef.current.activeKey;
      const conversation = stateRef.current.conversations.find(
        (item) => item.key === conversationKey,
      );
      const isStreaming = conversation?.messages.some(
        (message) => message.role === 'assistant' && message.status === 'streaming',
      );

      // 回答刚好结束时按普通消息继续提问，不把用户输入丢掉。
      if (!isStreaming) {
        send(guidance, attachments);
        return;
      }

      const content = composeSteerMessage(guidance);
      dispatch({
        type: 'append',
        conversationKey,
        messages: [
          {
            key: nextMessageKey('user'),
            role: 'user',
            content,
            createdAt: Date.now(),
            status: 'done',
            attachments,
          },
        ],
      });

      transportRef.current?.send({
        conversationId: conversationKey,
        sessionId: conversation?.sessionId,
        threadId: conversation?.threadId,
        content,
        agent: sendAgentOf(conversation, agentRef.current),
        fileIds: attachments
          ?.map((file) => file.fileId)
          .filter((id): id is string => Boolean(id)),
        attachments: attachments?.map((file) => ({ name: file.name, size: file.size })),
        locale: getCurrentLocale(),
      });
    },
    [send],
  );

  const abort = useCallback(() => {
    const { activeKey, conversations } = stateRef.current;
    const conversation = conversations.find((item) => item.key === activeKey);
    transportRef.current?.abort(activeKey, conversation?.sessionId);
    if (conversation?.messages.some((message) => message.status === 'streaming')) {
      dispatch({ type: 'stop', conversationKey: activeKey });
    }
  }, []);

  /**
   * 审批表态：先把决定乐观地记进时间线（界面立刻收起按钮），再经 chat.approval 回传。
   * 服务端拒绝时 approval-error 会把它退回 pending 并提示原因，用户可以重试。
   */
  const respondApproval = useCallback((approvalId: string, decision: 'accept' | 'decline') => {
    if (!approvalId) return;
    const { activeKey, conversations } = stateRef.current;
    const conversation = conversations.find((item) => item.key === activeKey);
    if (!conversation) return;
    dispatch({ type: 'approvalDecision', conversationKey: activeKey, approvalId, decision });
    transportRef.current?.approve({
      conversationId: activeKey,
      sessionId: conversation.sessionId,
      approvalId,
      decision,
    });
  }, []);

  /**
   * 分身审批表态：状态在 twinState 里，普通会话的 activeKey 与它不是同一个 key。
   *
   * 会话标识由 transport 通过 `sessionIdOf(DIGITAL_TWIN_CONVERSATION_ID)` 解析，
   * 执行器绑定时已经把 `ws_<user>_twin_<viewer>` 映射到这个合成会话。
   */
  const respondTwinApproval = useCallback((approvalId: string, decision: 'accept' | 'decline') => {
    if (!approvalId) return;
    const conversation = twinStateRef.current.conversations[0];
    if (!conversation) return;
    twinDispatch({
      type: 'approvalDecision',
      conversationKey: conversation.key,
      approvalId,
      decision,
    });
    transportRef.current?.approve({
      conversationId: conversation.key,
      sessionId: conversation.sessionId,
      approvalId,
      decision,
    });
  }, []);

  /**
   * 提问作答：与审批表态同一套乐观策略 —— 先把答案记进时间线（界面立刻收起
   * 输入控件），再经 chat.user_input 回传。服务端拒绝时 user-input-error 会把它
   * 退回 pending 并提示原因；上游超时 / 中断则由 request-resolved 置为 expired。
   */
  const respondUserInput = useCallback((requestId: string, answers: Record<string, string[]>) => {
    if (!requestId) return;
    const { activeKey, conversations } = stateRef.current;
    const conversation = conversations.find((item) => item.key === activeKey);
    if (!conversation) return;
    dispatch({ type: 'userInputAnswer', conversationKey: activeKey, requestId, answers });
    transportRef.current?.answerUserInput({
      conversationId: activeKey,
      sessionId: conversation.sessionId,
      requestId,
      answers,
    });
  }, []);

  /** 重跑某条助手回答：拿它前面最近的一条用户消息重新发一遍 */
  const retry = useCallback((messageKey: string) => {
    const { activeKey, conversations } = stateRef.current;
    // resetReply 要清空这条回答：缓冲里的旧帧必须在清空之前落地，不能被清进新内容
    streamBufferRef.current?.flush();
    const conversation = conversations.find((item) => item.key === activeKey);
    if (!conversation) return;

    const index = conversation.messages.findIndex((message) => message.key === messageKey);
    if (index < 0) return;

    const question = [...conversation.messages.slice(0, index)]
      .reverse()
      .find((message) => message.role === 'user');
    if (!question || typeof question.content !== 'string') return;

    dispatch({ type: 'resetReply', conversationKey: activeKey, messageKey });
    /*
     * 只重发文本，**不带附件**：服务端在投递时已经把上传的文件移进 agent 工作区，
     * 原来的 fileID 随即失效（filestore.Get 会因磁盘上找不到而清掉索引），
     * 再引用只会让整条 chat.send 被判成「文件不可用」。
     */
    transportRef.current?.send({
      conversationId: activeKey,
      sessionId: conversation.sessionId,
      threadId: conversation.threadId,
      content: question.content,
      agent: sendAgentOf(conversation, agentRef.current),
      locale: getCurrentLocale(),
    });
  }, []);

  const switchConversation = useCallback((key: string) => {
    const conversation = stateRef.current.conversations.find((item) => item.key === key);
    // 会话可能刚被列表刷新合并 / 删除；不能把 activeKey 切到一个已不存在的草稿上。
    if (!conversation) return;

    setUIEventCaptureEnabled(false);
    uiEventBufferRef.current = [];
    uiEventBatchInFlightRef.current = false;
    clearWaitConfirms();
    dispatch({ type: 'switch', key });
    // 切到一个还没拉过历史的会话：顺手拉一次（服务端也会因此订阅该会话）
    if (conversation?.agent && conversation.agent !== agentRef.current) {
      agentRef.current = conversation.agent;
      setAgentState(conversation.agent);
    }
    if (
      !conversation.historyLoaded &&
      (mode === 'mock' || conversation.sessionId || conversation.threadId)
    ) {
      transportRef.current?.history({
        conversationId: key,
        sessionId: conversation.sessionId,
        threadID: conversation.threadId,
        mode: 'replace',
        readOnly: Boolean(conversation.manualHistory),
      });
    }
  }, [mode]);

  /**
   * 按历史记录 ID 加载完整对话（排查其他用户的请求）。
   *
   * 与「从会话列表打开一条历史」共用同一套 session.history 加载流程：
   * 输入的 ID 原样作为 threadID；已有这个 thread 的会话就切过去，没有就新建一条。
   * 不要求目标 thread 出现在当前用户的会话列表里，是否可查由服务端按 threadID 决定。
   */
  const loadHistoryById = useCallback((rawId: string) => {
    const historyId = rawId.trim();
    if (!historyId) return;
    const transport = transportRef.current;
    if (!transport) return;

    const existing = stateRef.current.conversations.find(
      (item) => item.threadId === historyId || item.key === historyId,
    );

    setUIEventCaptureEnabled(false);
    uiEventBufferRef.current = [];
    uiEventBatchInFlightRef.current = false;
    clearWaitConfirms();

    const conversationKey = existing?.key ?? historyId;
    if (existing) {
      dispatch({ type: 'switch', key: existing.key });
    } else {
      const conversation: AgentConversation = {
        ...createConversation(),
        key: historyId,
        threadId: historyId,
        label: `历史记录 ${historyId}`,
        manualHistory: true,
      };
      dispatch({ type: 'add', conversation });
    }

    if (existing?.agent && existing.agent !== agentRef.current) {
      agentRef.current = existing.agent;
      setAgentState(existing.agent);
    }

    dispatch({ type: 'historyStart', conversationKey });
    transport.history({
      conversationId: conversationKey,
      sessionId: existing?.sessionId,
      threadID: existing?.threadId ?? historyId,
      mode: 'replace',
      readOnly: true,
    });
  }, []);

  /** 往上翻页：用当前最早一条的 seq 作为 beforeSeq */
  const loadMore = useCallback(() => {
    const { activeKey, conversations } = stateRef.current;
    const conversation = conversations.find((item) => item.key === activeKey);
    if (!conversation || conversation.historyLoading) return;
    if (!conversation.hasMore || conversation.oldestSeq === undefined) return;

    dispatch({ type: 'historyStart', conversationKey: activeKey });
    transportRef.current?.history({
      conversationId: activeKey,
      sessionId: conversation.sessionId,
      threadID: conversation.threadId,
      beforeSeq: conversation.oldestSeq,
      mode: 'prepend',
      readOnly: Boolean(conversation.manualHistory),
    });
  }, []);

  /**
   * 拉某一轮的完整过程（session.turn.replay）。
   *
   * 历史里带的过程帧会被服务端按条数/体积截断（framesTruncated），
   * 用这个接口换成不带截断的版本：limit=-1 取全量帧（服务端上限 20000），
   * 否则默认只回 500 帧，长轮次照样不全。默认折叠省流量，由用户点「完整过程」手动展开。
   */
  const replayTurn = useCallback((turnId: string) => {
    if (!turnId) return;
    const { activeKey, conversations } = stateRef.current;
    const conversation = conversations.find((item) => item.key === activeKey);
    transportRef.current?.replay({
      conversationId: activeKey,
      sessionId: conversation?.sessionId,
      turnId,
      limit: -1,
      readOnly: conversation?.manualHistory === true,
    });
  }, []);

  const handleCreate = useCallback(() => {
    const existingDraft = stateRef.current.conversations.find(
      (item) => !item.threadId && item.messages.length === 0 && item.label === DEFAULT_LABEL,
    );

    setUIEventCaptureEnabled(false);
    uiEventBufferRef.current = [];
    uiEventBatchInFlightRef.current = false;
    clearWaitConfirms();

    // 新窗口只保留一个：已有空草稿时直接切过去，不再制造新的本地 key。
    if (existingDraft) {
      dispatch({ type: 'switch', key: existingDraft.key });
      return;
    }
    dispatch({ type: 'create', conversation: createConversation() });
  }, []);

  const renameConversation = useCallback((key: string, label: string) => {
    dispatch({ type: 'rename', key, label });
  }, []);

  const deleteConversation = useCallback((key: string) => {
    const conversation = stateRef.current.conversations.find((item) => item.key === key);
    if (!conversation) return;

    const clearActiveInteraction = () => {
      if (key !== stateRef.current.activeKey) return;
      setUIEventCaptureEnabled(false);
      uiEventBufferRef.current = [];
      uiEventBatchInFlightRef.current = false;
      clearWaitConfirms();
    };

    // 还没落库的草稿只存在于本地，直接移除即可。
    if (!conversation.threadId) {
      clearActiveInteraction();
      dispatch({ type: 'remove', key });
      return;
    }

    if (!beginDeletingConversation(key)) return;
    const transport = transportRef.current;
    if (!transport) {
      finishDeletingConversation(key);
      setLastError('连接尚未建立，暂时无法删除对话');
      return;
    }
    transport.deleteSession({ conversationId: key, threadId: conversation.threadId });
  }, [beginDeletingConversation, finishDeletingConversation]);

  const clearMessages = useCallback(() => {
    setUIEventCaptureEnabled(false);
    uiEventBufferRef.current = [];
    uiEventBatchInFlightRef.current = false;
    clearWaitConfirms();
    dispatch({ type: 'clear', key: stateRef.current.activeKey });
  }, []);

  const clearError = useCallback(() => setLastError(''), []);

  const refreshSessions = useCallback(() => {
    if (temporaryRef.current) return;
    requestSessions('replace');
  }, [requestSessions]);

  const loadMoreSessions = useCallback(() => {
    if (temporaryRef.current || !sessionsHasMore || sessionsLoading) return;
    requestSessions('append');
  }, [requestSessions, sessionsHasMore, sessionsLoading]);

  /** 鉴权失败 / 断线后手动重连：重新读 token 再连一次 */
  const reconnect = useCallback(() => {
    setLastError('');
    transportRef.current?.connect();
  }, []);

  const setAgent = useCallback((name: string) => {
    setSkills([]);
    setAgentState(name);
  }, []);

  const setUIFollow = useCallback((enabled: boolean) => {
    const { activeKey, conversations } = stateRef.current;
    const conversation = conversations.find((item) => item.key === activeKey);
    if (!conversation) return;
    const hasHumanMessage = conversation.messages.some((message) => message.role === 'user');
    if (enabled && !hasHumanMessage) return;
    if (!enabled) {
      uiEventBufferRef.current = [];
      uiEventBatchInFlightRef.current = false;
      clearWaitConfirms();
    }
    dispatch({ type: 'setUIFollow', conversationKey: activeKey, enabled });
  }, []);

  return {
    conversations: state.conversations,
    activeConversation,
    activeKey: state.activeKey,
    connection,
    mode,
    streaming,
    hasMore: Boolean(activeConversation.hasMore),
    usage: activeConversation.usage,
    twinUsage: twinConversation.usage,
    historyLoading: Boolean(activeConversation.historyLoading),
    agents,
    skills,
    skillsLoading,
    userId,
    viewerId,
    serverChatId,
    temporary,
    digitalTwin,
    executorEnabled,
    executorStatus,
    twinMessages: twinConversation.messages,
    executorMessage,
    setExecutorEnabled,
    agent,
    setAgent,
    uiFollow: Boolean(activeConversation.uiFollow),
    setUIFollow,
    latency,
    lastError,
    clearError,
    sessionsLoading,
    sessionsHasMore,
    deletingConversationKeys,
    refreshSessions,
    loadMoreSessions,
    reconnect,
    switchConversation,
    loadHistoryById,
    createConversation: handleCreate,
    renameConversation,
    deleteConversation,
    clearMessages,
    loadMore,
    replayTurn,
    send,
    steer,
    abort,
    respondApproval,
    respondTwinApproval,
    respondUserInput,
    retry,
  };
}
