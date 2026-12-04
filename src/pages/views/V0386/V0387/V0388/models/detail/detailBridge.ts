import type {CommandItem} from '@/components/CommandBar';
import type {UIColumn, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import type {DyOrderCheckData, DyOrderErrData, DyOrderInfo} from '@/api/schemas/plm/dyOrder.ts';
import {flattenCommands} from "@/components/commands/flatten.ts";

/**
 * 打样单「详情页签」的界面桥。
 *
 * ## 它是一个正常页面，只是打开方式不同
 *
 * 详情不是列表的弹窗、也不是列表页里的一个 `if` 分支，而是**另一个页面实例**
 * （View = `V0386_V0387_V0388_<单号>`，见 `index.tsx` 的 `openDetail`；
 * 页面组件在 `DyOrderDetailPage.tsx`）。桥这边照常描述它：
 * **页面上有哪些按钮就映射哪些动作**（`actions` 直接从 `commands` 展开，与列表桥同一条规则），
 * 页面上有哪些数据就发哪些表。
 *
 * 与列表桥唯一的差别是数据来源：列表的命令读「列表选中行」，详情的命令读「当前这张单」——
 * 但那是页面装配 context 时决定的事，桥这一层只管把页面给的 commands 交出去。
 *
 * ## 为什么文件不叫 `bridged.ts`
 *
 * `bridged.ts` 是「这个菜单接入了界面桥」的**标记文件**（`ui-bridge/bridged.ts` 用
 * `import.meta.glob('**\/bridged.ts')` 扫它），一个页面目录只能有一个，工作台的导航清单也据此判定。
 * 详情是同一菜单下的另一个形态（不是新菜单），桥代码单独放、由页面组件显式引用，
 * 不参与「哪些页面接了桥」的判定 —— 这也是弹窗桥（`models/xxxEditBridge.ts`）的既有约定。
 *
 * ## 快照形状
 *
 * `mode: 'detail'` 只说明「这是单记录视图」（不是集合、不是表单），用来解释
 * `query` 通常为空、`tables` 是这条记录及其明细；**它不规定这个页面能做什么**。
 */

export type DyOrderDetailBridgeContext = {
    /** 本页签的完整 View（带单号后缀），桥用作快照标识与宿主索引 */
    view: string;
    /** 快照标题里显示的单据标识（单据号优先，没有就用主键） */
    title: string;
    detail: DyOrderInfo | null;
    /** 三类品质确认记录按来源分开给（接口不返回 CheckType，不能用它区分） */
    boardRecords: DyOrderCheckData[];
    tdRecords: DyOrderCheckData[];
    customerRecords: DyOrderCheckData[];
    errorRecords: DyOrderErrData[];
    /** 加载失败的原因；没失败时是空串 */
    error: string;
    /** 页面命令条上的命令（已按角色过滤过），桥把它们原样翻成 action */
    commands: CommandItem[];
};

const GUIDE: UIGuide = {
    summary: '一张打样单的详情：单据头 + 颜色尺码 / 工序 / 记录表，并在这一页完成单据的流转操作',
    steps: [
        '单据头是 `order` 表（只有一行），其余是按业务分的明细表，定位一律用 name',
        '客户要求要分清「当前值」与「历史」：`order.CustomerMemo` 是当前生效的要求，'
        + '`customerMemoLogs` 是历次变更（每次一条：改成了什么、谁改的、什么时候）',
        '明细行很少且在快照里直接给了，要看具体值读行数据即可，不用再取 page',
        '本页的按钮就是 `actions`：发布、编辑、复制、删除、派工、审核、签字、辅助功能、'
        + '研发计划交期、指派TD、加急、打印、刷新、返回列表 —— 它们作用于**当前这张单**',
        '改完数据（审核、派工、辅助功能保存…）页面会自动重拉，再 observe 一次就是新状态',
    ],
    cautions: [
        '命令为什么不可用看 disabledReason：这张单还没加载完时全部禁用',
        '「返回列表」只是切回列表页签，不会关闭详情',
        '打印会拉起浏览器打印对话框，触发后不会自动确认',
    ],
};

const ORDER_COLUMNS: UIColumn[] = [
    {field: 'DyBillCode', title: '单据号'},
    {field: 'BillDate', title: '单据日期', type: 'date'},
    {field: 'StyleCode', title: '款号'},
    {field: 'ProductName', title: '款名称'},
    {field: 'SimpleTypeName', title: '样品类别'},
    {field: 'Customer', title: '客户'},
    {field: 'CustomerMemo', title: '客户要求', hint: '当前生效的客户要求；历次变更见 customerMemoLogs 表'},
    {field: 'Qty', title: '数量', type: 'number'},
    {field: 'EndDate', title: '交期'},
    {field: 'DyUser', title: '打样师'},
    {field: 'Ywy', title: '业务员'},
    {field: 'WorkPlace', title: '生产基地'},
    {field: 'DiffcultyName', title: '难度系数'},
    {field: 'OrderCode', title: '订单号'},
    {field: 'IsAudit', title: '已审核', type: 'boolean'},
    {field: 'IsSign', title: '已签字', type: 'boolean'},
    {field: 'IsDispatch', title: '已派工', type: 'boolean'},
    {field: 'CreateTime', title: '创建时间'},
];

const COLOR_SIZE_COLUMNS: UIColumn[] = [
    {field: 'Color', title: '颜色'},
    {field: 'Size', title: '尺码'},
    {field: 'KnitColor', title: '提字色'},
    {field: 'Qty', title: '数量', type: 'number'},
];

const PRODUCE_WORK_COLUMNS: UIColumn[] = [
    {field: 'WorkSerial', title: '序号'},
    {field: 'WorkCode', title: '工序号'},
    {field: 'WorkName', title: '工序名称'},
    {field: 'WorkMmy', title: '工价', type: 'number'},
    {field: 'WorkTime', title: '工时', type: 'number'},
    {field: 'Employee', title: '扫描人'},
    {field: 'ScanTime', title: '扫描时间'},
];

const CHECK_COLUMNS: UIColumn[] = [
    {field: 'CheckTypeName', title: '记录类型', hint: '打样核板 / TD确认 / 客户确认'},
    {field: 'CheckStatus', title: '核版状态', type: 'number', hint: '1=不合格，2=合格'},
    {field: 'CheckMemo', title: '核版描述'},
    {field: 'UpdateTime', title: '更新时间'},
    {field: 'UpdateUser', title: '更新人'},
];

const ERROR_COLUMNS: UIColumn[] = [
    {field: 'Memo', title: '异常描述'},
    {field: 'CreateTime', title: '记录时间'},
    {field: 'CreateUser', title: '记录人'},
];

/** 客户要求的历次变更：内容是主体，人 / 时间说明是谁在什么时候改的 */
const CUSTOMER_MEMO_LOG_COLUMNS: UIColumn[] = [
    {field: 'CustomerMemo', title: '客户要求（本次变更内容）'},
    {field: 'CreateTime', title: '变更时间'},
    {field: 'CreateUser', title: '变更人'},
];

/**
 * 一张只读明细表。
 *
 * 直接带上 `rows` + `window`（协议允许「页面主动给数行」）：详情明细本来就只有几行，
 * 让模型再走一趟 `<name>.page` 是纯浪费往返。
 */
function readOnlyTable(params: {
    name: string;
    rowKey: string;
    columns: UIColumn[];
    rows: Array<Record<string, unknown>>;
}) {
    return {
        name: params.name,
        rowKey: params.rowKey,
        total: params.rows.length,
        loaded: params.rows.length,
        columns: params.columns,
        sorts: [],
        grouped: false,
        rows: params.rows,
        window: {offset: 0, limit: params.rows.length},
    };
}

/** 数据还没到 / 加载失败时的占位表：让模型知道「读不到」，而不是「这张单没有数据」 */
function unreadableTable(reason: string) {
    return {
        name: 'order',
        rowKey: 'DyOrderID',
        readable: false,
        readableReason: reason,
        total: 0,
        loaded: 0,
        columns: ORDER_COLUMNS,
        sorts: [],
        grouped: false,
    };
}

/**
 * 三类品质确认记录合并成一张表。
 *
 * 接口不返回 `CheckType`（见 `useDyOrderDetail` 的说明），所以这里按**来源**补一个可读的
 * 「记录类型」列 —— 模型据此区分核板 / TD / 客户确认，界面上则是三个独立区块。
 */
function checkRows(ctx: DyOrderDetailBridgeContext): Array<Record<string, unknown>> {
    const withType = (rows: DyOrderCheckData[], name: string) =>
        rows.map((item) => ({...item, CheckTypeName: name}));
    return [
        ...withType(ctx.boardRecords, '打样核板'),
        ...withType(ctx.tdRecords, 'TD确认'),
        ...withType(ctx.customerRecords, '客户确认'),
    ] as unknown as Array<Record<string, unknown>>;
}

export function createDyOrderDetailBridge(
    read: () => DyOrderDetailBridgeContext,
): UIBridgeHost {
    const snapshot = (): UISnapshotData => {
        const ctx = read();
        const loaded = ctx.detail !== null;
        const leafCommands = flattenCommands(ctx.commands);

        const actionOf = (item: CommandItem) => ({
            id: item.key,
            label: item.label,
            group: 'toolbar' as const,
            danger: item.danger,
            disabled: item.disabled,
            waitConfirm: item.waitConfirm,
            disabledReason: item.disabled
                ? (loaded ? '当前状态不满足，界面上会给出具体原因' : '这张单的详情还没加载完')
                : undefined,
        });

        if (!ctx.detail) {
            const reason = ctx.error
                ? `详情加载失败：${ctx.error}`
                : '详情还没加载完（或接口没返回），稍等再 observe';
            return {
                view: ctx.view,
                title: `生产管理 > 打样单 > 单据详情 ${ctx.title}`,
                mode: 'detail',
                guide: GUIDE,
                actions: leafCommands.map(actionOf),
                query: [],
                tables: [unreadableTable(reason)],
            };
        }

        return {
            view: ctx.view,
            title: `生产管理 > 打样单 > 单据详情 ${ctx.detail.DyBillCode || ctx.title}`,
            mode: 'detail',
            guide: GUIDE,
            actions: leafCommands.map(actionOf),
            query: [],
            tables: [
                readOnlyTable({
                    name: 'order',
                    rowKey: 'DyOrderID',
                    columns: ORDER_COLUMNS,
                    rows: [ctx.detail as unknown as Record<string, unknown>],
                }),
                readOnlyTable({
                    name: 'colorSize',
                    rowKey: 'DyOrderColorSizeID',
                    columns: COLOR_SIZE_COLUMNS,
                    rows: (ctx.detail.ColorSize ?? []) as unknown as Array<Record<string, unknown>>,
                }),
                readOnlyTable({
                    name: 'produceWork',
                    rowKey: 'DyOrderProduceWorkID',
                    columns: PRODUCE_WORK_COLUMNS,
                    rows: (ctx.detail.ProduceWork ?? []) as unknown as Array<Record<string, unknown>>,
                }),
                readOnlyTable({
                    name: 'customerMemoLogs',
                    // 变更记录没有主键列，用变更时间当行标识（同一秒改两次的情况可以忽略）
                    rowKey: 'CreateTime',
                    columns: CUSTOMER_MEMO_LOG_COLUMNS,
                    rows: (ctx.detail.CustomerMemoLogs ?? []) as unknown as Array<Record<string, unknown>>,
                }),
                readOnlyTable({
                    name: 'checks',
                    // 核版 / 客户 / TD 记录没有主键列，用更新时间当行标识
                    rowKey: 'UpdateTime',
                    columns: CHECK_COLUMNS,
                    rows: checkRows(ctx),
                }),
                readOnlyTable({
                    name: 'errors',
                    rowKey: 'DyOrderErrDataID',
                    columns: ERROR_COLUMNS,
                    rows: ctx.errorRecords as unknown as Array<Record<string, unknown>>,
                }),
            ],
        };
    };

    /*
     * handlers 与 actions 一一对应：命令是页面给的（`CommandItem.onClick`），桥只负责
     * 「找到它、点一下、回报」。所以按 key 注册、执行时重新读最新命令，
     * 不用创建桥那一刻的闭包（否则会拿到过期的 disabled / onClick）。
     */
    const handlers: Record<string, UIBridgeHandler> = {};
    flattenCommands(read().commands).forEach((item) => {
        handlers[item.key] = () => {
            const latest = flattenCommands(read().commands).find((command) => command.key === item.key);
            if (!latest?.onClick) throw new Error(`「${item.label}」当前不可执行`);
            latest.onClick();
            return latest.waitConfirm
                ? `「${latest.label}」已触发，等用户在界面上确认`
                : `已执行：${latest.label}`;
        };
    });

    return {
        snapshot,
        handlers,
        // 快照结构依赖详情数据（数据没到时给的是占位表）
        ready: () => read().detail !== null,
    };
}
