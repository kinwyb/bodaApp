/**
 * V0189_V0279_V0280（计划管理 > 预订单 > 预订单管理）的界面桥声明。
 *
 * **这个文件存在本身就是「本页接入了界面桥」的标记**：工作台的导航清单靠它判定
 * （见 `src/pages/agent/ui-bridge/bridged.ts`）。删掉它，本页对 agent 立刻隐身 ——
 * 页面功能不受影响，但模型既看不到这一页、也不会把它列进可导航清单。
 *
 * 三条约束：
 * - 只放常量与纯函数：不导出组件、不调 hook。页面把「怎么取当前状态」以取值函数传进来，
 *   工厂只做装配 —— 在工厂里调 hook 会变成「在页面的 hook 回调里调 hook」。
 * - 不重复描述命令：动作表直接来自页面的 `commands`（就是 CommandBar 的按钮），
 *   命令 ID 就是 `CommandItem.key`，另维护一份清单必然对不上。
 * - **表格的读能力全部来自 `createTableBridge`**：列目录、行数、排序、按行号取数据都在
 *   那一层。这里只补业务部分（选中行、命令条）。
 *
 * 筛选也全部由表桥负责 —— 本页**没有独立查询表单**（整表一次取回、筛选只在前端隐掉几行），
 * 页面上那排条件就是 `FilterTable` 的筛选面板，与 `filters` 是同一份 state。
 * 所以这里**不设 `query`**：再造一份 `query.set` 只会得到「同一批条件两条路、口径还不一样」，
 * 枚举候选值也不会有（列上 `filterType` 才会自动生成 `data.filter.options`）。
 */

