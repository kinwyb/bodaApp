/**
 * 处理服务端下发的界面请求（ui.request）。
 *
 * 契约：每条请求恰好调用一次 respond。**失败也要回** —— 服务端在同步等待回执，
 * 不回答就是超时，模型只会看到「超时」而不知道「为什么不行」。
 *
 * 四个操作：
 * - observe   合成当前快照：工作台给导航，页面给自己的那一段
 * - act       执行当前页面的命令（必须带 rev）；回什么**由桥比对新旧快照自己定**
 *             （结构变了 full、什么都没变 result、否则 patch），页面的 `returns` 只是覆盖
 * - navigate  打开/切换页面，等目标页就绪再回执；只给 query 则只搜菜单、不导航
 * - screenshot 把当前业务界面截图上传到文件服务，只回 fileID（图片字节不走 ws）
 */

import type {
  UIActionReturn,
  UIDataSummary,
  UIField,
  UIFieldPatch,
  UIForm,
  UIFormPatch,
  UINavItem,
  UIPendingApproval,
  UIRequestPayload,
  UISnapshot,
  UISnapshotData,
  UISnapshotPatch,
  UITablePatch,
} from '../protocol';
import { resolveViewPath } from '@/pages/registry';
import { isDebugEnv, stableStringify } from '@/utils';
import { UI_SNAPSHOT_VERSION } from '../protocol';
import type { AgentUIRequest } from '../transport';
import {
  anchorOf,
  bumpRev,
  currentRev,
  consumeActionApproval,
  getDialogHost,
  getPageHost,
  mintActionApprovalToken,
  rememberActionApproval,
  rememberWaitConfirm,
  rememberRevContext,
  revContextOf,
  setAnchor,
  withUIEventSuppression,
  getWorkbenchHost,
  waitConfirmAutoFollow,
} from './store';
import type { RevContext } from './store';
import type { UIBridgeHost, UIDialogHost, UIWorkbenchHost } from './types';
import { encodeSnapshot, encodePatch } from './encoder';
import { actionBlockedByMode, applyActionMode } from './action-policy';
import { captureScreenshot } from './screenshot';
import { uploadAgentFile } from '../files';

/** 没有业务页面时快照里的 view 标识（对应 MainLayout 的工作台页签） */
const HOME_VIEW = 'home';

/**
 * 等目标页面就绪的上限。
 *
 * 超时不一定算失败：宿主已经注册（页面确实打开了、桥也在）就照常回执，
 * 只是提示数据可能还没到；宿主根本不存在才算失败（见 runNavigate）。
 */
const NAVIGATE_TIMEOUT_MS = 5000;
/** 操作后等页面就绪的上限：这里等不到不算失败（动作本身已经执行了），只是快照可能不够新 */
const ACT_READY_TIMEOUT_MS = 3000;
/** 就绪轮询间隔 */
const READY_POLL_MS = 50;
/** observe 一次最多带多少条导航：菜单上百项，每次全量下发纯浪费，完整检索走 ui_navigate 的 query */
const NAVIGATION_LIMIT = 50;
/** 菜单搜索结果上限 */
const NAVIGATION_MATCH_LIMIT = 20;

/**
 * 回执的三种形态（见协议的 `UIActionReturn`）：
 * - `result` 只回 result：纯读，或「执行完状态与上次发出去的一模一样」
 * - `patch`  回 result + 变化的那几段（默认档）
 * - `full`   回 result + 整页快照：模型手里那份已经看不懂现在这页了
 *
 * 谁定的：命令自己声明的 `returns` 优先（那是页面作者的明确意图）；
 * 没声明就由 `decideReceipt` 比对新旧快照的指纹得出 —— 页面正常不用写。
 */
type UIActionMode = UIActionReturn;

/** 还没盖结构指纹的快照（composeSnapshot 先拼内容、最后一次性算 fp） */
type SnapshotContent = Omit<UISnapshot, 'fp'>;

/** 创建请求处理器，交给 transport.onUIRequest 订阅 */
export function createUIRequestHandler(): (request: AgentUIRequest) => void {
  return (request) => {
    void answer(request);
  };
}

