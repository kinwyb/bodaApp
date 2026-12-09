import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import type {TableReadApi, UIBridgeHandler, UIDialogHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {UIAction, UIGuide} from '@/pages/agent/protocol';
import type {AppColumnDef} from '@/components/grid-table';

export type PlanLoadDetailBridgeContext = {
    title: string;
    columns: AppColumnDef[];
    rows: Array<Record<string, unknown>>;
    loading: boolean;
    canEdit: boolean;
    fieldName: string;
    year: number;
    weekNum: number;
    commands: CommandItem[];
    readTable: () => TableReadApi | null;
    close: () => void;
    openOrderDetail: (projectCode: string) => void;
};

const GUIDE: UIGuide = {
    summary: '周明细：查看某个机型在指定周的订单负荷，可完成选中的正式订单或删除错误的预排项目号',
    steps: [
        '用 detail.page 读取明细行；rowId 是 _rowKey',
        '选中行后用「完成」完成订单款式；「删除项目」只对预排列可用',
        '双击订单号可打开订单详情',
    ],
    cautions: [
        '完成 / 删除都会弹确认框；分身模式走审批框，未真正执行前不要当成已完成',
        '只有当前组织与查询组织一致时才允许完成 / 删除',
    ],
};

function disabledReasonOf(ctx: PlanLoadDetailBridgeContext, item: CommandItem): string | undefined {
    if (!item.disabled) return undefined;
    if (!ctx.canEdit) return '只有当前组织与查询组织一致时才允许修改';
    if (item.key === 'complete') return '当前列不是正式列（Z），不能完成订单款式';
    if (item.key === 'deleteProject') return '当前列不是预排列（Y），不能删除项目号';
    return '当前状态不满足这条命令的前置条件';
}

export function createPlanLoadDetailBridge(read: () => PlanLoadDetailBridgeContext): UIDialogHost {
    const table = createTableBridge({
        name: 'detail',
        columns: read().columns,
        rowKey: '_rowKey',
        readTable: () => read().readTable(),
        keyFields: [
            'ProjectTypeName',
            'OrderCode',
            'ProductCode',
            'ProductName',
            'Color',
            'Size',
            'WorkDate',
            'Qty',
            'Gs',
            'WorkHour',
            'PlanGroup',
            'OutTag',
            'WorkPlace',
        ],
        columnHints: {
            ProjectTypeName: '正式 / 预排',
            OutTag: '是否外发',
            WorkHour: '数量 × 单件工时 / 3600',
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
            return '已关闭周明细';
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
                id: 'planLoadDetail',
                title: ctx.title,
                mode: 'view',
                recordId: `${ctx.fieldName}-${ctx.year}-${ctx.weekNum}`,
                fields: [
                    {id: 'FieldName', label: '列字段', type: 'text', value: ctx.fieldName, readOnly: true},
                    {id: 'Week', label: '周', type: 'text', value: `${ctx.year}第${String(ctx.weekNum).padStart(2, '0')}周`, readOnly: true},
                    {id: 'RowCount', label: '行数', type: 'number', value: ctx.rows.length, readOnly: true},
                    {id: 'CanEdit', label: '可操作', type: 'switch', value: ctx.canEdit, readOnly: true},
                ],
                errors: [],
            };
        },
        actions,
        handlers,
        approval: (actionId, params) => approvalForCommand(read().commands, actionId, params),
        guide: GUIDE,
        ready: () => !read().loading,
    };
}