import type {YupaiOrder} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import type {FilterTableApi} from '@/components/grid-table';
import type {UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {COLUMNS} from './columns';
import {MACHINE_SIZE_GUIDE_TERM} from './machineSize';

/**
 * 页面自述：告诉 agent 这一页该怎么操作。
 *
 * 只写快照里推不出来的东西 —— 操作顺序、前置条件、业务术语、陷阱。
 * 两条禁忌：不写命令清单（命令已经在 actions 里，再写一份就是对不上的平行维护）；
 * 不从页面数据生成（这里是可信内容，data 才是不可信内容）。
 */
const PREORDER_GUIDE: UIGuide = {
    summary: '预订单管理：按条件查询预订单，并对选中的单据执行编辑、发布、分批、查看变更日志等操作',
    steps: [
        '数据行不在快照里：用 data.page 传 offset / limit 取，offset 0 = 用户屏幕第 1 行（「第 5 条」就传 offset=4）',
        'data.page 默认只回关键列（结果里的 fields 会写明给了哪些）：要别的列就传 fields，要全部列传 fields="*"',
        '问「12寸960针机器有多少量」这类尺码分布时，把对应列加进 data.page 的 fields' +
            '（寸/针与字段的对应见术语「尺码分布(寸/针机型)」）',
        '要看表格上没显示的字段（主键、分批明细、状态位等）或核对整单：用 data.row 传 rowId 取完整一行',
        '筛列表用 data.filter（列上配了 filterType 的都能筛，页面没有另外的查询条件）：' +
            '枚举值直接给值（多个用逗号）、文本给关键字、日期写「起~止」如 2026-11-01~2026-11-13',
        '预排日期是区间：要给一段就传「起~止」，只给一个日期 = 只筛那一天；只卡一头就只传那一端',
        '不知道产地 / 业务员有哪些值就用 data.filter.options 取候选值，别猜（猜错是 0 行，看起来像「没数据」）',
        '删除 / 发布 / 分批 / 复制 / 设置 要求先选中行：用 data.select 传 rowIds（取 data.page 或 data.active 里的 rowId）',
        '取消订单必须带 params.reason：原因只能来自用户明确说明，用户没给就先问；审批卡会同时展示目标和原因，' +
            '非分身模式下原因会预填到确认框（用户仍要自己点确认）',
        '已下订单复制可带 params.orderCode：用户已给出订单号就传入（非分身模式下会预填到确认框）；' +
            '没给就不要编，留给用户在弹窗里填',
        '新增 / 编辑 会打开表单弹窗，弹出后快照会切成表单那一层（见它自己的 guide）',
    ],
    terms: {
        生产产地: 'WorkPlace，只有「越南工厂 / 义乌工厂」两个值，用 data.filter 筛',
        预排日期: 'YPDate（日期列）；筛选给「起~止」，两端都含当天',
        rowId: '单据的业务主键（字段名见 data.rowKey，一般是 ID；不用行号：排序一变行号就全错）',
        第几条: '用户说的「第 N 条」= data.page 的 offset N-1，与屏幕行号一致（排序后）',
        '尺码分布(寸/针机型)': MACHINE_SIZE_GUIDE_TERM,
    },
    cautions: [
        '命令被禁用时先看 disabledReason，不要反复重试',
        'data.select 只认当前显示里的行：目标被筛掉了就先用 data.filter.clear 放宽条件',
        'data.total 是屏幕行数：含分组时的组行（isGroupRow）与底部统计行（summaryRow），回答「共几条」时只数明细行',
        '行号只在当前排序 / 筛选下成立：改条件或用户重新排序后要重新取，别拿旧行号做删除等操作',
        '不要替用户编造取消原因；原因不明确时先问，再用同一句话原样传给 params.reason',
    ],
};

/**
 * 等页面把选中态落回 state。
 *
 * `selectRows` 只把选中写进表格实例，页面的 `activeRow` 是表格回调驱动的 React state，
 * 要到下一次渲染才更新。命令 handler 在这中间 `await`，而它手里的 ctx 是**启动时**的闭包，
 * 直接读 `ctx.activeRow` 永远是旧值 —— 所以这里走 `readActiveRow()`（页面用 ref 实现）。
 *
 * 轮询而不是「等一帧」：并发渲染可能推迟几帧。
 */
async function waitForActiveRow(
    readActiveRow: () => YupaiOrder | null,
    rowId: string,
    timeoutMs = 800,
): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (toStringOrEmpty(readActiveRow()?.ID) === rowId) return true;
        await new Promise((resolve) => setTimeout(resolve, 16));
    }
    return false;
}

/**
 * 页面交给桥的东西：只有状态与能力，没有桥的结构
 */
