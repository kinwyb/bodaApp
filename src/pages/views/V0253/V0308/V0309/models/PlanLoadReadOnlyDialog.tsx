import React, {useMemo} from 'react';
import {Modal} from 'antd';
import type {AppColumnDef} from '@/components/grid-table';
import {FilterTable} from '@/components/grid-table';
import {toUIColumns, useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import type {UIAction, UIGuide} from '@/pages/agent/protocol';
import type {UIBridgeHandler} from '@/pages/agent/ui-bridge';
import {
    createPlanLoadReadOnlyBridge,
    type PlanLoadReadOnlyBridgeContext,
} from './planLoadReadOnlyBridge';

export type PlanLoadReadOnlyDialogProps = {
    open: boolean;
    view: string;
    dialogId: string;
    title: string;
    columns: AppColumnDef[];
    rows: Array<Record<string, unknown>>;
    loading: boolean;
    onClose: () => void;
    guide: UIGuide;
    width?: number;
    exportName?: string;
    toolbar?: React.ReactNode;
    onCellDblClick?: React.ComponentProps<typeof FilterTable>['onCellDblClick'];
    extraActions?: UIAction[];
    extraHandlers?: Record<string, UIBridgeHandler>;
};

export function PlanLoadReadOnlyDialog({
    open,
    view,
    dialogId,
    title,
    columns,
    rows,
    loading,
    onClose,
    guide,
    width = 1160,
    exportName,
    toolbar,
    onCellDblClick,
    extraActions,
    extraHandlers,
}: PlanLoadReadOnlyDialogProps): React.ReactElement {
    const bridgeContext = useMemo<PlanLoadReadOnlyBridgeContext>(() => ({
        id: dialogId,
        title,
        columns: toUIColumns(columns),
        rows,
        loading,
        close: onClose,
        extraActions,
        extraHandlers,
        guide,
    }), [dialogId, title, columns, rows, loading, onClose, extraActions, extraHandlers, guide]);
    const bridge = useMemo(() => createPlanLoadReadOnlyBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={title}
            width={width}
            footer={null}
            destroyOnHidden
            onCancel={onClose}
        >
            <div style={{height: '60vh', display: 'flex', flexDirection: 'column'}}>
                {toolbar ? <div style={{marginBottom: 10}}>{toolbar}</div> : null}
                <div style={{flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column'}}>
                    <FilterTable
                        columns={columns}
                        records={rows}
                        rowKey="_rowKey"
                        loading={loading}
                        showPagination={false}
                        exportName={exportName}
                        onCellDblClick={onCellDblClick}
                        emptyTip="暂无数据"
                    />
                </div>
            </div>
        </Modal>
    );
}
