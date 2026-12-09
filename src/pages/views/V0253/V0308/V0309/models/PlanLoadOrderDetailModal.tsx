import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App} from 'antd';
import {
    ApartmentOutlined,
    BarChartOutlined,
    ProfileOutlined,
    SplitCellsOutlined,
} from '@ant-design/icons';
import type {CommandItem} from '@/components/CommandBar';
import {CommandBar} from '@/components/CommandBar';
import {ErrorMessage} from '@/api/request';
import type {UIAction} from '@/pages/agent/protocol';
import type {UIBridgeHandler} from '@/pages/agent/ui-bridge';
import {
    loadPlanLoadOrderDetailRows,
    type PlanLoadOrderDetailRow,
} from '@/services/planLoad';
import {PLAN_LOAD_ORDER_DETAIL_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from './PlanLoadReadOnlyDialog';
import {PlanKnitCompleteQtyModal} from './PlanKnitCompleteQtyModal';
import {PlanLoadListModal} from './PlanLoadListModal';
import {PlanLoadKnitDeliveryModal} from './PlanLoadKnitDeliveryModal';
import {PlanLoadKnitOrderDeliveryModal} from './PlanLoadKnitOrderDeliveryModal';

export type PlanLoadOrderDetailModalProps = {
    open: boolean;
    view: string;
    projectCode: string;
    currentOrgId: string;
    onClose: () => void;
};

export function PlanLoadOrderDetailModal({
    open,
    view,
    projectCode,
    currentOrgId,
    onClose,
}: PlanLoadOrderDetailModalProps): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<PlanLoadOrderDetailRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [progressOpen, setProgressOpen] = useState(false);
    const [ncPlanOpen, setNcPlanOpen] = useState(false);
    const [deliveryOpen, setDeliveryOpen] = useState(false);
    const [splitOpen, setSplitOpen] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !projectCode) {
            return;
        }
        setLoading(true);
        try {
            setRows(await loadPlanLoadOrderDetailRows(projectCode, currentOrgId));
        } catch (error) {
            void message.error(ErrorMessage(error, '订单详情加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, projectCode, currentOrgId, message]);

    useEffect(() => {
        void reload();
    }, [reload]);

    const navCommands = useMemo<CommandItem[]>(() => [
        {
            key: 'openProgress',
            label: '织造生产进度报表',
            icon: <BarChartOutlined/>,
            onClick: () => setProgressOpen(true),
        },
        {
            key: 'openNcPlan',
            label: 'NC计划单详情',
            icon: <ProfileOutlined/>,
            onClick: () => setNcPlanOpen(true),
        },
        {
            key: 'openDelivery',
            label: '订单分批数据',
            icon: <SplitCellsOutlined/>,
            onClick: () => setDeliveryOpen(true),
        },
        {
            key: 'openSplit',
            label: '订单分批拆解',
            icon: <ApartmentOutlined/>,
            onClick: () => setSplitOpen(true),
        },
    ], []);

    const extraActions = useMemo<UIAction[]>(
        () => navCommands.map((item) => ({
            id: item.key,
            label: item.label,
            group: 'toolbar' as const,
        })),
        [navCommands],
    );

    const extraHandlers = useMemo<Record<string, UIBridgeHandler>>(
        () => Object.fromEntries(navCommands.map((item) => [
            item.key,
            () => {
                item.onClick?.();
                return `已打开${item.label}`;
            },
        ])),
        [navCommands],
    );

    return (
        <>
            <PlanLoadReadOnlyDialog
                open={open}
                view={view}
                dialogId="planLoadOrderDetail"
                title={`订单详情 - ${projectCode}`}
                columns={PLAN_LOAD_ORDER_DETAIL_COLUMNS}
                rows={rows}
                loading={loading}
                onClose={onClose}
                toolbar={<CommandBar view={view} items={navCommands}/>}
                extraActions={extraActions}
                extraHandlers={extraHandlers}
                guide={{
                    summary: '订单详情：按项目号查看订单在各周的待完成数量与待完成工时，并可打开四张关联报表',
                    steps: ['用 rows.get 读取当前订单明细；工具栏四个动作打开关联报表'],
                    cautions: ['这里只读；关联报表打开后会顶掉当前弹窗的界面桥'],
                }}
            />
            <PlanKnitCompleteQtyModal
                open={progressOpen}
                view={view}
                projectCode={projectCode}
                currentOrgId={currentOrgId}
                onClose={() => setProgressOpen(false)}
            />
            <PlanLoadListModal
                open={ncPlanOpen}
                view={view}
                projectCode={projectCode}
                currentOrgId={currentOrgId}
                onClose={() => setNcPlanOpen(false)}
            />
            <PlanLoadKnitDeliveryModal
                open={deliveryOpen}
                view={view}
                projectCode={projectCode}
                currentOrgId={currentOrgId}
                onClose={() => setDeliveryOpen(false)}
            />
            <PlanLoadKnitOrderDeliveryModal
                open={splitOpen}
                view={view}
                projectCode={projectCode}
                onClose={() => setSplitOpen(false)}
            />
        </>
    );
}