async function answer(request: AgentUIRequest): Promise<void> {
  const workbench = getWorkbenchHost();
  const mode = request.payload.mode;
  if (!workbench) {
    request.respond({ ok: false, error: '界面桥没有接入工作台（MainLayout 未注册）' });
    return;
  }

  try {
    if (request.payload.op === 'screenshot') {
      const view = currentViewOf(workbench);
      // 截图给人看：上传到文件服务后只回 fileID，图片字节不走 ws
      const uploaded = await uploadAgentFile(await captureScreenshot());
      request.respond({
        ok: true,
        rev: currentRev(view),
        screenshot: {
          fileID: uploaded.id,
          name: uploaded.name,
          mime: uploaded.mime,
          size: uploaded.size,
        },
      });
      return;
    }

    if (request.payload.op === 'observe') {
      const view = currentViewOf(workbench);
      const snapshot = composeSnapshot(workbench, view, mode);
      // 整页快照发出去就等于重新锚定：之后所有补丁都以这一份为基准
      rememberFull(view, snapshot);
      request.respond({
        ok: true,
        rev: currentRev(view),
        snapshot: encodeSnapshot(snapshot),
      });
      return;
    }

    if (request.payload.op === 'navigate') {
      const outcome = await runNavigate(workbench, request.payload);
      const snapshot = composeSnapshot(workbench, outcome.view, mode);
      rememberFull(outcome.view, snapshot);
      request.respond({
        ok: true,
        rev: currentRev(outcome.view),
        result: outcome.result,
        snapshot: encodeSnapshot(snapshot),
      });
      return;
    }

    const view = currentViewOf(workbench);
    const pageHost = getPageHost(view);
    const dialogHost = getDialogHost(view);
    if (!pageHost && !dialogHost) {
      throw new Error(
        `当前是${view === HOME_VIEW ? '工作台主页' : `页面 ${view}`}，没有可执行的命令；` +
          '请先用 ui_navigate 打开目标页面',
      );
    }
    const outcome = await runAction(workbench, view, request.payload, request.id, mode);
    if (outcome.kind === 'pendingApproval') {
      // 动作尚未执行：不推进 rev、不取快照，等用户审批后由后端带令牌重发。
      request.respond({
        ok: true,
        rev: currentRev(view),
        pendingApproval: outcome.approval,
      });
      return;
    }
    /*
     * 命令显式声明了 `returns: 'result'`（纯读）就到此为止：**不推版本、不等落定、不回状态**。
     *
     * 翻页读数据是 agent 最频繁的动作（一次几十上百条），如果每次带一份整页快照：
     * - 上下文被同一份「目录」反复冲刷；
     * - rev 被推进，模型下一次读还得先重新 observe，一条命令变两条。
     * 产出本来就在 result 里，快照帮不上忙。这一档也是唯一值得页面动手声明的：
     * 不声明也行（桥 diff 出来同样是「什么都没变」），但那就白等一趟页面落定。
     */
    if (outcome.declared === 'result') {
      request.respond({ ok: true, rev: currentRev(view), result: outcome.value ?? null });
      return;
    }

    // 命令执行过了就推进版本：回执里带着新 rev，模型下一条命令直接用它
    bumpRev(view);
    /*
     * 等这次操作真正落定再取快照。
     *
     * 很多动作是异步的：打开编辑弹窗要先把订单拉回来、改筛选条件要等接口返回。
     * 不等的话，回执里的快照是「操作刚发出去」的样子 —— 编辑弹窗里字段全空，
     * 模型会以为这单本来就是空白的。等不到不算失败（动作确实执行了），只是快照未必够新。
     */
    // handler 返回后页面还可能异步重渲染（例如选中后拉明细）。把落定窗口一并抑制，
    // 避免 agent 的 ui_act 通过 selection.change 反过来唤醒自己。
    await withUIEventSuppression(async () => {
      await waitForReady(view, ACT_READY_TIMEOUT_MS);
      await settleBeforeSnapshot();
    });
    const base = { ok: true as const, rev: currentRev(view), result: outcome.value ?? null };
    const receipt = decideReceipt(view, composeSnapshot(workbench, view, mode), outcome.declared);

    if (receipt.mode === 'full') {
      request.respond({ ...base, snapshot: encodeSnapshot(receipt.snapshot) });
      return;
    }
    if (receipt.mode === 'patch') {
      request.respond({ ...base, patch: encodePatch(receipt.patch) });
      return;
    }
    // 执行完状态与上次发出去的那份一模一样：没什么可合并的，只回一句执行结果
    request.respond(base);
  } catch (error) {
    /*
     * 取**最新**的工作台宿主，不是函数开头那个。
     *
     * `answer` 开头拿到的 host 对象里 `currentView` 是当次渲染的闭包：navigate 已经把页签切走了，
     * 用旧闭包读到的还是切换前的 view（空 → 归一成 home），回执里的补丁就会挂在「工作台」上，
     * 排查的人会以为页面根本没打开。
     */
    const latest = getWorkbenchHost() ?? workbench;
    const view = currentViewOf(latest);
    const patch = buildSnapshotPatch(latest, view, mode);
    request.respond({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      rev: currentRev(view),
      /*
       * 失败也带上页面此刻的变化：错误往往只存在于状态里（表单红格、明细校验），
       * 不回过去的话模型得再 observe 一次才看得到「到底哪里不对」，中间还会自我怀疑。
       * 但回的是**补丁**：失败时结构不会变（弹窗没开成、页面没切走），
       * 而一份整页快照恰恰是这条回执里最贵、也最没用的部分。
       * 取状态本身失败就省略它 —— 回执必须发出去，不能因为附赠信息再炸一次。
       */
      patch: patch ? encodePatch(patch) : undefined,
    });
  }
}

/** 尽力而为地取快照：任何异常都吞掉，返回 undefined（回执优先） */
function trySnapshot(workbench: UIWorkbenchHost, view: string, mode: UIRequestPayload['mode']): UISnapshot | undefined {
  try {
    return composeSnapshot(workbench, view, mode);
  } catch {
    return undefined;
  }
}

/**
 * 回执补丁：**只取快照里真正会变的那几段**。
 *
 * 这里仍然会生成一份完整快照 —— 那是浏览器侧的计算（不占 token），
 * 取值、行数、排序、字段锁、命令可用性都得从它里面取；发给模型的只有变了的那几段。
 */
