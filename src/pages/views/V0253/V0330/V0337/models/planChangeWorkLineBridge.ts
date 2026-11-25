import type {GridTableApi} from '@/components/grid-table';
import type {UIDialogHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {PLAN_LIST_COLUMNS} from '../columns';
import type {AutoPlanRow, AutoPlanWorkLine} from '../types';

export type PlanChangeWorkLineBridgeContext = {
    plan: AutoPlanRow | null;
    sourceLine: AutoPlanWorkLine | null;
    targetLineID: string;
    targetLines: AutoPlanWorkLine[];
    targetRows: AutoPlanRow[];
    selectedRowID: string;
    readTable: () => GridTableApi | null;
    setTargetLineID: (value: string) => void;
    submit: () => Promise<void>;
    close: () => void;
};

export function createPlanChangeWorkLineBridge(
    read: () => PlanChangeWorkLineBridgeContext,
): UIDialogHost {
    const table = createTableBridge({
        name: 'plans',
        columns: PLAN_LIST_COLUMNS,
        rowKey: 'ID',
        readTable: () => read().readTable(),
        keyFields: ['RowNo', 'ProjectCode', 'ProductCode', 'StyleCode', 'Qty', 'StartDate', 'EndDate'],
        unreadableReason: () => {
            const ctx = read();
            if (!ctx.targetLineID) return '还没有选择目标产线：先用 form.setMany 传 TargetWorkLineID';
            return '目标产线的计划列表正在加载，稍后重试';
        },
    });

    const canSubmit = () => {
        const ctx = read();
        if (!ctx.plan || !ctx.targetLineID) return false;
        return ctx.targetRows.length === 0 || !!ctx.selectedRowID;
    };

    return {
        snapshot: () => {
            const ctx = read();
            return {
                id: 'planChangeWorkLine',
                title: '修改计划产线',
                mode: 'edit',
                recordId: ctx.plan?.ID ? String(ctx.plan.ID) : null,
                fields: [
                    {
                        id: 'SourceWorkLine',
                        label: '原产线',
                        type: 'readonly',
                        value: ctx.sourceLine?.Name ?? '',
                    },
                    {
                        id: 'TargetWorkLineID',
                        label: '目标产线',
                        type: 'select',
                        value: ctx.targetLineID,
                        options: ctx.targetLines.map((line) => String(line.ID ?? '')),
                        required: true,
                        hint: '只能选择其他产线；目标产线的计划会显示在下方',
                    },
                    {
                        id: 'Plan',
                        label: '待调整计划',
                        type: 'readonly',
                        value: ctx.plan?.Description ?? '',
                    },
                ],
                errors: [],
                dirty: true,
            };
        },
        actions: () => [
            ...table.actions(),
            {
                id: 'form.setMany',
                label: '设置目标产线',
                group: 'form',
                params: [
                    {name: 'TargetWorkLineID', type: 'select', required: true, hint: '目标产线 ID，见 fields 的候选值'},
                    {name: 'SelectedRowID', type: 'text', hint: '可选：计划插入到目标产线这一行之前'},
                ],
            },
            {id: 'form.submit', label: '确认更换', group: 'form', disabled: !canSubmit()},
            {id: 'form.cancel', label: '取消', group: 'form'},
        ],
        handlers: {
            ...table.handlers,
            'form.setMany': (params) => {
                const ctx = read();
                const source = typeof params.fields === 'string'
                    ? JSON.parse(params.fields) as Record<string, unknown>
                    : params.fields && typeof params.fields === 'object' && !Array.isArray(params.fields)
                        ? params.fields as Record<string, unknown>
                        : params;
                const targetLineID = typeof source.TargetWorkLineID === 'string'
                    ? source.TargetWorkLineID.trim()
                    : '';
                if (!targetLineID) throw new Error('请传 TargetWorkLineID');
                if (!ctx.targetLines.some((line) => String(line.ID ?? '') === targetLineID)) {
                    throw new Error('TargetWorkLineID 不在候选产线里，且不能是原产线');
                }
                ctx.setTargetLineID(targetLineID);
                if (typeof source.SelectedRowID === 'string' && source.SelectedRowID.trim()) {
                    read().readTable()?.selectRowsByKeys([source.SelectedRowID.trim()]);
                }
                return `目标产线已设为 ${targetLineID}；目标产线有计划时要选中插入位置，再用 form.submit 确认`;
            },
            'form.submit': async () => {
                if (!canSubmit()) {
                    throw new Error('请先选择目标产线；目标产线已有计划时还要选中插入位置');
                }
                await read().submit();
                return '计划产线已更换，计划时间已按新旧产线重新计算';
            },
            'form.cancel': () => {
                read().close();
                return '已关闭修改计划产线';
            },
        },
        guide: {
            summary: '修改计划产线：把一条计划移到另一条产线，并重新计算原产线与目标产线的计划时间',
            steps: [
                '用 form.setMany 传 TargetWorkLineID 选择目标产线（候选见 fields）',
                '目标产线已有计划时，用 plans.page 取行并 plans.select 选中插入位置；目标产线为空则直接提交',
                'form.submit 会把计划插入目标产线，并按两条产线的开工时刻重算全部计划时间',
            ],
            cautions: ['目标产线不能是原产线；确认后两条产线的日期都会变化'],
        },
    };
}
