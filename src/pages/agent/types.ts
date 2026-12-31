/**
 * Agent 对话的领域类型（与协议无关，界面直接消费）。
 *
 * 协议结构见 protocol/，两者之间的翻译在 protocol/downlink/。
 */

export type AgentRole = 'user' | 'assistant';

export type AgentStepStatus = 'loading' | 'success' | 'error';

/** Agent 的一步工具调用，对应后端 data.toolCalls[] */
export type AgentToolStep = {
  /** 对应 ToolCall.id */
  key: string;
  /** 工具名，对应 ToolCall.name */
  title: string;
  /**
   * 步骤来源：
   * - `ui-event`：页面主动上报的事件批次，在 Web 端按工具步骤展示；
   * - `mcp`：codex 直连 MCP 服务执行的工具调用（后端 ToolCall.type === 'mcp'）。
   */
  origin?: 'ui-event' | 'mcp';
  /** MCP 服务名，对应 ToolCall.extra.server，仅 origin === 'mcp' 时有值 */
  server?: string;
  /** 参数摘要，对应 ToolCall.params */
  description?: string;
  status: AgentStepStatus;
  /** 工具输出，对应 ToolCall.result */
  content?: string;
};

/** 回答引用的数据来源 */
export type AgentSource = {
  key: string;
  title: string;
  url?: string;
  description?: string;
};

/**
 * 媒体文件，对应后端 types.Media。
 *
 * url 有两种形态：
 * - `/ws/files/<id>`：下行附件（agent 的 send_file），相对地址，渲染前要拼成可访问地址
 *   （见 files/client.ts 的 resolveAgentFileUrl）；
 * - `http(s)://…`：agent 直接给的远程地址，原样使用。
 */
export type AgentMedia = {
  type: string;
  url?: string;
  base64?: string;
  mimetype?: string;
  /** 展示名：由下行映射从 metadata.filename 补上 */
  name?: string;
  /** 字节数（metadata.size） */
  size?: number;
  /** 文件服务里的标识（metadata.fileID），删除/查元信息时用 */
  fileId?: string;
  /** 后端原样透传的元数据（filename / fileID / size / caption 等） */
  metadata?: Record<string, unknown>;
};

/**
 * 审批的处理状态。
 *
 * - `pending`：等待用户表态，agent 这一轮正被它阻塞；
 * - `accepted` / `declined`：用户已点「允许 / 拒绝」，回传已发出；
 * - `expired`：这一轮已结束或被中断、或来自历史回放 —— 再点也没有意义。
 */
export type AgentApprovalStatus = 'pending' | 'accepted' | 'declined' | 'expired';

/** 审批的结构化附加信息（后端 data.approval.extra），用于弹窗展示命令细节 */
export type AgentApprovalExtra = {
  /** 待执行的命令（argv 拆分），仅命令类审批有 */
  command?: string[];
  /** 命令工作目录 */
  cwd?: string;
  /** agent 给出的申请理由 */
  reason?: string;
  /** 上游审批方法名（execCommandApproval / applyPatchApproval …） */
  method?: string;
  /** 数字分身界面动作审批：展示业务目标与影响范围 */
  uiAction?: AgentUIActionApproval;
};

/** 分身界面动作审批的结构化信息，由后端从页面桥的 pendingApproval 透传 */
export type AgentUIActionApproval = {
  actionId?: string;
  view?: string;
  title?: string;
  summary?: string;
  danger?: boolean;
  target?: Record<string, unknown>;
};

/** 审批请求，对应后端 data.approval */
export type AgentApproval = {
  id: string;
  content: string;
  /** 缺省按 pending 处理（历史旧数据可能没有该字段） */
  status?: AgentApprovalStatus;
  extra?: AgentApprovalExtra;
};

/**
 * 结构化提问的处理状态。
 *
 * - `pending`：等待用户作答，agent 这一轮正被它阻塞；
 * - `answered` / `skipped`：已提交作答 / 已跳过，回传已发出；
 * - `expired`：这一轮已结束、超时被自动落空、或来自历史回放。
 */
export type AgentUserInputStatus = 'pending' | 'answered' | 'skipped' | 'expired';