function buildSnapshotPatch(
  workbench: UIWorkbenchHost,
  view: string,
  mode: UIRequestPayload['mode'],
): UISnapshotPatch | undefined {
  const snapshot = trySnapshot(workbench, view, mode);
  if (!snapshot) return undefined;
  const patch = toSnapshotPatch(snapshot, structureKey(snapshot));
  // 补丁发出去就算重新锚定：模型会把它合并进手里那份，下一次 diff 以这份全量投影为基准
  const anchor = anchorOf(view);
  setAnchor(view, { structure: patch.basedOn, dynamic: dynamicKey(patch), state: patch });
  rememberRevContext(view, snapshot.rev, revContextOfSnapshot(snapshot, patch.basedOn));
  const delta = anchor && anchor.structure === patch.basedOn ? diffPatch(anchor.state, patch) : patch;
  // 失败但页面什么都没变时，就别发一份只有 view + basedOn 的空补丁
  return hasContent(delta) ? delta : undefined;
}

/** 除了定位用的 view / basedOn 之外还有没有内容 */
function hasContent(patch: UISnapshotPatch): boolean {
  const { view: _view, basedOn: _basedOn, ...rest } = patch;
  return Object.keys(rest).length > 0;
}

/** 完整快照 → 补丁：目录类内容（columns / guide / params / label / type）一概不带 */
function toSnapshotPatch(snapshot: SnapshotContent, structure: string): UISnapshotPatch {
  const patch: UISnapshotPatch = {
    view: snapshot.view,
    // 模型拿它对一下手里那份快照的 fp，对不上就该重新 observe
    basedOn: structure,
    // 命令可用性跟着状态变（选中了才亮），而它比整张动作表小一个数量级
    enabled: snapshot.actions.filter((item) => !item.disabled).map((item) => item.id),
  };
  if (snapshot.mode) patch.mode = snapshot.mode;

  /*
   * 弹窗那一层的补丁就是表单本身：字段值、锁、报错。
   * 此时 tables 被弹窗挡住（full 快照里也是置空的），补丁不重复表达「看不见」。
   */
  if (snapshot.form) {
    patch.form = toFormPatch(snapshot.form);
    return patch;
  }

  /*
   * 数据查询条件（页面级，业务层负责）：只列变了的那几项。
   * 表的筛选不走这里 —— 它在表段里（`tables[].filters`），由表桥自动读写。
   */
  if (snapshot.query && snapshot.query.length > 0) {
    patch.query = snapshot.query.map(toFieldPatch);
  }
  /*
   * 表段：`tables` 是唯一容器，单表页面也走这里。
   * 表的筛选 / 选中由 `toTablePatch` 以「当前值」形式带上（见那个函数）。
   */
  if (snapshot.tables && snapshot.tables.length > 0) {
    patch.tables = snapshot.tables.map(toTablePatch);
  }
  return patch;
}

/**
 * decideReceipt 的结果是**可辨识联合**：`mode` 决定携带哪一份数据。
 *
 * 不用「可选字段 + mode」那种形状：那样调用方即便在 `mode === 'full'` 分支里，
 * `snapshot` 在类型上仍是 `UISnapshot | undefined`，编码时会传进 undefined。
 */
type Receipt =
  | { mode: 'full'; snapshot: UISnapshot }
  | { mode: 'patch'; patch: UISnapshotPatch }
  | { mode: 'result' };

/**
 * **这条命令该回什么，由桥比对新旧快照得出**（页面正常不用声明 `returns`）：
 *
 * 1. 从没给过这一页完整快照（`anchorOf` 为空）→ `full`：模型手里什么都没有。
 * 2. 结构指纹变了（换了视野：开弹窗、切模式、命令表或列目录变了）→ `full`：
 *    模型手里那份已经解释不了现在这页，只给补丁它就照着旧目录推理。
 * 3. 结构没变、而补丁要说的内容与上次发出去的**一字不差** → `result`：没什么可合并的。
 * 4. 其余 → `patch`。
 *
 * 命令显式声明过 `returns` 就以它为准（`result` 还能让桥省掉等页面落定那一趟）。
 * 声明成 `patch` 但其实结构变了也不会有人拦着：那种补丁的 `basedOn` 与模型手里那份的
 * `fp` 对不上，模型自己会去 observe —— 指纹就是给这种误用兜底的。
 */
function decideReceipt(
  view: string,
  snapshot: UISnapshot,
  declared: UIActionReturn | null,
): Receipt {
  const structure = structureKey(snapshot);
  const full = toSnapshotPatch(snapshot, structure);
  const dynamic = dynamicKey(full);
  const anchor = anchorOf(view);
  const mode: UIActionMode =
    declared ??
    (anchor === null || anchor.structure !== structure
      ? 'full'
      : anchor.dynamic === dynamic
        ? 'result'
        : 'patch');
  // 无论发的是哪一种，模型合并之后看到的就是这一份（result 时两者本就相同）
  setAnchor(view, { structure, dynamic, state: full });
  rememberRevContext(view, snapshot.rev, revContextOfSnapshot(snapshot, structure));
  if (mode === 'full') return { mode: 'full', snapshot };
  /*
   * 补丁本身也是增量的：拿锚点里那份全量投影逐条比，只发变了的那几项。
   *
   * 命令把 `returns` 覆盖成 patch、可这次其实什么都没动时，diff 出来是空的 ——
   * 那就退化成只回 result，别发一份只有 view + basedOn 的占位补丁（模型合并了个寂寞）。
   */
  if (mode === 'patch') {
    const delta = diffPatch(anchor?.state, full);
    return hasContent(delta) ? { mode: 'patch', patch: delta } : { mode: 'result' };
  }
  return { mode: 'result' };
}

/** 发整页快照（observe / navigate）等于重新锚定：之后的补丁都以这一份为基准 */
function rememberFull(view: string, snapshot: UISnapshot): void {
  const structure = structureKey(snapshot);
  const full = toSnapshotPatch(snapshot, structure);
  setAnchor(view, { structure, dynamic: dynamicKey(full), state: full });
  rememberRevContext(view, snapshot.rev, revContextOfSnapshot(snapshot, structure));
}

