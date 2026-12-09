import type {UIAction, UIColumn, UIGuide} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIDialogHost} from '@/pages/agent/ui-bridge';

export type PlanLoadReadOnlyBridgeContext = {
    id: string;
    title: string;
    columns: UIColumn[];
    rows: Array<Record<string, unknown>>;
    loading: boolean;
    close: () => void;
    extraActions?: UIAction[];
    extraHandlers?: Record<string, UIBridgeHandler>;
    guide: UIGuide;
};

export function createPlanLoadReadOnlyBridge(
    read: () => PlanLoadReadOnlyBridgeContext,
): UIDialogHost {
    return {
        snapshot: () => {
            const ctx = read();
            return {
                id: ctx.id,
                title: ctx.title,
                mode: 'view',
                recordId: ctx.id,
                fields: [
                    {
                        id: 'RowCount',
                        label: '行数',
                        type: 'number',
                        value: ctx.rows.length,
                        readOnly: true,
                    },
                    {
                        id: 'Columns',
                        label: '列目录',
                        type: 'text',
                        value: ctx.columns.map((column) => `${column.title}(${column.field})`).join('、'),
                        readOnly: true,
                        hint: '用 rows.get 取当前弹窗的全部明细行',
                    },
                ],
                errors: [],
            };
        },
        actions: () => [
            {
                id: 'rows.get',
                label: '读取弹窗明细',
                group: 'form',
                returns: 'result',
                effect: 'read',
                disabled: read().loading,
                disabledReason: read().loading ? '明细加载中' : undefined,
            },
            ...(read().extraActions ?? []),
            {id: 'form.cancel', label: '关闭', group: 'form', effect: 'action'},
        ],
        handlers: {
            'rows.get': () => {
                const ctx = read();
                return {
                    columns: ctx.columns,
                    rowKey: '_rowKey',
                    total: ctx.rows.length,
                    rows: ctx.rows,
                };
            },
            ...(read().extraHandlers ?? {}),
            'form.cancel': () => {
                read().close();
                return '已关闭弹窗';
            },
        },
        guide: read().guide,
        ready: () => !read().loading,
    };
}
