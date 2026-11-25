import type {GridTableApi} from '@/components/grid-table';
import type {UIDialogHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {PLAN_LIST_COLUMNS} from '../columns';
import type {AutoPlanRow} from '../types';

export type PlanListBridgeContext = {
    view: string;
    rows: AutoPlanRow[];
    title: string;
    selectedRowID: string;
    readTable: () => GridTableApi | null;
    moveRow: (rowID: string, direction: -1 | 1) => void;
    submit: () => Promise<void>;
    close: () => void;
};

export function createPlanListBridge(read: () => PlanListBridgeContext): UIDialogHost {
    const table = createTableBridge({
        columns: PLAN_LIST_COLUMNS,
        rowKey: 'ID',
        readTable: () => read().readTable(),
        keyFields: ['RowNo', 'ProjectCode', 'ProductCode', 'StyleCode', 'Qty', 'StartDate', 'EndDate'],
        columnHints: {
            RowNo: '排序号，可以上移 / 下移调整',
            Qty: '计划数量',
            StartDate: '重排后按产线开工时刻连续计算的开始时间',
            EndDate: '重排后按计划工时连续计算的结束时间',
        },
    });

    return {
        snapshot: () => ({
            id: 'planList',
            title: read().title,
            mode: 'edit',
            recordId: null,
            fields: [
                {
                    id: 'SelectedRowID',
                    label: '当前选中计划',
                    type: 'readonly',
                    value: read().selectedRowID,
                },
            ],
            errors: [],
            dirty: true,
        }),
        actions: () => [
            ...table.actions(),
            {
                id: 'row.up',
                label: '上移选中计划',
                group: 'row',
                params: [{name: 'rowId', type: 'text', hint: '计划 ID；不传则用当前选中行'}],
            },
            {
                id: 'row.down',
                label: '下移选中计划',
                group: 'row',
                params: [{name: 'rowId', type: 'text', hint: '计划 ID；不传则用当前选中行'}],
            },
            {id: 'form.submit', label: '应用顺序', group: 'form'},
            {id: 'form.cancel', label: '取消', group: 'form'},
        ],
        handlers: {
            ...table.handlers,
            'row.up': (params) => {
                const ctx = read();
                const rowId = typeof params.rowId === 'string' && params.rowId.trim()
                    ? params.rowId.trim()
                    : ctx.selectedRowID;
                if (!rowId) throw new Error('请先选中一条计划，或传 rowId');
                ctx.moveRow(rowId, -1);
                return `已上移计划 ${rowId}`;
            },
            'row.down': (params) => {
                const ctx = read();
                const rowId = typeof params.rowId === 'string' && params.rowId.trim()
                    ? params.rowId.trim()
                    : ctx.selectedRowID;
                if (!rowId) throw new Error('请先选中一条计划，或传 rowId');
                ctx.moveRow(rowId, 1);
                return `已下移计划 ${rowId}`;
            },
            'form.submit': async () => {
                await read().submit();
                return '计划顺序已应用';
            },
            'form.cancel': () => {
                read().close();
                return '已关闭计划列表';
            },
        },
        ready: () => !!read().readTable() || read().rows.length === 0,
        guide: {
            summary: '计划列表：查看某条产线上的全部计划，并调整计划先后顺序',
            steps: [
                '用 plan.page 按显示行号读取计划，rowId 就是计划的 ID',
                '选中一行后可以用 row.up / row.down 上移或下移；顺序决定重新计算后的开始与结束时间',
                '调整完点 form.submit 应用；取消用 form.cancel',
            ],
            cautions: ['这里只调整当前产线内的计划顺序，不会修改数量或产线'],
        },
    };
}

export function planRowId(row: AutoPlanRow): string {
    return toStringOrEmpty(row.ID);
}
