import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import type {AppColumnDef} from '@/components/grid-table';
import type {TableReadApi, UIBridgeHandler, UIDialogHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {UIAction, UIGuide} from '@/pages/agent/protocol';

export type PlanLoadOrderSettingBridgeContext = {
    title: string;
    columns: AppColumnDef[];
    rows: Array<Record<string, unknown>>;
    loading: boolean;
    canEdit: boolean;
    activeRow: Record<string, unknown> | null;
    commands: CommandItem[];
    readTable: () => TableReadApi | null;
    readActiveRow: () => Record<string, unknown> | null;
    close: () => void;
    guide?: UIGuide;
};

const GUIDE: UIGuide = {
    summary: '订单设置：查看待完成的订单款式，可完成、整单委外、删除项目、产量抵扣或刷新数据',
    steps: [
        '用 rows.page 读取待设置订单；rowId 是 _rowKey',
        '完成 / 整单委外 / 删除项目先选中行，再调用对应动作',
        '产量抵扣需要有「产量抵扣」按钮权限',
        '刷新数据会重新查询订单设置列表',
    ],
    cautions: [
        '完成 / 整单委外 / 删除项目都会弹确认框；分身模式走审批框',
        '完成只对正式订单可用；删除项目只对预排订单可用',
        '只有当前组织与查询组织一致时才允许修改',
    ],
};

function disabledReasonOf(ctx: PlanLoadOrderSettingBridgeContext, item: CommandItem): string | undefined {
    if (!item.disabled) return undefined;
    if (!ctx.canEdit) return '只有当前组织与查询组织一致时才允许修改';
    if (!ctx.activeRow) return '请先选中一行数据';
    if (item.key === 'complete') return '只有正式订单可以完成';
    if (item.key === 'deleteProject') return '正式订单不能删除项目号';
    if (item.key === 'extraComplete') return '请先选中一行数据';
    return '当前状态不满足这条命令的前置条件';
}

export function createPlanLoadOrderSettingBridge(
    read: () => PlanLoadOrderSettingBridgeContext,
): UIDialogHost {
    const table = createTableBridge({
        name: 'rows',
        columns: read().columns,
        rowKey: '_rowKey',
        readTable: () => read().readTable(),
        keyFields: [
            'ProjectTypeName',
            'OrderCode',
            'ProductCode',
            'ProductName',
            'Qty',
            'Gs',
            'WorkHour',
            'PlanGroup',
            'SrcPlanGroup',
            'OutTag',
            'WorkPlace',
            'OrgName',
        ],
        columnHints: {
            ProjectTypeName: '正式 / 预排 / 下单(无计划单)',
            WorkHour: '数量 × 单件工时 / 3600',
            OutTag: '是否外发',
        },
        waitSelected: async (rowId) => {
            const deadline = Date.now() + 3000;
            while (Date.now() < deadline) {
                const active = read().readActiveRow();
                if (active && String(active._rowKey ?? '') === rowId) return true;
                await new Promise((resolve) => window.setTimeout(resolve, 50));
            }
            return false;
        },
    });

    const actions = (): UIAction[] => [
        ...read().commands.map((item) => ({
            id: item.key,
            label: item.label,
            group: 'toolbar' as const,
            danger: item.danger,
            disabled: item.disabled,
            disabledReason: disabledReasonOf(read(), item),
            waitConfirm: item.waitConfirm,
        })),
        ...table.actions(),
        {id: 'form.cancel', label: '关闭', group: 'form', effect: 'action'},
    ];

    const handlers: Record<string, UIBridgeHandler> = {
        ...table.handlers,
        'form.cancel': () => {
            read().close();
            return '已关闭订单设置';
        },
    };

    read().commands.forEach((item) => {
        handlers[item.key] = (params, execCtx) => {
            const latest = read().commands.find((command) => command.key === item.key) ?? item;
            return runCommandItem(latest, {...execCtx, params});
        };
    });

    return {
        snapshot: () => {
            const ctx = read();
            return {
                id: 'planLoadOrderSetting',
                title: ctx.title,
                mode: 'view',
                recordId: 'planLoadOrderSetting',
                fields: [
                    {id: 'RowCount', label: '行数', type: 'number', value: ctx.rows.length, readOnly: true},
                    {id: 'CanEdit', label: '可修改', type: 'switch', value: ctx.canEdit, readOnly: true},
                    {
                        id: 'ActiveRow',
                        label: '当前选中行',
                        type: 'text',
                        value: ctx.activeRow ? JSON.stringify(ctx.activeRow) : '',
                        readOnly: true,
                    },
                ],
                errors: [],
            };
        },
        actions,
        handlers,
        approval: (actionId, params) => approvalForCommand(read().commands, actionId, params),
        guide: read().guide ?? GUIDE,
        ready: () => !read().loading,
    };
}