export type YupaiOrderBridgeContext = {
    /** 当前 View（可能带子级，菜单里配的就是它） */
    view: string;
    /** 命令条上的命令项：动作表与页面按钮同源 */
    commands: CommandItem[];
    /** 当前激活行（命令 disabled 与快照 selection 段都读它） */
    activeRow: YupaiOrder | null;
    /** 选中行数（只驱动 disabled，行数据向表格要） */
    activeRowCount: number;
    /**
     * 取表格实例（`() => tableRef.current`）。
     *
     * 「用户看到的第几行是什么」只有表格知道 —— 排序、分组、统计行都发生在表格里，
     * 页面 state 里没有这些信息。桥靠它按显示行号取数据、选中行、读行数与排序。
     */
    readTable: () => FilterTableApi | null;
    /**
     * 读「当前激活行」的最新值（页面用 ref 实现，**不是**读 ctx 里的 activeRow）。
     *
     * 命令 handler 在 `await` 中途需要知道「选中到底落地没有」，那时它手上的 ctx 是启动时的闭包，
     * 里面的 `activeRow` 恒为旧值。这个函数每次都读 ref，所以能拿到最新值。
     */
    readActiveRow: () => YupaiOrder | null;
    /** 按当前条件重新加载（命令条「刷新」走的同一个入口） */
    reload: () => Promise<void>;
    /** 预订单数据的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

/**
 * 装配本页的界面桥宿主。
 *
 * 吃的是**取值函数**而不是 ctx 对象本身：桥的 snapshot / handler 都在「被调用的那一刻」
 * 才去读页面状态。宿主对象因此可以长期不变，而读到的永远是最新的选中行与命令表
 * （这与 `registerPageHost` 存 getter 而不是存快照是同一个理由）。
 */
export function createYupaiOrderBridge(read: () => YupaiOrderBridgeContext): UIBridgeHost {
    /*
     * 表格那部分交给通用桥：列目录、行数、排序、取数命令（`data.page`，表名默认 data）全在它那边。
     * 这里只给「列定义 + 怎么拿表格」—— agent 认识这张表的全部依据就是这份列定义。
     */
    const tableBridge = createTableBridge({
        columns: COLUMNS,
        // 与 FilterTable 的 rowKey 一致：表格不显示主键，但 agent 得知道 rowId 来自哪个字段
        rowKey: 'ID',
        // 每次调用现读：ctx 会随渲染重建，桥持有的必须是最新那个 readTable
        readTable: () => read().readTable(),
        /*
         * 默认投影列：这张表 52 列，一次全给是最贵的一帧。
         * 给的是「认单 + 看状态 + 看数量」那几列（含五个阶段位，进度判断靠它们）；
         * 颜色、克重、工时、MCSize 这类要核对时才取 —— 模型传 fields 或 fields="*"。
         */
        keyFields: [
            'OrderCode',
            'YPDate',
            'WorkPlace',
            'Ywy',
            'Qty',
            'Number',
            'StyleCode',
            'ProduceName',
            'HDWorkName',
            'JHDate',
            'QRDate',
            'ZHDate',
            'XDRate',
            'SSStep',
            'QMStep',
            'WaitCustStep',
            'WaitOrderStep',
            'OtherStep',
            'Memo',
        ],
        columnHints: {
            WorkPlace: '可选值：越南工厂 / 义乌工厂',
            YPDate: '预排日期，格式 YYYY-MM-DD；筛选按区间给（2026-11-01~2026-11-13）',
        },
        // 页面工具栏的 disabled 读 activeRow（React state），选中后要等它落地再回执
        waitSelected: (rowId) => waitForActiveRow(() => read().readActiveRow(), rowId),
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().reload(),
    });

    /*
     * 页面这一层只描述列表。
     *
     * 弹窗打开时的覆盖（动作换成 form.*、列表数据收起、guide 换成表单那份）由桥统一做，
     * 弹窗自己注册 —— 所以这里没有任何 form 相关的分支，页面也不需要认识弹窗的字段。
     */
    const snapshot = (): UISnapshotData => {
        const ctx = read();
        return {
            view: ctx.view,
            title: '计划管理 > 预订单 > 预订单管理',
            mode: 'list',
            guide: PREORDER_GUIDE,
            actions: [
                ...ctx.commands.map((item) => ({
                    id: item.key,
                    label: item.label,
                    group: 'toolbar' as const,
                    danger: item.danger,
                    waitConfirm: item.waitConfirm,
                    params: item.params,
                    disabled: item.disabled,
                    // 本页命令的 disabled 几乎都来自「没有选中行」，写清原因省得模型反复试错
                    disabledReason: item.disabled ? '需要先选中一行：用 data.select 传 rowIds' : undefined,
                })),
                /*
                 * 取数 / 取整行 / 选中 / 筛选（data.filter、filter.clear、filter.options）
                 * 全部来自表桥：列上配了 filterType 就有，页面零代码。
                 * 本页没有页面级查询，所以这里**只有**表桥的命令，没有 query.set。
                 */
                ...tableBridge.actions(),
            ],
            /*
             * 单表页面也是数组：表格段只有一个容器（`tables`），模型不用记两套位置。
             *
             * 筛选也在表段里（`filters`，由桥自动读写）：这一页的筛选就是列头面板，
             * 没有「查哪批数据」的页面级条件 —— 别在页面层再造一份，两套口径迟早打架。
             * 选中态用页面这份 —— 表格判定的激活行未必是业务认可的
             * （点到底部统计行时，页面算「没选中」），所以走 `selection` 覆写而不是让桥自己派生。
             */
            tables: [
                tableBridge.data({
                    active: ctx.activeRow,
                    selection: {
                        count: ctx.activeRowCount,
                        activeRowId: ctx.activeRow?.ID ?? null,
                        rowIds: ctx.activeRow ? [ctx.activeRow.ID] : [],
                    },
                }),
            ],
        };
    };

    return {
        snapshot,
        handlers: {...buildHandlers(read), ...tableBridge.handlers},
        approval: (actionId, params) => approvalForCommand(read().commands, actionId, params),
        events: [
            {
                id: 'selection.change',
                label: '预订单选中变化',
                mergeBy: ['table'],
                payload: [{name: 'rowId', type: 'text'}],
                hint: '用户点击、勾选或框选预订单时上报，连续变化只保留最后一次',
            },
            {
                id: 'action.outcome',
                label: '需要确认的命令结果',
                delivery: 'immediate',
                waitConfirmFor: ['cancel', 'publish', 'copyOrdered'],
                mergeBy: ['actionId'],
                payload: [
                    {name: 'actionId', type: 'text', required: true},
                    {name: 'outcome', type: 'text', required: true},
                ],
                hint: '只在 agent 发起 cancel/publish/copyOrdered 后，用户最终确认或取消时立即上报',
            },
        ],
        /*
         * **不报 ready：挂载即可用**。
         *
         * 快照里本来就没有数据行（表段只有列目录 / 行数 / 排序，取行要 data.page，
         * 那是命令执行时现读表格的），列定义也是页面写死的常量。
         * 拿「列表接口回来没有」当就绪条件，等于让 agent 的导航等一个它根本用不到的东西 ——
         * 接口慢一点（>5s）就变成「打开页面超时」，看起来像页面挂了。
         *
         * 唯一会因此变旧的是表段的 `total`（0 → N），下次 observe / 命令回执的补丁会自然带上。
         */
    };
}

/**
 * 命令处理表。
 *
 * 命令条上的每个按钮**直接用它自己的 onClick**，不另写一份实现 —— 抄一份的代价是行为分叉：
 * 按钮改了、agent 那条没改，或者反过来。这里只包一层，顺便回一句人话给模型当回执
 * （否则 result 是 null，模型只能猜按钮到底按下去没有）。
 *
 * 数据读取（data.page）不在这里：它来自 `tableBridge.handlers`，与本页业务无关。
 */
function buildHandlers(read: () => YupaiOrderBridgeContext): Record<string, UIBridgeHandler> {
    const handlers: Record<string, UIBridgeHandler> = {};

    /**
     * 命令条上的按钮 + 表格桥的命令（取数 / 取整行 / 选中 / 筛选）。
     *
     * 查询条件的修改也在表格桥里（`data.filter`）：本页的查询表单与列筛选面板
     * 对模型是同一个概念「这张表被筛成了什么」，各用一套命令只会让它二选一猜错。
     */
    read().commands.forEach((item) => {
        if (!item.onClick) return;
        handlers[item.key] = (params, execCtx) => {
            // 命令项会随选中行重新生成，闭包里存着的那个可能已经过期，执行时按 key 重新取
            const latest = read().commands.find((cmd) => cmd.key === item.key) ?? item;
            return runCommandItem(latest, {...execCtx, params});
        };
    });

    /*
     * 没有 `query.set`：本页的筛选全部是表桥的 `data.filter`（列上配了 filterType 就自动有），
     * 页面侧不再维护一份「筛选条件」并自己 setFilters —— 那样会把用户在面板里筛的其它列
     * 一起冲掉，而且枚举候选值、日期区间都得在页面里再实现一遍。
     */

    return handlers;
}