/** 提问候选项，对应后端 types.UserInputOption */
export type AgentUserInputOption = { label: string; description?: string };

/** 单个问题，对应后端 types.UserInputQuestion；options 为空表示纯自由文本 */
export type AgentUserInputQuestion = {
  id: string;
  header?: string;
  question: string;
  options?: AgentUserInputOption[];
};

/** 结构化提问，对应后端 data.userInput */
export type AgentUserInput = {
  /** 请求标识，回传 chat.user_input 时作为 requestID 带回 */
  id: string;
  questions: AgentUserInputQuestion[];
  /** 非零时上游超时后会自动以空答案落掉该请求（毫秒） */
  autoResolutionMs?: number;
  /** 缺省按 pending 处理 */
  status?: AgentUserInputStatus;
  /** 已回传的答案，按问题 ID 组织 */
  answers?: Record<string, string[]>;
};

/** 附件的上传状态：选完文件就开始传，发送只认 done 的那些 */
export type AgentAttachmentStatus = 'uploading' | 'done' | 'error';

/**
 * 用户消息里附带的文件。
 *
 * 文件本体不跟着消息走：选中时先 POST 到 `/ws/files` 拿 fileID，
 * 发送时 chat.send 只带 fileIDs（见 files/client.ts）。
 */
export type AgentAttachment = {
  uid: string;
  name: string;
  size: number;
  type?: string;
  /**
   * 上传成功后的 fileID。为空有两种情况：
   * 演示模式（没有真实服务）、或上传失败 —— 失败的附件不会被发送。
   */
  fileId?: string;
  /** 缺省视为 done（历史消息里的老附件没有这个字段） */
  status?: AgentAttachmentStatus;
  /** 上传失败的提示文案 */
  error?: string;
  /** 上传进度 0-100，仅 uploading 时有意义 */
  percent?: number;
  /** 服务端给的可访问地址（相对 /ws/files/<id>），点开预览时用 */
  url?: string;
  /**
   * 历史回放附件的容器路径（user_message 帧 media.url，如 /tmp/xxx）。
   * 历史没有 fileID 地址，渲染层结合 agent 换成工作区文件 URL 打开。
   */
  filePath?: string;
  /** 历史回放附件所属 agent，与 filePath 一起用于工作区寻址 */
  agent?: string;
};

/**
 * 一轮回答里的一个片段，按**到达顺序**排列。
 *
 * 关键：后端的思考与正文是交错的（思考 → 工具 → 回答 → 思考 → 回答 …），
 * 早期版本把它们按类型分成三堆渲染，多轮思考后完全看不出先后。
 * 现在统一进 timeline，渲染严格按数组顺序走。
 */
export type AgentTimelineItem =
  | { kind: 'reasoning'; key: string; eventId?: string; text: string; done: boolean }
  | { kind: 'text'; key: string; eventId?: string; text: string; done: boolean }
  | { kind: 'tool'; key: string; step: AgentToolStep }
  | { kind: 'approval'; key: string; approval: AgentApproval }
  | { kind: 'user-input'; key: string; userInput: AgentUserInput }
  | { kind: 'error'; key: string; message: string };

/** 助手消息的完整内容：时间线 + 派生汇总 + 媒体/引用 */
export type AgentAssistantContent = {
  /**
   * 渲染真源：思考 / 工具 / 正文按到达顺序交错。
   *
   * 历史消息来自旧数据时可能没有（用 timelineOf 由 text/steps 合成）。
   */
  timeline?: AgentTimelineItem[];
  text: string;
  /** reasoning_delta 累积出来的思考内容（多段思考用空行拼接） */
  reasoning?: string;
  steps?: AgentToolStep[];
  approval?: AgentApproval;
  userInput?: AgentUserInput;
  media?: AgentMedia[];
  sources?: AgentSource[];
  /**
   * 这一轮以错误收尾（历史回放里的 error 帧）。
   * 与消息级 status='error' 不同：这里表示「这一轮执行失败」的说明文字，
   * 历史里正常显示为一条带错误提示的回答。
   */
  error?: string;
};

