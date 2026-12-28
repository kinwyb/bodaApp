/**
 * 界面桥的宿主契约。
 *
 * 页面只做两件事：描述自己（snapshot）和声明每条命令怎么执行（handlers）。
 * 「快照长什么样、命令怎么校验、回执怎么发」都在桥这一层，页面不重复实现。
 */

import type { UIAction, UIActionParam, UIGuide, UIForm, UINavItem, UISnapshotData } from '../protocol';

/**
 * 页面可主动上报的界面事件。
 *
 * 事件不是 agent 可调用的命令：触发点必须在真实用户交互里，桥只负责校验、
 * 合并和交给会话层缓冲。`events` 不进入 agent 快照，避免常驻 token。
 */
export type UIEventDefinition = {
  id: string;
  label: string;
  hint?: string;
  /** 载荷字段说明；required 字段会在发送前校验 */
  payload?: UIActionParam[];
  /**
   * 默认 batch（按 mergeBy 合并，达到阈值或随下一条用户消息发送）；
   * immediate 只用于确认框终态：确认 / 取消立即单条发送，不进普通缓冲。
   */
  delivery?: 'batch' | 'immediate';
  /**
   * 这条终态事件覆盖哪些确认命令：用于认领 agent 留下的 waitConfirm 上下文
   * （autoFollow 也按它判断）。
   * 支持一个终态事件覆盖多条需要确认的命令。
   */
  waitConfirmFor?: string | string[];
  /**
   * 该 waitConfirm 的终态自动建立一次性界面联动：即使用户没有手动开启联动，
   * agent 发起的确认上下文也会被登记，终态照常即时上报（只发这一条）。
   * 普通事件与未声明它的确认命令仍受手动开关约束。
   * 适用于「必须等用户终态才能继续」的确认（如报表查询确认）；高频命令慎用。
   */
  autoFollow?: boolean;
  /** 普通批量事件的合并对象；默认按事件类型合并 */
  mergeBy?: string[];
};

/** 一条命令的执行函数：参数来自模型，返回值作为 result 回传给模型 */
export type UIBridgeHandler = (
  params: Record<string, unknown>,
  ctx: UIBridgeExecContext,
) => unknown | Promise<unknown>;

/** 命令执行上下文：是否已经过用户审批，以及当前页面操作模式 */
export type UIBridgeExecContext = {
  /** 分身模式下由 approval 放行后为 true；页面据此跳过确认弹窗 */
  approved: boolean;
  mode?: 'read' | 'action';
  /**
   * 当前页面 view。
   *
   * 给「跨桥对象重建仍需连续」的状态做索引用（例如读前刷新的 in-flight / 失败冷却）：
   * 页面每次状态变化都会重建桥对象，闭包里的这类状态会丢，只能按 view 放到模块级。
   */
  view?: string;
};

/**
 * 需要审批的动作描述。
 *
 * 页面从**当前真实选中行/表单值**合成，桥只负责登记令牌与回执；
 * 不放进 snapshot 是为了不让动态目标（行号、单号）反复占用模型上下文。
 */
export type UIActionApprovalDraft = {
  title?: string;
  summary: string;
  danger?: boolean;
  target?: Record<string, unknown>;
};

/** 业务页面注册给桥的能力：只描述「本页」 */
export type UIBridgeHost = {
  /**
   * 生成当前页面快照；纯读取，不应有副作用。
   *
   * observe / navigate 把它整份发给模型；act 之后桥也从这里取，但发什么由桥比对新旧快照的
   * 结构指纹自己定（结构变了 full、什么都没变 result、否则只发变化的那几段）——
   * 所以它可以放心算得细一点，字节数由桥控制，页面不用管传输档位。
   * guide 也由这里给出（属于「这一页怎么操作」，与页面描述同源）。
   */
  snapshot: () => UISnapshotData;
  /** 命令 ID → 执行函数；ID 必须与 snapshot().actions[].id 对齐 */
  handlers?: Record<string, UIBridgeHandler>;
  /** 页面显式声明可上报的界面事件 */
  events?: UIEventDefinition[];
  /**
   * 分身模式下需要审批的动作描述。
   *
   * 返回 null 表示这条命令尚未迁移，仍按旧的 `waitConfirm` 弹窗流程执行。
   * 只在 `ui_act` 命中 `waitConfirm` 且 `mode=action` 时调用，不参与快照生成。
   */
  approval?: (
    actionId: string,
    params?: Record<string, unknown>,
  ) => UIActionApprovalDraft | null;
  /**
   * 是否已就绪；ui_navigate 会等它变 true 再回执。不填视为「挂载即就绪」。
   *
   * **只在快照结构本身依赖异步数据时才需要**（典型是弹窗：编辑要先把单据拉回来，
   * 字段表才是真的）。列表页的一般不填 —— 它的快照只有列目录与行数，数据行要用
   * `data.page` 现取；拿「首屏接口回来没有」当就绪条件，等于让导航陪着接口一起慢，
   * 接口慢过超时时间就报成「打开页面超时」，看起来像页面挂了。
   */
  ready?: () => boolean;
};

