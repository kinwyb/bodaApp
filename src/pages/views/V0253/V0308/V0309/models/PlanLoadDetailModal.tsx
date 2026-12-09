import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Modal} from 'antd';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi} from '@/components/grid-table';
import type {FilterModel} from '@/components/grid-table/TableFilter';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {
    loadPlanLoadWeekDetailRows,
    type PlanLoadWeekDetailRow,
} from '@/services/planLoad';
import {
    PLAN_LOAD_WEEK_DETAIL_COLUMNS,
} from '../columns';
import {
    buildPlanLoadDetailCommands,
    type PlanLoadDetailCommandContext,
} from './planLoadDetailCommands';
import {
    createPlanLoadDetailBridge,
    type PlanLoadDetailBridgeContext,
} from './planLoadDetailBridge';
import {PlanLoadOrderDetailModal} from './PlanLoadOrderDetailModal';

export type PlanLoadDetailModalProps = {
    open: boolean;
    view: string;
    planOrgId: string;
    currentOrgId: string;
    orderCode: string;
    fieldName: string;
    machineType?: string;
    readOnly?: boolean;
    onlyOut?: boolean;
    year: number;
    weekNum: number;
    workPlace: string;
    onClose: () => void;
};

export function PlanLoadDetailModal({
    open,
    view,
    planOrgId,
    currentOrgId,
    orderCode,
    fieldName,
    machineType,
    readOnly = false,
    onlyOut = false,
    year,
    weekNum,
    workPlace,
    onClose,
}: PlanLoadDetailModalProps): React.ReactElement {
    const {message, modal} = App.useApp();
    const tableRef = useRef<FilterTableApi | null>(null);
    const [rows, setRows] = useState<PlanLoadWeekDetailRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [activeRow, setActiveRow] = useState<Record<string, unknown> | null>(null);
    const [filters, setFilters] = useState<FilterModel>({});
    const [orderDetailOpen, setOrderDetailOpen] = useState(false);
    const [detailProjectCode, setDetailProjectCode] = useState('');
    const canEdit = !readOnly && planOrgId === currentOrgId;

    useEffect(() => {
        if (!open) return;
        setFilters(workPlace ? {WorkPlace: {values: [workPlace]}} : {});
        setActiveRow(null);
    }, [open, workPlace]);

    const reload = useCallback(async () => {
        if (!open) {
            return;
        }
        setLoading(true);
        try {
            setRows(await loadPlanLoadWeekDetailRows({
                planOrgId,
                projectCode: orderCode,
                fieldName,
                machineType,
                onlyOut,
                year,
                weekNum,
            }));
        } catch (error) {
            void message.error(ErrorMessage(error, '数据加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, planOrgId, orderCode, fieldName, machineType, onlyOut, year, weekNum, message]);

    useEffect(() => {
        void reload();
    }, [reload]);

    const removeRows = useCallback((rowKeys: string[]) => {
        const remove = new Set(rowKeys);
        setRows((current) => current.filter((row) => !remove.has(String(row._rowKey))));
        tableRef.current?.clearSelection();
    }, []);

    const commandContext = useMemo<PlanLoadDetailCommandContext>(() => ({
        message,
        modal,
        tableRef,
        canEdit,
        canComplete: fieldName.endsWith('Z'),
        canDelete: fieldName.endsWith('Y'),
        removeRows,
    }), [message, modal, canEdit, fieldName, removeRows]);
    const commands = useMemo(() => buildPlanLoadDetailCommands(commandContext), [commandContext]);

    const bridgeContext = useMemo<PlanLoadDetailBridgeContext>(() => ({
        title: `周明细 - ${fieldName}`,
        columns: PLAN_LOAD_WEEK_DETAIL_COLUMNS,
        rows,
        loading,
        canEdit,
        fieldName,
        year,
        weekNum,
        commands,
        readTable: () => tableRef.current,
        close: onClose,
        openOrderDetail: (projectCode) => {
            setDetailProjectCode(projectCode);
            setOrderDetailOpen(true);
        },
    }), [fieldName, year, weekNum, rows, loading, canEdit, commands, onClose]);
    const bridge = useMemo(() => createPlanLoadDetailBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <>
            <Modal
                open={open}
                title={`周明细 - ${fieldName}`}
                width={1280}
                footer={null}
                destroyOnHidden
                onCancel={onClose}
            >
                <CommandBar view={view} items={commands}/>
                <div style={{height: '60vh', marginTop: 10, display: 'flex', flexDirection: 'column'}}>
                    <FilterTable
                        ref={tableRef}
                        columns={PLAN_LOAD_WEEK_DETAIL_COLUMNS}
                        records={rows}
                        rowKey="_rowKey"
                        loading={loading}
                        filters={filters}
                        onFilterChange={setFilters}
                        showPagination={false}
                        onSelectedChange={(info) => setActiveRow(info.record ?? null)}
                        onCellDblClick={(info) => {
                            if (info.field !== 'OrderCode' || !canEdit) return;
                            const projectCode = String(info.record?.ProjectCode ?? '').trim();
                            if (!projectCode) return;
                            setDetailProjectCode(projectCode);
                            setOrderDetailOpen(true);
                        }}
                        emptyTip="暂无周明细"
                    />
                </div>
                <div style={{marginTop: 8, color: '#8c8c8c'}}>
                    当前行：{String(activeRow?.OrderCode ?? '未选中')}
                </div>
            </Modal>
            <PlanLoadOrderDetailModal
                open={orderDetailOpen}
                view={view}
                projectCode={detailProjectCode}
                currentOrgId={planOrgId || currentOrgId}
                onClose={() => setOrderDetailOpen(false)}
            />
        </>
    );
}