/**
 * 模型在某个 rev 上看到的「结构 + 写目标」。
 *
 * 写目标只对表单有意义：同一个弹窗结构，`recordId` 换了就是另一张单，
 * 旧快照里的字段值不能当成这一单的。
 */
function revContextOfSnapshot(
  snapshot: { form?: UIForm | null },
  structure: string,
): RevContext {
  return {
    structure,
    target: snapshot.form ? `${snapshot.form.id}#${snapshot.form.recordId ?? 'new'}` : '',
  };
}

/** 值比较：补丁里每个「给不给」都问它（浏览器侧计算，不占 token） */
function same(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

/**
 * 记录数组按 id 逐条比：只列变了的条目。
 *
 * 条目集合本身变了（字段多了少了）理论上属于结构变化、上面已经发 full，
 * 这里再兜一层：对不上就整段给，宁可多发也不给模型一份合不出来的补丁。
 */
function diffEntries<T extends { id: string }>(prev: T[] | undefined, next: T[]): T[] {
  if (!prev || prev.length === 0 || prev.length !== next.length) return next;
  const prevById = new Map(prev.map((item) => [item.id, item]));
  const changed = next.filter((item) => !same(prevById.get(item.id), item));
  return changed.length > 0 ? changed : next;
}

/** 表格段按键逐条比；一个键都没变就整段不给 */
function diffTable(prev: UITablePatch | undefined, next: UITablePatch): UITablePatch | null {
  if (!prev) return next;
  const out: Record<string, unknown> = { name: next.name };
  let touched = false;
  (Object.keys(next) as (keyof UITablePatch)[]).forEach((key) => {
    if (key === 'name') return;
    if (!same(prev[key], next[key])) {
      out[key] = next[key];
      touched = true;
    }
  });
  return touched ? (out as unknown as UITablePatch) : null;
}

/**
 * 补丁的补丁：拿上一次发出去的全量投影逐条比，只发真正变了的项。
 *
 * 存在的理由很具体 —— 表单弹窗有 16 个字段，改 2 个就把 16 项的
 * `{id,value,readOnly,errors}` 重发一遍（约 900 字节）是白付的钱；
 * `enabled`、行数、排序这些没动的段同理。没出现的项表示「没变」，与整段合并规则一致。
 */
function diffPatch(prev: UISnapshotPatch | null | undefined, next: UISnapshotPatch): UISnapshotPatch {
  if (!prev || prev.basedOn !== next.basedOn) return next;
  const out: UISnapshotPatch = { view: next.view, basedOn: next.basedOn };
  if (!same(prev.mode, next.mode)) out.mode = next.mode;
  if (!same(prev.enabled, next.enabled)) out.enabled = next.enabled;

  if (!same(prev.query, next.query) && next.query) {
    out.query = diffEntries(prev.query, next.query);
  }

  if (next.form) {
    const before = prev.form;
    const form: UIFormPatch = { id: next.form.id };
    let touched = false;
    (['title', 'mode', 'recordId', 'dirty', 'errors'] as const).forEach((key) => {
      if (next.form && !same(before?.[key], next.form[key])) {
        (form as Record<string, unknown>)[key] = next.form[key];
        touched = true;
      }
    });
    const nextFields = next.form.fields ?? [];
    if (!same(before?.fields, nextFields)) {
      form.fields = diffEntries(before?.fields, nextFields);
      touched = true;
    }
    if (touched) out.form = form;
    return out;
  }

  if (next.tables && next.tables.length > 0 && !same(prev.tables, next.tables)) {
    const prevByName = new Map((prev.tables ?? []).map((table) => [table.name, table]));
    const tables = next.tables
      .map((table) => diffTable(prevByName.get(table.name), table))
      .filter((table): table is UITablePatch => table !== null);
    if (tables.length > 0) out.tables = tables;
  }
  return out;
}

/**
 * 结构指纹：这份快照里「模型必须先知道、补丁才有意义」的那部分。
 *
 * 只算目录类内容 —— 命令的 `disabled` / 字段的取值 / 行数排序都不在这里，
 * 它们是补丁要表达的东西，进了指纹就等于每条命令都要重发整页快照。
 * `navigation` 也算结构：补丁表达不了菜单变化，菜单一变就得给 full。
 */
function structureKey(snapshot: SnapshotContent): string {
  /*
   * 按 `name` 排序再算：表在数组里的位置对模型没有意义（定位只认 name），
   * 但 `stableStringify` 对顺序敏感 —— 页面重排一次数组不该换来一次整页重发。
   */
  const tables = [...(snapshot.tables ?? [])].sort((a, b) => (a.name < b.name ? -1 : 1));
  return hash8(
    stableStringify({
      view: snapshot.view,
      title: snapshot.title,
      mode: snapshot.mode,
      guide: snapshot.guide,
      navigation: snapshot.navigation,
      actions: snapshot.actions.map((item) => ({
        id: item.id,
        label: item.label,
        group: item.group,
        danger: item.danger,
        params: item.params,
      })),
      /*
       * 查询条件的**目录**（字段表）进指纹，取值不进 —— 加一个查询字段属于结构变化。
       */
      querySchema: (snapshot.query ?? []).map(fieldSchema),
      /*
       * 表的目录只有「有哪些表、主键是什么、有哪些列」。
       *
       * **`readable` / `visible` / `total` / `sorts` / `filters` / `selection` 绝对不能进来**：
       * 它们是「此刻怎么样」，进了指纹就等于「切一次标签页 = 整页重发一次」、
       * 「筛一个条件 = 整页重发一次」。一页多表页面正是靠这条省下来的。
       */
      tableSchema: tables.map((table) => ({
        name: table.name,
        rowKey: table.rowKey,
        columns: table.columns,
      })),
      formSchema: snapshot.form
        ? { id: snapshot.form.id, fields: snapshot.form.fields.map(fieldSchema) }
        : null,
    }),
  );
}

/** 字段的目录类内容（取值、锁、报错属于变化段，不进这里） */
function fieldSchema(field: UIField): Record<string, unknown> {
  return {
    id: field.id,
    label: field.label,
    type: field.type,
    options: field.options,
    required: field.required,
    hint: field.hint,
  };
}

/** 变化段指纹：补丁要发的内容一字不差时，这一档就退化成一句执行结果 */
function dynamicKey(patch: UISnapshotPatch): string {
  const { view: _view, basedOn: _basedOn, ...rest } = patch;
  return hash8(stableStringify(rest));
}

/**
 * FNV-1a（32 位）取 8 位十六进制。
 *
 * 只用于「这两份结构是否相同」，不当校验和用：碰撞的后果是多一次或少一次 full，
 * 而这里比对的输入最多几千字符，8 位 hex 的碰撞概率足够低。
 */
function hash8(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** 表格段里会变的是行数、排序、分组、筛选、选中、统计行位置、激活行与可读/可见；列目录不变（它属于 full） */
function toTablePatch(table: UIDataSummary): UITablePatch {
  const patch: UITablePatch = {
    name: table.name,
    total: table.total,
    loaded: table.loaded,
    sorts: table.sorts,
    grouped: table.grouped,
    /*
     * 可读/可见、筛选、选中**都给当前值，不给「变化量」**：省略只能表示「没变」，
     * 那么「从读不到恢复到读得到」「筛完又清空」「取消选中」就永远发不出去，
     * 模型会一直以为那张表还是空的 / 还在筛 / 还选着。
     * 没变时 `diffTable` 自动不发给模型，所以这里给全不会让补丁变胖。
     */
    readable: table.readable !== false,
    visible: table.visible !== false,
    stale: table.stale === true,
    filters: table.filters ?? [],
    selection: table.selection ?? { count: 0, activeRowId: null, rowIds: [] },
  };
  if (patch.readable === false && table.readableReason) {
    patch.readableReason = table.readableReason;
  }
  /*
   * 过期但没给原因也要给空串：这样「编辑中」这类原因消失（但仍过期）时
   * 能发出一条 `stR=`（空），否则模型会一直记着上一次的原因。
   * 恢复新鲜由 `st+` 表示，那时不再带 staleReason。
   */
  if (patch.stale) patch.staleReason = table.staleReason ?? '';
  if (table.summaryRow !== undefined) patch.summaryRow = table.summaryRow;
  /*
   * 激活行只给「行号」：主键在 `selection.activeRowId` 里，
   * 完整一行用 `<name>.row` 按主键取（补丁不带整条记录）。
   */
  if (table.activeRowIndex !== undefined) patch.activeRowIndex = table.activeRowIndex;
  return patch;
}

/** 表单段里会变的是模式、脏标记、报错与每个字段的取值 / 锁 / 报错 */
function toFormPatch(form: UIForm): UIFormPatch {
  const patch: UIFormPatch = {
    id: form.id,
    title: form.title,
    mode: form.mode,
    recordId: form.recordId,
    fields: form.fields.map(toFieldPatch),
  };
  if (form.errors.length > 0) patch.errors = form.errors;
  if (form.dirty !== undefined) patch.dirty = form.dirty;
  return patch;
}

/** 字段 → 补丁形状：只留给值、锁与报错（label / type / options 属于目录） */
function toFieldPatch(field: UIField): UIFieldPatch {
  const patch: UIFieldPatch = { id: field.id, value: field.value ?? null };
  if (field.readOnly !== undefined) patch.readOnly = field.readOnly;
  if (field.errors && field.errors.length > 0) patch.errors = field.errors;
  return patch;
}

/** 当前激活页面的 view；停在主页时归一成 HOME_VIEW，便于按 view 取宿主与版本 */
function currentViewOf(workbench: UIWorkbenchHost): string {
  return workbench.currentView() || HOME_VIEW;
}

/**
 * 合成快照：工作台提供导航，业务页面提供自己那一段。
 *
 * 导航只在「没有业务页面」时给：已经在某个业务页里时，模型要的是这页能做什么，
 * 而不是再列一遍菜单（token 花在这上面不值）。
 */
function composeSnapshot(workbench: UIWorkbenchHost, view: string, mode: UIRequestPayload['mode']): UISnapshot {
  const base = baseSnapshot(workbench, view);
  const dialog = getDialogHost(view);
  /*
   * `fp` 是结构指纹（发给模型时带上，补丁的 `basedOn` 就是它）。
   * 两个分支各先拼内容再算：指纹只覆盖目录类字段，多算一次不占 token。
   */
  if (!dialog) {
    const content: SnapshotContent = {
      v: UI_SNAPSHOT_VERSION,
      rev: currentRev(base.view),
      ts: Date.now(),
      ...base,
      actions: applyActionMode(base.actions, mode),
    };
    return { ...content, fp: structureKey(content) };
  }

  /*
   * 弹窗打开时，它才是用户此刻的视野：动作、模式、form 段都换成弹窗自己的，
   * 列表的查询条件与表格收起（它们被弹窗挡住，发出去只会让模型对着看不见的内容推理）。
   * 这条覆盖规则写在桥里，所以页面和弹窗都不用各自实现一遍。
   */
  const content: SnapshotContent = {
    v: UI_SNAPSHOT_VERSION,
    rev: currentRev(base.view),
    ts: Date.now(),
    view: base.view,
    title: base.title,
    mode: 'form',
    guide: dialog.guide ?? base.guide,
    actions: applyActionMode(dialog.actions(), mode),
    query: [],
    tables: [],
    form: dialog.snapshot(),
  };
  return { ...content, fp: structureKey(content) };
}

/**
 * 开发期：把「明明有 bridged.ts，为什么宿主是空的」的两种成因打到控制台一次。
 *
 * 这条日志存在的理由是它很难靠现象区分 —— 页签都打开了，快照都同样难看，
 * 但一边要补页面目录、另一边要查渲染异常。生产环境不打（isDebugEnv 常量，打包会折掉）。
 */
const warnedViews = new Set<string>();
function warnMissingHost(view: string, pagePath: string | null): void {
  if (warnedViews.has(view)) return;
  warnedViews.add(view);
  if (pagePath === null) {
    console.warn(
      `[ui-bridge] ${view} 没有注册页面宿主，且 registry 里没有这个 View 的页面目录 —— ` +
        '当前渲染的是通用列表页 ViewPage。新增目录后 dev 可能要重启（import.meta.glob 是构建期映射），' +
        '页签若早就打开过，还要关掉重开（元素被缓存了）。',
    );
    return;
  }
  console.warn(
    `[ui-bridge] ${view} 的页面已登记（${pagePath}），但没有注册界面桥：` +
      '检查该页面是否调用了 useUIBridgeHost、lazy 是否加载失败、渲染时是否抛错。',
  );
}

/** 页面自己那一段：页面宿主，或工作台主页的两条兜底 */
function baseSnapshot(workbench: UIWorkbenchHost, view: string): UISnapshotData {
  const pageHost = getPageHost(view);
  if (pageHost) return pageHost.snapshot();
  if (view === HOME_VIEW) {
    return {
      view: HOME_VIEW,
      title: '工作台',
      actions: [],
      navigation: workbench.navigation().slice(0, NAVIGATION_LIMIT),
    };
  }
  /*
   * 页面存在但没接入界面桥。两种成因要分开说，否则排查方向完全不同：
   * - 这个 View 没有对应页面目录 → registry 兜底渲染通用列表页 ViewPage，它本来就没有桥；
   * - 有页面、但 `useUIBridgeHost` 没执行（lazy 加载失败 / 渲染抛错 / 组件不是那个文件）。
   * 两者都不伪装成主页，否则排查起来会以为是导航出了问题。
   */
  const pagePath = resolveViewPath(view);
  if (isDebugEnv) warnMissingHost(view, pagePath);
  return {
    view,
    title:
      pagePath === null
        ? `${view}（没有对应页面，渲染的是通用列表页）`
        : `${view}（页面没有接入界面桥）`,
    actions: [],
    navigation: workbench.navigation().slice(0, NAVIGATION_LIMIT),
  };
}

/**
 * 幂等写：重复执行结果相同，旧 rev 上重放不会多出一次副作用。
 *
 * 判据是「设成给定值」，不是「改状态」—— 所以 `form.submit`、`matrix.remove` 这类
 * 每执行一次都算一次的写命令不在里面。命名与桥生成的命令一致（见 form.ts / table.ts）：
 * - `form.set` / `form.setMany`：把字段设成给定值；
 * - `query.set`：把页面查询条件设成给定值；
 * - `<表名>.filter` / `<表名>.filter.clear` / `<表名>.select`：把筛选、选中设成给定值。
 */
const IDEMPOTENT_WRITE = /^(?:form\.setMany|form\.set|query\.set|[\w$.-]+\.(?:filter|filter\.clear|select))$/;

/** 分身审批令牌有效期：和后端 approval 的等待窗口保持一致 */
const ACTION_APPROVAL_TTL_MS = 5 * 60 * 1000;

type ActionRun =
  | { kind: 'done'; declared: UIActionReturn | null; value: unknown }
  | { kind: 'pendingApproval'; approval: UIPendingApproval };

/** 执行一条命令；任何不满足的前置条件都抛成模型可读的原因 */
async function runAction(
  workbench: UIWorkbenchHost,
  view: string,
  payload: UIRequestPayload,
  requestId: string,
  mode: UIRequestPayload['mode'],
): Promise<ActionRun> {
  const cmd = payload.cmd ?? '';
  if (!cmd) {
    throw new Error('缺少命令 ID');
  }

  const dialog = getDialogHost(view);
  const pageHost = getPageHost(view);
  if (!dialog && !pageHost) {
    throw new Error('当前页面已经切换，请重新 ui_observe');
  }
  // 动作表与处理函数都跟着「此刻是谁的视野」走：弹窗打开时查弹窗，否则查页面
  const actions = dialog ? dialog.actions() : (pageHost?.snapshot().actions ?? []);
  const action = actions.find((item) => item.id === cmd);
  if (!action) {
    throw new Error(`命令不可用：${cmd}。请以最近一次 ui_observe 返回的 actions[].id 为准`);
  }
  if (actionBlockedByMode(action, mode)) {
    throw new Error(`命令 ${cmd} 不可执行：只读数字分身不能执行写操作`);
  }
  assertRevFresh(workbench, view, payload.rev, action.id, action.returns, mode);
  if (action.disabled) {
    throw new Error(`命令 ${cmd} 当前不可执行：${action.disabledReason ?? '页面状态不允许'}`);
  }

  /*
   * 分身模式下，已迁移的确认动作改走用户审批：
   * 首次 ui_act 只登记令牌并回 pendingApproval，后端据此发 approval、阻塞本轮；
   * 用户允许后后端带 confirmToken 重发，桥校验页面状态未变才真正执行。
   * 没有 approval 描述的命令（含需要填原因/订单号的弹窗）继续走旧 waitConfirm 流程。
   */
  const approvalHost = dialog ?? pageHost;
  const approvalDraft =
    action.waitConfirm && mode === 'action' && payload.supportsApproval === true
      ? (approvalHost?.approval?.(action.id, payload.params) ?? null)
      : null;
  let approved = false;
  if (approvalDraft) {
    if (!payload.confirmToken) {
      const token = mintActionApprovalToken();
      const expiresAt = Date.now() + ACTION_APPROVAL_TTL_MS;
      const params = payload.params ?? {};
      rememberActionApproval(token, {
        view,
        actionId: action.id,
        rev: payload.rev,
        paramsKey: stableStringify(params),
        targetKey: stableStringify(approvalDraft.target ?? null),
        expiresAt,
        requestId,
      });
      return {
        kind: 'pendingApproval',
        approval: {
          view,
          actionId: action.id,
          title: approvalDraft.title ?? action.label,
          summary: approvalDraft.summary,
          danger: approvalDraft.danger ?? action.danger === true,
          target: approvalDraft.target,
          token,
          expiresAt,
        },
      };
    }

    const pending = consumeActionApproval(payload.confirmToken);
    if (!pending || pending.view !== view || pending.actionId !== action.id) {
      throw new Error('审批令牌无效或已过期，请重新发起操作');
    }
    if (stableStringify(payload.params ?? {}) !== pending.paramsKey) {
      throw new Error('审批参数与当前请求不一致，请重新发起操作');
    }
    const currentDraft = approvalHost?.approval?.(action.id, payload.params) ?? null;
    if (!currentDraft || stableStringify(currentDraft.target ?? null) !== pending.targetKey) {
      throw new Error('页面选中项已变化，审批已作废，请重新 ui_observe 后再操作');
    }
    if (pending.rev !== undefined && !revStillMatches(workbench, view, pending.rev, mode)) {
      throw new Error('页面状态已变化，审批已作废，请重新 ui_observe 后再操作');
    }
    approved = true;
  }

  const run = dialog?.handlers[cmd] ?? pageHost?.handlers?.[cmd];
  if (!run) {
    throw new Error(`命令 ${cmd} 还没有接入处理函数`);
  }
  // agent 自己触发的界面变化不能反过来再唤醒 agent；确认框后续的用户终态不受这里影响。
  const value = await withUIEventSuppression(() =>
    run(payload.params ?? {}, { approved, mode, view }),
  );
  if (action.waitConfirm && !approved) {
    rememberWaitConfirm(view, action.id, requestId, waitConfirmAutoFollow(view, action.id));
  }
  // 这里只把命令**自己声明的**档位带出去（可能是 undefined = 交给桥 diff），
  // 真正决定回什么在 decideReceipt —— 别在这里补默认值，一补就又把 diff 变成摆设。
  return { kind: 'done', declared: action.returns ?? null, value };
}

/**
 * rev 对不上时还能不能执行。
 *
 * 三档：
 * 1. rev 一致 → 直接执行；
 * 2. 纯读（`returns: 'result'`）→ 放行：它不改状态，读的本来就是此刻的页面；
 * 3. 幂等写（`form.set*` 这类）→ 模型报上来的那个 rev 与此刻**结构和写目标都没变**才放行。
 *
 * 第 3 档必须比「模型手里那个 rev」，不能比桥当前那份：上一条命令打开弹窗之后，
 * 当前结构已经是对的，可模型手里还是旧列表快照 —— 拿当前结构做判据就会把这种写入放进来。
 */
function assertRevFresh(
  workbench: UIWorkbenchHost,
  view: string,
  rev: number | undefined,
  cmd: string,
  declared: UIActionReturn | undefined,
  mode: UIRequestPayload['mode'],
): void {
  if (rev === undefined) return;
  const current = currentRev(view);
  if (rev === current) return;
  if (declared === 'result') return;
  if (IDEMPOTENT_WRITE.test(cmd) && revStillMatches(workbench, view, rev, mode)) return;
  /*
   * 其余命令（submit / delete / 新增这类）每执行一次都算一次：旧 rev 下不给「换个数重试」，
   * 因为模型手里那份状态可能已经不对了（例如选中行被换过），必须重新 observe。
   */
  throw new Error(
    `页面状态已变化（快照 rev=${rev}，当前 rev=${current}），请重新 ui_observe`,
  );
}

/** 模型报上来的那个 rev 与此刻是不是同一套视野（结构 + 写目标） */
function revStillMatches(workbench: UIWorkbenchHost, view: string, rev: number, mode: UIRequestPayload['mode']): boolean {
  const seen = revContextOf(view, rev);
  if (!seen) return false;
  const snapshot = composeSnapshot(workbench, view, mode);
  const now = revContextOfSnapshot(snapshot, structureKey(snapshot));
  return seen.structure === now.structure && seen.target === now.target;
}

/** 打开页面（或在只给 query 时搜菜单），返回落点 view 与给模型看的结果 */
async function runNavigate(
  workbench: UIWorkbenchHost,
  payload: UIRequestPayload,
): Promise<{ view: string; result: unknown }> {
  const view = payload.view?.trim() ?? '';
  const query = payload.query?.trim() ?? '';

  if (!view) {
    if (!query) {
      throw new Error('需要提供 view（要打开的页面）或 query（按名称搜索可用页面）');
    }
    const matches = searchNavigation(workbench, query);
    if (matches.length === 0) {
      throw new Error(
        `没有匹配「${query}」的页面（名称不存在、当前账号无权访问，或该页面还没接入界面桥 —— ` +
          '没接入的页面 agent 既看不到内容也执行不了命令，所以不在检索范围里）',
      );
    }
    return {
      view: currentViewOf(workbench),
      result: { matches, hint: '选定后用它对应的 view 打开' },
    };
  }

  const target = workbench.navigation().find((item) => item.view === view);
  if (!target) {
    /*
     * 两种失败原因分开说，排查方向完全不同：
     * 菜单里没有 = 账号没权限 / View 写错；菜单里有 = 这页没接入界面桥。
     * 混成一句话，人会跑去查权限，而真正要做的是给那个目录补 bridged.ts。
     */
    if (workbench.canOpen && !workbench.canOpen(view)) {
      throw new Error(
        `页面不可用：${view}（不在当前账号可见的菜单里）。可以先用 ui_navigate 的 query 搜索页面名`,
      );
    }
    throw new Error(
      `页面 ${view} 还没接入界面桥：agent 既看不到它的内容、也执行不了它的命令，` +
        '所以不会出现在可导航清单里。可以在 ui_navigate 的 query 里搜别的页面名',
    );
  }

  // 长期运行的 agent 会不断开新页签（keep-alive 让页面实例常驻内存）：
  // 导航前先回收旧业务页签；只走 ui_navigate，用户手动开页面不会触发
  workbench.recycleTabs?.(view);
  workbench.openView(view);
  if (!(await waitForReady(view, NAVIGATE_TIMEOUT_MS))) {
    /*
     * 超时有两种，性质完全不同，别混成一句话：
     * - **宿主在**：页面挂载了、桥也注册了，只是它自己的 `ready()` 还没 true（典型是首屏接口慢）。
     *   页面确实打开了，不该判失败 —— 判失败会让模型以为要重试打开，实际只会多切一次页签。
     * - **宿主不在**：页面压根没渲染成接了桥的那个组件（lazy 加载失败、渲染抛错，
     *   或该 View 没有对应目录、落到了通用列表页 ViewPage）。这才是真故障。
     */
    if (getPageHost(view) || getDialogHost(view)) {
      return {
        view,
        result: `已打开：${target.title}（页面数据仍在加载，稍后 ui_observe 可取到最新状态）`,
      };
    }
    throw new Error(
      `页面 ${view} 打开了，但界面桥没有注册：` +
        '可能是页面组件没渲染成功（lazy 加载失败或渲染抛错，看浏览器控制台），' +
        '也可能是这个 View 没有对应页面目录、实际落到了通用列表页 ViewPage',
    );
  }
  return { view, result: `已打开：${target.title}` };
}

/** 按名称模糊搜菜单：菜单大起来之后，这是模型唯一需要的检索入口 */
function searchNavigation(workbench: UIWorkbenchHost, query: string): UINavItem[] {
  const keyword = query.toLowerCase();
  return workbench
    .navigation()
    .filter(
      (item) =>
        item.title.toLowerCase().includes(keyword) ||
        item.view.toLowerCase().includes(keyword) ||
        (item.description ?? '').toLowerCase().includes(keyword) ||
        (item.trail ?? []).some((name) => name.toLowerCase().includes(keyword)),
    )
    .slice(0, NAVIGATION_MATCH_LIMIT);
}

/**
 * 等目标页面就绪，超时返回 false。
 *
 * 等的其实是两件事：**页面组件挂载并注册了宿主**（懒加载加载完），
 * 以及页面自己声明的 `ready()`（没声明就是挂载即就绪）。
 *
 * 别把「首屏接口回来没有」写进 ready()：列表页的快照里只有列目录 / 行数，
 * 数据行要用 `<name>.page` 现取，拿接口当就绪条件只会让导航跟着接口一起慢，
 * 慢过超时时间就报成「打开页面超时」，看起来像页面挂了。
 */
async function waitForReady(view: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (readyNow(view)) return true;
    if (Date.now() >= deadline) return false;
    await delay(READY_POLL_MS);
  }
}

/** 此刻该等谁就绪：弹窗打开时是弹窗（编辑要先把数据拉回来），否则是页面 */
function readyNow(view: string): boolean {
  const host: UIBridgeHost | UIDialogHost | null = getDialogHost(view) ?? getPageHost(view);
  if (!host) return false;
  return host.ready?.() ?? true;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 让这次操作引起的渲染先落定，再取快照。
 *
 * 尽力而为，不保证 100%：命令可能是异步的（例如改完筛选条件要等接口返回），
 * 只有页面自己知道何时算落定。所以模型要权威状态时，重新 ui_observe 一次总是安全的。
 */
function settleBeforeSnapshot(): Promise<void> {
  if (typeof requestAnimationFrame !== 'function') return Promise.resolve();
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