export type AgentMessageStatus = 'streaming' | 'done' | 'error' | 'aborted';

/** 数字分身任务来源，服务端按受信任的 Delegation.Origin 下发。 */
export type AgentTaskSource = {
  channel: string;
  accountID?: string;
};

const TASK_SOURCE_LABELS: Record<string, string> = {
  wxcom: '企业微信',
  feishu: '飞书',
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  cli: 'CLI',
};

/** 数字分身来源标签；未知渠道保留原始类型，避免新接入点被误标成企业微信。 */
export function taskSourceLabel(source?: AgentTaskSource): string {
  if (!source?.channel) return '数字分身任务';
  const [kind, account] = source.channel.split(':', 2);
  const label = TASK_SOURCE_LABELS[kind] ?? kind;
  return account ? `${label} · ${account}` : label;
}

export type AgentMessage = {
  key: string;
  role: AgentRole;
  /** 用户消息是纯文本；助手消息是结构化内容 */
  content: string | AgentAssistantContent;
  createdAt: number;
  status: AgentMessageStatus;
  attachments?: AgentAttachment[];
  /** 仅数字分身远端用户消息携带。 */
  source?: AgentTaskSource;
  /** 历史消息对应后端的轮次 id，用于 turn.replay 补全过程 */
  turnId?: string;
  /** 同一轮请求的稳定标识：历史与实时帧靠它对齐，避免恢复时重复插入 */
  reqID?: string;
  /** 该轮的过程被服务端截断（可用 replay 拉完整版） */
  truncated?: boolean;
};

/**
 * 会话列表里的一条（服务端 session.list 下发，一条对应一个 thread）。
 *
 * 一个 session（`ws_<userID>_<chatID>`）下可以有多个 thread：换过 agent 就会新建，
 * 所以列表里会出现「同一会话的多条对话」，各自延续各自的上下文。
 */
export type AgentSessionSummary = {
  /** 线程标识：拉历史时作为 session.history 的 threadID */
  threadId: string;
  /** 所属会话：续聊时作为 chat.send 的 sessionID */
  sessionId: string;
  agent: string;
  /** 首轮提问（服务端已截断 40 字），纯媒体轮次为空 */
  title: string;
  /** 末轮回答（服务端已截断 80 字） */
  preview: string;
  /** 轮次数量 */
  turns: number;
  createdAt: number;
  updatedAt: number;
  /** 该对话的累计 token 用量（列表接口直接给，列表页可展示消耗） */
  usage?: AgentTokenUsage;
};

export type AgentConversation = {
  key: string;
  label: string;
  /** 会话列表分组标题，与 Conversations.groupable 联动 */
  group: string;
  updatedAt: number;
  messages: AgentMessage[];
  /**
   * 是否允许界面事件进入缓冲或即时发送。
   *
   * 只存在当前页面内存里，必须由用户手动开启，刷新后关闭。
   * 关闭时普通事件和 waitConfirm 终态都不会记录或发送。
   */
  uiFollow?: boolean;
  /**
   * 服务端标识：只出现在「已落库」的会话上。
   *
   * - threadId：一个 thread 就是一次完整对话，拉历史时按它过滤；
   * - sessionId：续聊时 chat.send 带它（带了这个就不再传 chatID，避免服务端
   *   把 threadID 当成一个新的 chatID）；
   * - agent：该 thread 实际使用的 agent，切换历史对话时同步到顶栏选择器。
   *
   * threadId 与 sessionId 都为空的是本地草稿（还没发过消息，或刚发出第一轮还没拿到 ack）。
   */
  threadId?: string;
  sessionId?: string;
  agent?: string;
  /**
   * 手动按历史 ID 加载的会话：不是当前用户 session.list 里的条目，
   * 刷新会话列表时要保留，避免排障中的对话被列表覆盖掉。
   */
  manualHistory?: boolean;
  /** 列表副标题：末轮回答摘要 */
  preview?: string;
  /** 轮次数量（服务端给，不必拉详情就能显示「共 N 轮」） */
  turns?: number;
  /** 是否已经拉过历史（避免每次切回来都请求一遍） */
  historyLoaded?: boolean;
  /** 历史请求进行中 */
  historyLoading?: boolean;
  /** 后端还有更早的轮次（HistoryThread.hasMore） */
  hasMore?: boolean;
  /** 当前消息里最早一轮的 seq，作为下次 beforeSeq */
  oldestSeq?: number;
  /**
   * 已同步到的最新一轮 turn 的创建时间。
   *
   * 断线补发要拿它当 `since`：服务端按 **turn 的 CreateTime** 过滤，
   * 不能用消息的 createdAt（那是 completedAt，会比 createdAt 晚，反而漏掉正在生成的那轮）。
   */
  lastTurnAt?: number;
  /** 历史里存在被截断的过程（可对单轮 replay 拉完整版） */
  framesTruncated?: boolean;
  /**
   * 这条会话的 token 用量（输入框下方展示）。
   *
   * 三个来源合流：实时 `token_usage` 帧、`session.history` 的线程/轮次级用量、
   * `session.list` 的列表项累计值 —— 刷新页面后不必等新帧才有数。
   */
  usage?: AgentTokenUsage;
};

