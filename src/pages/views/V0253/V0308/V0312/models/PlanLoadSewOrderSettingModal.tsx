import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Modal} from 'antd';
import {ApartmentOutlined} from '@ant-design/icons';
import {ErrorMessage} from '@/api/request';
import {CommandBar, type CommandItem} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi} from '@/components/grid-table';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {loadPlanLoadSewOrderSettingRows, type PlanLoadOrderSettingRow,} from '@/services/planLoad';
import {usePermission} from '@/store/permission-context';
import {useAuth} from '@/store/auth-context';
import {PLAN_LOAD_ORDER_SETTING_COLUMNS} from '../columns';
import {
    buildPlanLoadOrderSettingCommands,
    type PlanLoadOrderSettingCommandContext,
} from '../../V0309/models/planLoadOrderSettingCommands';
import {
    createPlanLoadOrderSettingBridge,
    type PlanLoadOrderSettingBridgeContext,
} from '../../V0309/models/planLoadOrderSettingBridge';
import {PlanLoadExtraCompleteModal} from '../../V0309/models/PlanLoadExtraCompleteModal';
import {PlanLoadSewOrderDetailModal} from './PlanLoadSewOrderDetailModal';
import {PlanLoadSewFactoryModal} from './PlanLoadSewFactoryModal';

type Props = {
    open: boolean;
    view: string;
    planOrgId: string;
    currentOrgId: string;
    onClose: () => void;
};

