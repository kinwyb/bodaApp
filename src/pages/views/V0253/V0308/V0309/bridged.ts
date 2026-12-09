import type {CommandItem} from '@/components/CommandBar';
import {runCommandItem} from '@/components/commandItem';
import type {AppColumnDef} from '@/components/grid-table';
import type {TableReadApi, UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {UIAction, UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {PlanLoadQuery} from '@/services/planLoad';

export type WeavingCapacityBridgeContext = {
    view: string;
    query: PlanLoadQuery;
    orgOptions: Array<{value: string; label: string}>;
    workPlaceOptions: Array<{value: string; label: string}>;
    columns: AppColumnDef[];
    commands: CommandItem[];
    readTable: () => TableReadApi | null;
    applyQuery: (next: Partial<PlanLoadQuery>) => Promise<void>;
};

const GUIDE: UIGuide = {
    summary: '织造产能：按周查看各机型的正式 / 预排 / 全部工时、比率和差异，异常工时单独汇总',
    steps: [
        '数据行不在快照里：用 capacity.page 传 offset / limit 取，offset 0 = 用户屏幕第 1 条周记录',
        '换组织 / 产地 / 订单号用 query.set；组织或产地变化会重新加载机型分组和标准产能',
        '双击正式 / 预排 / 全部列可打开该周的订单明细；页面上按整行选择查看',
        '「订单设置」打开订单设置弹窗，「订单详情」按当前订单号打开订单详情',
    ],
    terms: {
        正式: '字段后缀 Z，ProjectType=1 的负荷',
        预排: '字段后缀 Y，ProjectType=2/3 的负荷',
        全部: '字段后缀 A，正式 + 预排',
        比率: '字段后缀 R，已用负荷 / 标准产能，超过 100% 标红、低于 80% 标绿',
        差异: '字段后缀 L，已用负荷 - 标准产能',
        异常: 'ErrY / ErrZ，机型不在产能表或单件工时为 0 时的负荷汇总',
        外发: 'IsOut=1 的订单不计入负荷，对应正式 / 预排单元格标黄',
    },
    cautions: [
        '正常机型的负荷列是从第一周累计到当前周的累计工时，不是当周增量',
        '过去周的比率 / 差异列不显示；未来周的标准产能可能为负，代表尚未排到的产能',
        '异常列只显示有异常数据的那一类（ErrY 或 ErrZ），不是两列同时有值',
        '在弹窗打开期间，页面动作会被弹窗自己的动作顶掉',
    ],
};

function currentQuery(ctx: WeavingCapacityBridgeContext): UIField[] {
    return [
        {
            id: 'orgId',
            label: '组织',
            type: 'select',
            value: ctx.query.orgId,
            options: ctx.orgOptions.map((option) => option.value),
            hint: `组织 ID；候选：${ctx.orgOptions.map((option) => `${option.value}=${option.label}`).join('、')}`,
        },
        {
            id: 'workPlace',
            label: '产地',
            type: 'select',
            value: ctx.query.workPlace,
            options: ctx.workPlaceOptions.map((option) => option.value),
            hint: '只有义乌组织会按「棒杰 / 姗娥」拆分产地；其它组织固定为全部',
        },
        {
            id: 'orderCode',
            label: '订单号',
            type: 'text',
            value: ctx.query.orderCode,
            hint: '按订单号过滤负荷；留空表示全部订单',
        },
    ];
}

function queryPatch(
    params: Record<string, unknown>,
    ctx: WeavingCapacityBridgeContext,
): Partial<PlanLoadQuery> {
    const patch: Partial<PlanLoadQuery> = {};
    if (params.orgId !== undefined) {
        const value = String(params.orgId).trim();
        if (!ctx.orgOptions.some((option) => option.value === value)) {
            throw new Error(`组织必须是候选之一：${ctx.orgOptions.map((option) => `${option.value}=${option.label}`).join('、')}`);
        }
        patch.orgId = value;
    }
    if (params.workPlace !== undefined) {
        const value = String(params.workPlace).trim();
        const allowed = ctx.workPlaceOptions.some((option) => option.value === value);
        if (!allowed) {
            throw new Error(`产地必须是候选之一：${ctx.workPlaceOptions.map((option) => option.label).join('、')}`);
        }
        patch.workPlace = value;
    }
    if (params.orderCode !== undefined) {
        patch.orderCode = String(params.orderCode).trim();
    }
    if (patch.orgId !== undefined && patch.orgId !== ctx.query.orgId && patch.workPlace === undefined) {
        patch.workPlace = '';
    }
    return patch;
}

export function createWeavingCapacityBridge(read: () => WeavingCapacityBridgeContext): UIBridgeHost {
    const table = createTableBridge({
        name: 'capacity',
        columns: read().columns,
        rowKey: '_rowKey',
        readTable: () => read().readTable(),
        keyFields: [
            'WeekName',
            'WeekStartDate',
            'WeekEndDate',
            'ErrY',
            'ErrZ',
        ],
        columnHints: {
            WeekName: '周，例如 2026第01周',
            WeekStartDate: '周一',
            WeekEndDate: '周日',
            ErrY: '预排异常负荷（累计工时）',
            ErrZ: '正式异常负荷（累计工时）',
        },
    });

    const snapshot = (): UISnapshotData => {
        const ctx = read();
        const actions: UIAction[] = [
            ...ctx.commands.map((item) => ({
                id: item.key,
                label: item.label,
                group: 'toolbar' as const,
                danger: item.danger,
                disabled: item.disabled,
            })),
            ...table.actions(),
            {
                id: 'query.set',
                label: '设置组织 / 产地 / 订单号',
                group: 'filter',
                params: [
                    {name: 'orgId', type: 'text', hint: '组织 ID；不传表示不变'},
                    {name: 'workPlace', type: 'text', hint: '棒杰 / 姗娥；义乌以外固定为空'},
                    {name: 'orderCode', type: 'text', hint: '订单号；空串表示全部'},
                ],
            },
        ];
        return {
            view: ctx.view,
            title: '织造产能',
            mode: 'list',
            guide: GUIDE,
            actions,
            query: currentQuery(ctx),
            tables: [table.data()],
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...table.handlers,
        'query.set': async (params) => {
            const ctx = read();
            const patch = queryPatch(params, ctx);
            if (Object.keys(patch).length === 0) {
                throw new Error('没有可设置的参数：只认 orgId / workPlace / orderCode');
            }
            await ctx.applyQuery(patch);
            return '查询条件已更新，负荷数据已重新加载';
        },
    };

    read().commands.forEach((item) => {
        handlers[item.key] = (params, execCtx) => {
            const latest = read().commands.find((command) => command.key === item.key) ?? item;
            return runCommandItem(latest, {...execCtx, params});
        };
    });

    return {snapshot, handlers};
}
