import React, {useEffect, useMemo, useRef, useState} from 'react';
import {App, Modal} from 'antd';
import {ErrorMessage} from '@/api/request';
import {FilterTable, type FilterTableApi} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {loadPlanOrderNodeChangeLogRows, type PlanOrderNodeRow} from '@/services/planOrderNode';
import {
    createPlanOrderNodeChangeLogBridge,
    type PlanOrderNodeChangeLogBridgeContext,
} from './planOrderNodeChangeLogBridge';
import {CHANGE_LOG_COLUMNS} from './planOrderNodeChangeLogColumns';

export type PlanOrderNodeChangeLogModalProps = {
    open: boolean;
    view: string;
    planOrderNodeID: string;
    onClose: () => void;
};

/**
 * 计划订单节点修改日志（旧客户端 `Views/Dialog/V0311/PlanOrderNodeChangeLogForm`）。
 *
 * 只读弹窗：第一行是当前节点，后面是按 LogTime 倒序的历史修改记录；
 * 宽度旧客户端取的页面宽度 80%。界面桥在 `planOrderNodeChangeLogBridge.ts`。
 */
export function PlanOrderNodeChangeLogModal({
    open,
    view,
    planOrderNodeID,
    onClose,
}: PlanOrderNodeChangeLogModalProps): React.ReactElement {
    const {message} = App.useApp();
    const {t} = usePageI18n(view);
    const tableRef = useRef<FilterTableApi | null>(null);
    const [rows, setRows] = useState<PlanOrderNodeRow[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!open) return;
        if (!planOrderNodeID) {
            setRows([]);
            setLoading(false);
            void message.warning(t('当前行缺少节点 ID，无法查看修改日志'));
            return;
        }
        let cancelled = false;
        setLoading(true);
        setRows([]);
        void (async () => {
            try {
                const next = await loadPlanOrderNodeChangeLogRows(planOrderNodeID);
                if (!cancelled) setRows(next);
            } catch (error) {
                if (!cancelled) void message.error(ErrorMessage(error, t('数据加载失败')));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [open, planOrderNodeID, message, t]);

    const bridgeContext = useMemo<PlanOrderNodeChangeLogBridgeContext>(() => ({
        title: t('计划订单节点修改日志'),
        recordId: planOrderNodeID,
        columns: CHANGE_LOG_COLUMNS,
        rows,
        loading,
        readTable: () => tableRef.current,
        close: onClose,
    }), [loading, onClose, planOrderNodeID, rows, t]);
    const bridge = useMemo(
        () => createPlanOrderNodeChangeLogBridge(() => bridgeContext),
        [bridgeContext],
    );
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t('计划订单节点修改日志')}
            width="80%"
            footer={null}
            destroyOnHidden
            onCancel={onClose}
        >
            <div style={{height: '60vh', display: 'flex', flexDirection: 'column'}}>
                <FilterTable
                    ref={tableRef}
                    columns={CHANGE_LOG_COLUMNS}
                    records={rows}
                    rowKey="_rowKey"
                    loading={loading}
                    showPagination={false}
                    emptyTip={loading ? t('加载中…') : t('没有任何记录')}
                />
            </div>
        </Modal>
    );
}