/**
 * 连接状态。
 *
 * - `error`：本次连接已断，**后台仍在按退避自动重试**（界面上要让用户看见在折腾）；
 * - `failed`：自动重连次数用尽，**已经停手**，只能由用户点「重连」再试。
 *   两个态分开是为了让提示文案诚实：还在重试时说「请点击重连」会误导，
 *   已经放弃时说「正在自动重试」则会让用户一直等一个不会来的连接。
 */
export type AgentConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error' | 'failed';

/** 当前浏览器标签页作为数字分身执行器的状态。 */
export type AgentExecutorStatus = 'unavailable' | 'off' | 'readying' | 'online' | 'revoked' | 'error';

/** 服务端 hello 下发的数字分身能力状态。 */
export type AgentDigitalTwinState = {
  enabled: boolean;
  activeTargetID: string;
  mode: string;
};

/** 后端 hello 下发的 agent 信息 */
export type AgentInfo = {
  name: string;
  description?: string;
};

/** 后端 agent.skills 下发的、当前 agent 已启用的技能 */
export type AgentSkill = {
  name: string;
  displayName?: string;
  description?: string;
  shortDescription?: string;
  path: string;
  scope?: string;
};

/* ------------------------------------------------------------------ */
/* token 用量（types.TokenUsage）                                       */
/* ------------------------------------------------------------------ */

/** 一份 token 拆分（累计或单轮），字段齐全，缺失按 0 归一 */
export type AgentTokenDetail = {
  totalTokens: number;
  inputTokens: number;
  /** 命中缓存的输入 token */
  cachedInputTokens: number;
  /** 写入缓存的输入 token */
  cacheWriteInputTokens: number;
  outputTokens: number;
  /** 深度思考消耗的 token（含在 outputTokens 里，不重复相加） */
  reasoningOutputTokens: number;
};

/**
 * 一条会话的 token 用量。
 *
 * - `total`：整段对话累计（服务端 session.list / session.history 的线程级用量）
 * - `last`：最近一次模型调用的消耗（实时帧的轮次级用量）
 * - `contextWindow`：模型上下文窗口，0 表示上游没给
 */
export type AgentTokenUsage = {
  total: AgentTokenDetail;
  last: AgentTokenDetail;
  contextWindow: number;
};

/** 输入区对外暴露的命令式接口（欢迎页快捷指令用 ref 调用） */
export type AgentComposerApi = {
  /** 覆盖输入框内容并聚焦（光标置末尾），只填充不发送，给用户留出修改余地 */
  fill: (text: string) => void;
};

/**
 * 这份明细是不是空的（没有真实 token 数）。
 *
 * 用来判断「这一路数据有没有给用量」：history 的轮次级只给 last、
 * 列表只给 total，缺的那一层是全 0 —— 合并时不能拿它去覆盖已有的值。
 */
export function isEmptyTokenDetail(detail: AgentTokenDetail): boolean {
  return detail.totalTokens === 0 && detail.inputTokens === 0 && detail.outputTokens === 0;
}