/**
 * 工作台级宿主：挂在 MainLayout 上，全局唯一。
 *
 * 它管「去哪」而不是「怎么操作」：当前是哪个页面、有哪些页面能打开、怎么打开。
 */
export type UIWorkbenchHost = {
  /** 当前激活页面的 view；停在主页时为空串 */
  currentView: () => string;
  /**
   * 可操作的页面清单（权限过滤后的菜单里，**只保留已接入界面桥的页面**，
   * 已平铺成 {view, title, trail}）。
   *
   * 没接桥的页面 agent 既看不见内容也执行不了命令，列出来只会让它白跑一趟
   * （navigate 过去再超时）。哪些算「已接入」由目录下的 `bridged.ts` 决定，
   * 见 `bridged.ts` / `isBridgedView`。
   */
  navigation: () => UINavItem[];
  /**
   * 这个 view 是否在当前账号的菜单里（不论有没有接入桥）。
   *
   * 只用于把 navigate 的失败原因说准：菜单里没有 = 没权限，菜单里有 = 这页没接入。
   * 两种原因的排查方向完全不同，混成一句话会让人去查权限。
   */
  canOpen?: (view: string) => boolean;
  /** 打开或激活一个页面，等价于点左侧菜单 */
  openView: (view: string, params?: Record<string, unknown>) => void;
  /**
   * 回收旧业务页签（当前激活页签与即将打开的目标页签除外）。
   *
   * 由 ui_navigate 打开页面前调用：长期运行的 agent 会不断开新页签（keep-alive
   * 让页面实例常驻内存），到上限后先回收旧的。只走 agent 导航这条路，
   * 用户手动打开页面不会触发；工作台、文件浏览等固定页签不参与。
   */
  recycleTabs?: (view: string, params?: Record<string, unknown>) => void;
};

/**
 * 弹窗层：由弹窗组件自己注册，**只在打开期间生效**。
 *
 * 为什么要单独一层而不是让页面转述：弹窗的字段、动作、提交语义都属于弹窗自己。
 * 让页面代劳的话，一个页面上有五个弹窗，`index.tsx` 里就要写五份字段映射 + 动作表 + 处理函数，
 * 页面文件变成瓶颈 —— 改弹窗还得回页面里改，且页面被某个弹窗的形状绑死。
 *
 * 打开时的覆盖规则在桥里统一实现（页面与弹窗都不用管）：
 * 弹窗的 actions 顶掉页面工具栏动作、mode 变 form、filters/data 清空（它们被弹窗挡住了）。
 * 同时只会有一个弹窗打开，所以「后注册的生效」等价于「最上面那个生效」。
 *
 * **表单类弹窗请提供 `form.setMany`**（一次收一整张 `{字段id: 新值}`），别只给 `form.set`：
 * 一次 `ui_act` 只能带一条命令，逐字段设的话 16 个字段就是 16 次往返、16 段补丁、16 轮推理 ——
 * 模型每一轮都要重新读一遍才知道下一个填什么。写入顺序（哪几个字段要先检测/查人）由弹窗自己定。
 */
export type UIDialogHost = {
  /** 快照里的 form 段：弹窗的标题、模式、字段与取值 */
  snapshot: () => UIForm;
  /** 弹窗自己的动作表，打开期间顶掉页面工具栏动作 */
  actions: () => UIAction[];
  /** 弹窗自己的命令处理（form.setMany / form.set / form.submit / ...） */
  handlers: Record<string, UIBridgeHandler>;
  /** 弹窗显式声明可上报的界面事件 */
  events?: UIEventDefinition[];
  /** 同 `UIBridgeHost.approval`：弹窗内的确认动作也可走审批 */
  approval?: (
    actionId: string,
    params?: Record<string, unknown>,
  ) => UIActionApprovalDraft | null;
  /** 本弹窗的操作说明；不填则沿用页面的 guide */
  guide?: UIGuide;
  /** 是否已就绪（编辑/复制要先把数据拉回来，那之前字段是空的） */
  ready?: () => boolean;
};
