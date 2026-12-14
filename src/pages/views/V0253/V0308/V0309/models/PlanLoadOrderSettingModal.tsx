import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Modal} from 'antd';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi} from '@/components/grid-table';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {useAuth} from '@/store/auth-context';
import {usePermission} from '@/store/permission-context';
import {loadPlanLoadOrderSettingRows, type PlanLoadOrderSettingRow,} from '@/services/planLoad';
import {PLAN_LOAD_ORDER_SETTING_COLUMNS,} from '../columns';
import {
    buildPlanLoadOrderSettingCommands,
    type PlanLoadOrderSettingCommandContext,
} from './planLoadOrderSettingCommands';
import {createPlanLoadOrderSettingBridge, type PlanLoadOrderSettingBridgeContext,} from './planLoadOrderSettingBridge';
import {PlanLoadExtraCompleteModal} from './PlanLoadExtraCompleteModal';
import {PlanLoadOrderDetailModal} from './PlanLoadOrderDetailModal';

export type PlanLoadOrderSettingModalProps = {
    open: boolean;
    view: string;
    planOrgId: string;
    currentOrgId: string;
    onClose: () => void;
};

export function PlanLoadOrderSettingModal({
                                              open,
                                              view,
                                              planOrgId,
                                              currentOrgId,
                                              onClose,
                                          }: PlanLoadOrderSettingModalProps): React.ReactElement {
    const {message, modal} = App.useApp();
    const {userInfo} = useAuth();
    const {actions, hasButton} = usePermission();
    const tableRef = useRef<FilterTableApi | null>(null);
    const activeRowRef = useRef<Record<string, unknown> | null>(null);
    const [rows, setRows] = useState<PlanLoadOrderSettingRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [activeRow, setActiveRow] = useState<Record<string, unknown> | null>(null);
    const [orderDetailOpen, setOrderDetailOpen] = useState(false);
    const [orderDetailProjectCode, setOrderDetailProjectCode] = useState('');
    const [extraOpen, setExtraOpen] = useState(false);
    const [extraProjectCode, setExtraProjectCode] = useState('');
    const canEdit = planOrgId === currentOrgId;
    const canExtraComplete = useMemo(() => {
        const action = (actions.get(view) ?? []).find((entry) => entry.name === '产量抵扣');
        return action ? hasButton(action.menuCode) : false;
    }, [actions, hasButton, view]);

    const applyActiveRow = useCallback((record: Record<string, unknown> | null) => {
        activeRowRef.current = record;
        setActiveRow(record);
    }, []);

    const reload = useCallback(async () => {
        if (!open) {
            return;
        }
        setLoading(true);
        try {
            setRows(await loadPlanLoadOrderSettingRows(planOrgId));
            applyActiveRow(null);
            tableRef.current?.clearSelection();
        } catch (error) {
            void message.error(ErrorMessage(error, '数据加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, planOrgId, message, applyActiveRow]);

    useEffect(() => {
        void reload();
    }, [reload]);

    const removeRows = useCallback((rowKeys: string[]) => {
        const remove = new Set(rowKeys);
        setRows((current) => current.filter((row) => !remove.has(String(row._rowKey))));
        tableRef.current?.clearSelection();
        applyActiveRow(null);
    }, [applyActiveRow]);

    const commandContext = useMemo<PlanLoadOrderSettingCommandContext>(() => ({
        message,
        modal,
        tableRef,
        canEdit,
        canOrderOut: canEdit,
        allowDeleteProject: true,
        canExtraComplete,
        employeeNo: userInfo?.EmpID ?? '',
        activeRow,
        removeRows,
        reload,
        openExtraComplete: (projectCode) => {
            setExtraProjectCode(projectCode);
            setExtraOpen(true);
        },
    }), [message, modal, canEdit, canExtraComplete, userInfo?.EmpID, activeRow, removeRows, reload]);
    const commands = useMemo(() => buildPlanLoadOrderSettingCommands('knit', commandContext), [commandContext]);

    const bridgeContext = useMemo<PlanLoadOrderSettingBridgeContext>(() => ({
        title: '订单设置',
        columns: PLAN_LOAD_ORDER_SETTING_COLUMNS,
        rows,
        loading,
        canEdit,
        activeRow,
        commands,
        readTable: () => tableRef.current,
        readActiveRow: () => activeRowRef.current,
        close: onClose,
    }), [rows, loading, canEdit, activeRow, commands, onClose]);
    const bridge = useMemo(() => createPlanLoadOrderSettingBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <>
            <Modal
                open={open}
                title="订单设置"
                width={1280}
                footer={null}
                destroyOnHidden
                onCancel={onClose}
            >
                <CommandBar view={view} items={commands}/>
                <div style={{height: '60vh', marginTop: 10, display: 'flex', flexDirection: 'column'}}>
                    <FilterTable
                        ref={tableRef}
                        columns={PLAN_LOAD_ORDER_SETTING_COLUMNS}
                        records={rows}
                        rowKey="_rowKey"
                        loading={loading}
                        showPagination={false}
                        exportName="织造产能数据"
                        onSelectedChange={(info) => applyActiveRow(info.record ?? null)}
                        onCellDblClick={(info) => {
                            if (info.field !== 'OrderCode' || !canEdit) return;
                            const projectCode = String(info.record?.ProjectCode ?? '').trim();
                            if (!projectCode) return;
                            setOrderDetailProjectCode(projectCode);
                            setOrderDetailOpen(true);
                        }}
                        emptyTip="暂无待设置订单"
                    />
                </div>
            </Modal>
            <PlanLoadOrderDetailModal
                open={orderDetailOpen}
                view={view}
                projectCode={orderDetailProjectCode}
                currentOrgId={planOrgId || currentOrgId}
                onClose={() => setOrderDetailOpen(false)}
            />
            <PlanLoadExtraCompleteModal
                open={extraOpen}
                view={view}
                projectCode={extraProjectCode}
                planType={1}
                planOrgId={planOrgId}
                onClose={() => setExtraOpen(false)}
            />
        </>
    );
}