/** 空明细（引用稳定，多层合并时省掉一半对象分配） */
export const EMPTY_TOKEN_DETAIL: AgentTokenDetail = {
  totalTokens: 0,
  inputTokens: 0,
  cachedInputTokens: 0,
  cacheWriteInputTokens: 0,
  outputTokens: 0,
  reasoningOutputTokens: 0,
};

/* ------------------------------------------------------------------ */
/* 历史消息（protocol.HistoryTurn / HistoryThread）                     */
/* ------------------------------------------------------------------ */

/** 一轮对话的执行状态，与 AgentMessageStatus 分开：前者是轮次，后者是消息。 */
export type AgentTurnStatus = 'running' | 'completed' | 'interrupted' | 'failed';

/** 一轮问答 */
export type AgentHistoryTurn = {
  seq: number;
  reqID: string;
  threadID?: string;
  turnID?: string;
  agent?: string;
  question?: string;
  answer?: string;
  /** running 时前端要保留 streaming 助手消息，后续帧继续落到它上面。 */
  status: AgentTurnStatus;
  /** 毫秒时间戳 */
  createdAt: number;
  completedAt?: number;
	/** 本轮任务的来源；普通 Web 轮次为空。 */
	source?: AgentTaskSource;
  /**
   * 本轮 token 用量：只有 `last`（本轮）与 `contextWindow` 有值，`total` 恒为 0。
   * 对话累计看 AgentHistoryThread.usage；老数据没记录时为 undefined。
   */
  usage?: AgentTokenUsage;
  /** 本轮过程文本被服务端按体积上限截断，前端据此显示「完整过程」入口 */
  truncated?: boolean;
};

/** 一个线程及其轮次（threads 按创建时间升序，turns 按 seq 升序） */
export type AgentHistoryThread = {
  threadID: string;
  agent?: string;
  createdAt?: number;
  lastUpdate?: number;
  turns: AgentHistoryTurn[];
  hasMore?: boolean;
  /** 该对话的累计用量：只有 `total` 有值 */
  usage?: AgentTokenUsage;
};

/**
 * 渲染用：取内容的时间线。
 *
 * 旧消息（没有 timeline）按原渲染顺序合成一个 —— 思考 → 工具 → 错误 → 正文，
 * 等价于改造前的观感，不会因为升级而丢内容。
 */
export function timelineOf(content: AgentAssistantContent): AgentTimelineItem[] {
  if (content.timeline && content.timeline.length > 0) return content.timeline;

  const built: AgentTimelineItem[] = [];
  if (content.reasoning) {
    built.push({ kind: 'reasoning', key: 'legacy-reasoning', text: content.reasoning, done: true });
  }
  (content.steps ?? []).forEach((step) => {
    built.push({ kind: 'tool', key: `legacy-tool-${step.key}`, step });
  });
  if (content.error) {
    built.push({ kind: 'error', key: 'legacy-error', message: content.error });
  }
  if (content.text) {
    built.push({ kind: 'text', key: 'legacy-text', text: content.text, done: true });
  }
  return built;
}

/** 判断一条消息是不是助手消息并取出结构化内容 */
export function assistantContentOf(message: AgentMessage): AgentAssistantContent {
  if (typeof message.content === 'string') {
    return { text: message.content };
  }
  return message.content;
}

/**
 * 这段内容有没有可显示的东西（思考 / 工具 / 正文 / 审批 / 错误任一片段，或媒体与引用）。
 *
 * 判据必须是整条时间线，不能只看 `text` 与 `steps`：真实一轮常常是「思考 → 工具 → 正文」，
 * 只看后两者会让「只有思考」的这段时间被当成空的。骨架屏就中过这个招：
 * Bubble 在 loading=true 时根本不渲染内容，于是首轮的思考一直被骨架压着，
 * 直到第一次工具调用才把攒下的思考一次性放出来（现象是首轮不流式，之后正常）。
 */
export function hasRenderableContent(content: AgentAssistantContent): boolean {
  return (
    timelineOf(content).length > 0 ||
    Boolean(content.media?.length) ||
    Boolean(content.sources?.length)
  );
}
