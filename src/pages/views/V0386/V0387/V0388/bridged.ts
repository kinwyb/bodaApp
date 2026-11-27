import type {DyOrderQuery} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import type {AppColumnDef, FilterTableApi} from '@/components/grid-table';
import type {UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

export type DayangBridgeContext = {
    view: string;
    /** 当前视图：列表 / 单据详情（同一个路由内的两个视图） */
    mode: 'list' | 'detail';
    /** 详情正在看哪一单 */
    detailOrderId: string;
    query: DyOrderQuery;
    commands: CommandItem[];
    activeRow: DyOrderList | null;
    columns: AppColumnDef[];
    readTable: () => FilterTableApi | null;
    applyQuery: (next: DyOrderQuery) => Promise<void>;
};

const GUIDE: UIGuide = {
    summary: '打样单：按日期区间、打样单号、业务员、打样师、TD、样品类别、订单号查询打样单，'
        + '并对单据执行发布、审核、签字、派工、品质确认等流转',
    steps: [
        '查询用 query.set；日期格式 YYYY-MM-DD，默认区间是「七天前 ~ 明天」',
        '要操作某一单，先用 data.select 定位到那一行，再执行工具栏命令',
        '命令作用于**最后点选的那一行**，不是勾选集合；只有「指派TD」按勾选批量处理',
        '双击行进入单据详情（详情是同一页面的另一个视图，不是新菜单）',
    ],
    cautions: [
        '已审核的单据不能编辑，已派工的单据不能改难度系数',
        '发布、审核、签字、派工都有先后顺序，状态不对会被拦下来并给出原因',
        '打印按本项目约定默认不做，但本页按业务要求已复刻（打印范围是单据正文，不含流程图与记录表）',
    ],
};

function queryFields(query: DyOrderQuery): UIField[] {
    return [
        {id: 'StartDate', label: '开始日期', type: 'date', value: toStringOrEmpty(query.StartDate)},
        {id: 'EndDate', label: '结束日期', type: 'date', value: toStringOrEmpty(query.EndDate)},
        {id: 'StyleCode', label: '打样单号', type: 'text', value: toStringOrEmpty(query.StyleCode)},
        {id: 'Ywy', label: '业务员', type: 'text', value: toStringOrEmpty(query.Ywy)},
        {id: 'DyUser', label: '打样师', type: 'text', value: toStringOrEmpty(query.DyUser)},
        {id: 'TD', label: 'TD', type: 'text', value: toStringOrEmpty(query.TD)},
        {id: 'SimpleTypeID', label: '样品类别', type: 'text', value: toStringOrEmpty(query.SimpleTypeID)},
        {id: 'OrderCode', label: '订单号', type: 'text', value: toStringOrEmpty(query.OrderCode)},
        {
            id: 'AuditStatus',
            label: '审核状态',
            type: 'number',
            value: query.AuditStatus ?? 0,
            hint: '0=全部，1=只看未审核',
        },
    ];
}

/**
 * 下拉命令展开成叶子。
 *
 * 桥这一层不认「容器」：审核/签字/辅助功能这类下拉本身没有动作，
 * 直接把它们当 action 扔给模型，模型会试图「执行辅助功能」。
 * 所以只把真正能点的子项交出去。
 */
function flattenCommands(items: CommandItem[]): CommandItem[] {
    return items.flatMap((item) => (item.children?.length ? flattenCommands(item.children) : [item]));
}

/**
 * 打样单页面桥。
 *
 * 这个文件存在本身就是「本页接入了界面桥」的标记（工作台的导航清单靠它判定），
 * 所以哪怕批 1 只有列表，也要先把 guide 与快照形状定下来。
 */
export function createDayangBridge(read: () => DayangBridgeContext): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: read().columns,
        rowKey: 'DyOrderID',
        readTable: () => read().readTable(),
        keyFields: [
            'Status', 'IsAudit', 'IsSign', 'IsDispatch', 'HasPrice',
            'CheckStatus', 'TDCheckStatus', 'CustomCheckStatus',
            'StyleCode', 'ProductName', 'SimpleTypeName', 'DyUser', 'Qty',
        ],
        columnHints: {
            Status: '0=未发布，1=已发布',
            IsAudit: '有值表示已审核；已审核的单据不能编辑',
            IsSign: '有值表示已签字；未审核不能签字',
            IsDispatch: '有值表示已派工；已派工不能改难度系数',
            YPLevel: '1=常规款，2=精品款',
            CheckStatus: '1=不合格，2=合格',
            DyUser: '打样师傅',
            Ywy: '业务员',
            Qty: '打样数量',
        },
    });

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
        'query.set': async (params) => {
            const ctx = read();
            const next: DyOrderQuery = {
                StartDate: toStringOrEmpty(params.StartDate).trim() || ctx.query.StartDate,
                EndDate: toStringOrEmpty(params.EndDate).trim() || ctx.query.EndDate,
                StyleCode: params.StyleCode === undefined
                    ? ctx.query.StyleCode
                    : toStringOrEmpty(params.StyleCode).trim(),
                Ywy: params.Ywy === undefined ? ctx.query.Ywy : toStringOrEmpty(params.Ywy).trim(),
                DyUser: params.DyUser === undefined ? ctx.query.DyUser : toStringOrEmpty(params.DyUser),
                TD: params.TD === undefined ? ctx.query.TD : toStringOrEmpty(params.TD),
                SimpleTypeID: params.SimpleTypeID === undefined
                    ? ctx.query.SimpleTypeID
                    : toStringOrEmpty(params.SimpleTypeID),
                OrderCode: params.OrderCode === undefined
                    ? ctx.query.OrderCode
                    : toStringOrEmpty(params.OrderCode).trim(),
                AuditStatus: params.AuditStatus === undefined
                    ? ctx.query.AuditStatus
                    : Number(params.AuditStatus) || 0,
            };
            await ctx.applyQuery(next);
            return `已按 ${next.StartDate} ~ ${next.EndDate} 重新查询打样单`;
        },
    };

    const leafCommands = flattenCommands(read().commands);

    leafCommands.forEach((item) => {
        if (!item.onClick) return;
        handlers[item.key] = () => {
            const latest = flattenCommands(read().commands).find((command) => command.key === item.key) ?? item;
            latest.onClick?.();
            return latest.waitConfirm ? `「${latest.label}」已触发，等待用户确认` : `已执行：${latest.label}`;
        };
    });

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            const query = queryFields(ctx.query);
            return {
                view: ctx.view,
                // 详情没有自己的菜单/View，所以只能靠标题把「现在看的是哪一张单」讲清楚
                title: ctx.mode === 'detail'
                    ? `生产管理 > 打样单 > 单据详情 ${ctx.detailOrderId}`
                    : '生产管理 > 打样单',
                mode: 'list',
                guide: GUIDE,
                actions: [
                    ...leafCommands.map((item) => ({
                        id: item.key,
                        label: item.label,
                        group: 'toolbar' as const,
                        disabled: item.disabled,
                        waitConfirm: item.waitConfirm,
                        disabledReason: item.disabled ? '需要先选中一条打样单' : undefined,
                    })),
                    ...tableBridge.actions(),
                    {
                        id: 'query.set',
                        label: '设置查询条件',
                        group: 'filter',
                        params: query.map((field) => ({name: field.id, type: field.type, hint: field.label})),
                    },
                ],
                query,
                tables: [tableBridge.data({active: ctx.activeRow})],
            };
        },
        handlers,
    };
}