export function PlanLoadSewOrderSettingModal({
                                                 open,
                                                 view,
                                                 planOrgId,
                                                 currentOrgId,
                                                 onClose,
                                             }: Props): React.ReactElement {
    const {message, modal} = App.useApp();
    const {actions, hasButton} = usePermission();
    const {userInfo} = useAuth();
    const tableRef = useRef<FilterTableApi | null>(null);
    const activeRowRef = useRef<Record<string, unknown> | null>(null);
    const [rows, setRows] = useState<PlanLoadOrderSettingRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [activeRow, setActiveRow] = useState<Record<string, unknown> | null>(null);
    const [orderDetailOpen, setOrderDetailOpen] = useState(false);
    const [orderDetailProjectCode, setOrderDetailProjectCode] = useState('');
    const [extraOpen, setExtraOpen] = useState(false);
    const [extraProjectCode, setExtraProjectCode] = useState('');
    const [factoryOpen, setFactoryOpen] = useState(false);
    const [factoryIds, setFactoryIds] = useState<string[]>([]);

    const canEdit = planOrgId === currentOrgId;
    const settingOutAction = (actions.get(view) ?? []).find((entry) => entry.name === '订单状态设置');
    const canOrderOut = canEdit && Boolean(settingOutAction && hasButton(settingOutAction.menuCode));
    const extraAction = (actions.get(view) ?? []).find((entry) => entry.name === '产量抵扣');
    const canExtraComplete = Boolean(extraAction && hasButton(extraAction.menuCode));

    const applyActiveRow = useCallback((record: Record<string, unknown> | null) => {
        activeRowRef.current = record;
        setActiveRow(record);
    }, []);

    const reload = useCallback(async () => {
        if (!open) return;
        setLoading(true);
        try {
            setRows(await loadPlanLoadSewOrderSettingRows(planOrgId));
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
        canOrderOut,
        allowDeleteProject: false,
        canExtraComplete,
        employeeNo: userInfo?.EmpID ?? '',
        activeRow,
        removeRows,
        reload,
        openExtraComplete: (projectCode) => {
            setExtraProjectCode(projectCode);
            setExtraOpen(true);
        },
    }), [message, modal, canEdit, canOrderOut, canExtraComplete, userInfo?.EmpID, activeRow, removeRows, reload]);
    const openFactory = useCallback(() => {
        if (!canOrderOut) throw new Error('无权操作');
        const ids = (tableRef.current?.getSelection().rows ?? [])
            .map((row) => String(row.PlanOrderLoadID ?? ''))
            .filter(Boolean);
        if (ids.length === 0) throw new Error('请先选择要标记子厂的订单');
        setFactoryIds(ids);
        setFactoryOpen(true);
        return `已打开标记子厂（${ids.length} 行）`;
    }, [canOrderOut]);

    const commands = useMemo(() => {
        const base = buildPlanLoadOrderSettingCommands('sew', commandContext);
        const markFactory: CommandItem = {
            key: 'markFactory',
            label: '标记子厂',
            icon: <ApartmentOutlined/>,
            permission: '订单状态设置',
            disabled: !canOrderOut,
            menuCode: 'A6E1D04B-C76F-4B98-8E7B-605066054AE6',
            onClick: () => {
                try {
                    void openFactory();
                } catch (error) {
                    void message.warning(error instanceof Error ? error.message : '请先选择订单');
                }
            },
            execute: openFactory,
        };
        return [...base.slice(0, 2), markFactory, ...base.slice(2)];
    }, [commandContext, canOrderOut, message, openFactory]);

    const bridgeContext = useMemo<PlanLoadOrderSettingBridgeContext>(() => ({
        title: '缝制订单设置',
        columns: PLAN_LOAD_ORDER_SETTING_COLUMNS,
        rows,
        loading,
        canEdit,
        activeRow,
        commands,
        readTable: () => tableRef.current,
        readActiveRow: () => activeRowRef.current,
        close: onClose,
        guide: {
            summary: '缝制订单设置：查看待完成订单，可完成、整单委外、标记子厂、产量抵扣或刷新',
            steps: ['用 rows.page 读取订单', '选中行后执行动作', '订单状态设置权限控制整单委外和标记子厂'],
            cautions: ['完成只对正式订单可用', '只有当前组织与查询组织一致时才允许修改'],
        },
    }), [rows, loading, canEdit, activeRow, commands, onClose]);
    const bridge = useMemo(() => createPlanLoadOrderSettingBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <>
            <Modal
                open={open}
                title="缝制订单设置"
                width="80%"
                footer={null}
                destroyOnHidden
                onCancel={onClose}
            >
                <CommandBar view={view} items={commands}/>
                {/* 弹窗 body 是块级容器，FilterTable 的 flex:1 失效、高度会塌成 0（表头都看不到），
                    必须给一个确定高度的 flex 列容器（与 V0309 的订单设置弹窗保持一致） */}
                <div style={{height: '60vh', marginTop: 10, display: 'flex', flexDirection: 'column'}}>
                    <FilterTable
                        ref={tableRef}
                        columns={PLAN_LOAD_ORDER_SETTING_COLUMNS}
                        records={rows}
                        rowKey="_rowKey"
                        loading={loading}
                        showPagination={false}
                        exportName="缝制产能数据"
                        emptyTip="暂无订单设置数据"
                        onSelectedChange={(info) => applyActiveRow(info.record ?? null)}
                        onCellDblClick={(info) => {
                            if (info.field !== 'OrderCode' || !canEdit) return;
                            const projectCode = String(info.record?.ProjectCode ?? '').trim();
                            if (!projectCode) return;
                            setOrderDetailProjectCode(projectCode);
                            setOrderDetailOpen(true);
                        }}
                    />
                </div>
            </Modal>
            <PlanLoadSewOrderDetailModal
                open={orderDetailOpen}
                view={view}
                projectCode={orderDetailProjectCode}
                currentOrgId={currentOrgId}
                onClose={() => setOrderDetailOpen(false)}
            />
            <PlanLoadExtraCompleteModal
                open={extraOpen}
                view={view}
                projectCode={extraProjectCode}
                planType={3}
                planOrgId={planOrgId}
                onClose={() => setExtraOpen(false)}
            />
            <PlanLoadSewFactoryModal
                open={factoryOpen}
                view={view}
                planOrderLoadIds={factoryIds}
                currentOrgId={currentOrgId}
                onSaved={() => {
                    void reload();
                }}
                onClose={() => setFactoryOpen(false)}
            />
        </>
    );
}
