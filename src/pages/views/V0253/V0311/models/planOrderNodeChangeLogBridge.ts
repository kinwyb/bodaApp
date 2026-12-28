import type {AppColumnDef, FilterTableApi} from '@/components/grid-table';
import type {UIGuide} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIDialogHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {PlanOrderNodeRow} from '@/services/planOrderNode';

/**
 * 计划订单节点修改日志弹窗的界面桥（打开期间顶掉页面的 actions / tables）。
 *
 * 弹窗只读：第一行是当前节点（`_rowKey = main`），后面是 `PlanOrderNodeLog` 的历史行
 * （按 LogTime DESC，`_rowKey = log-n`）—— 与旧客户端把两段合进同一张表一致。
 */
export type PlanOrderNodeChangeLogBridgeContext = {
    title: string;
    recordId: string;
    columns: AppColumnDef[];
    rows: PlanOrderNodeRow[];
    loading: boolean;
    readTable: () => FilterTableApi | null;
    close: () => void;
};

const GUIDE: UIGuide = {
    summary: '计划订单节点修改日志：查看当前节点与历史修改记录',
    steps: ['用 detail.page 读取行；rowId 是 _rowKey（main = 当前节点，log-n = 历史行）'],
    cautions: [
        '第一行（rowId=main）是当前节点本身，后面的行才是修改历史，按 LogTime 倒序',
        '只读弹窗：只能读数据与关闭',
    ],
};

export function createPlanOrderNodeChangeLogBridge(
    read: () => PlanOrderNodeChangeLogBridgeContext,
): UIDialogHost {
    const table = createTableBridge({
        name: 'detail',
        columns: read().columns,
        rowKey: '_rowKey',
        readTable: () => (read().loading ? null : read().readTable()),
        unreadableReason: () => (read().loading ? '修改日志正在加载，稍等片刻再取数' : '修改日志表格还没有挂载'),
        keyFields: [
            'UpdateUser',
            'UpdateTime',
            'OrderCode',
            'OrderStatusName',
            'StyleCode',
            'ProductName',
            'Qty',
            'EndDate',
            'SewGroup',
            'ErrMsg',
        ],
        columnHints: {
            _rowKey: 'main = 当前节点；log-n = 历史修改记录',
            UpdateUser: '修改人',
            UpdateTime: '修改（更新）时间',
            OrderStatusName: '订单状态：OrderStatus=2 为「下单」，其余「预排」',
            colZZZTime: '织造总工时(h) = KnitWt × Qty / 3600',
            colRSZWeight: '染色总重量(KG) = DyeWg × Qty / 1000',
            colFZZTime: '缝制总工时(h) = SewWt × Qty / 3600',
            colFLDCDate: '辅料到仓期 = SewStartDate - 3 天',
            colBZRKDate: '包装入库期 = EndDate - 1 天',
            OrderDays: '订单周期 = EndDate - StartDate + 1（天，日志窗体口径）',
            NodeDays: '节点周期 = min(KnitDays,7) + min(DyeDays,10) + SewDays',
        },
    });

    const handlers: Record<string, UIBridgeHandler> = {
        ...table.handlers,
        'form.cancel': () => {
            read().close();
            return '已关闭修改日志';
        },
    };

    return {
        snapshot: () => {
            const ctx = read();
            return {
                id: 'planOrderNodeChangeLog',
                title: ctx.title,
                mode: 'view',
                recordId: ctx.recordId,
                fields: [
                    {id: 'RowCount', label: '行数', type: 'number', value: ctx.rows.length, readOnly: true},
                ],
                errors: [],
            };
        },
        actions: () => [
            ...table.actions(),
            {id: 'form.cancel', label: '关闭', group: 'form', effect: 'action'},
        ],
        handlers,
        guide: GUIDE,
        ready: () => !read().loading,
    };
}
