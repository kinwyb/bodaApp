import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App} from 'antd';
import {
    ApartmentOutlined,
    BarChartOutlined,
    ProfileOutlined,
    SplitCellsOutlined,
    UnorderedListOutlined,
} from '@ant-design/icons';
import type {CommandItem} from '@/components/CommandBar';
import {CommandBar} from '@/components/CommandBar';
import {ErrorMessage} from '@/api/request';
import {
    loadPlanLoadSewOrderDetailRows,
    type PlanLoadOrderDetailRow,
} from '@/services/planLoad';
import {useTabs} from '@/store/tabs';
import {PLAN_LOAD_ORDER_DETAIL_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from '../../V0309/models/PlanLoadReadOnlyDialog';
import {BiProgressModal} from './BiProgressModal';
import {POListModal} from './POListModal';
import {PlanLoadSewListModal} from './PlanLoadSewListModal';
import {PlanSewCompleteQtyModal} from './PlanSewCompleteQtyModal';

type Props = {
    open: boolean;
    view: string;
    projectCode: string;
    currentOrgId: string;
    /** 弹窗标题；不传沿用 V0308_V0312 的「缝制订单详情 - 项目号」 */
    title?: string;
    onClose: () => void;
};

export function PlanLoadSewOrderDetailModal({
    open,
    view,
    projectCode,
    currentOrgId,
    title,
    onClose,
}: Props): React.ReactElement {
    const {message} = App.useApp();
    const {openView} = useTabs();
    const [rows, setRows] = useState<PlanLoadOrderDetailRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [completeOpen, setCompleteOpen] = useState(false);
    const [listOpen, setListOpen] = useState(false);
    const [biOpen, setBiOpen] = useState(false);
    const [poOpen, setPoOpen] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !projectCode) return;
        setLoading(true);
        try {
            setRows(await loadPlanLoadSewOrderDetailRows(projectCode, currentOrgId));
        } catch (error) {
            void message.error(ErrorMessage(error, '缝制订单详情加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, projectCode, currentOrgId, message]);

    useEffect(() => {
        void reload();
    }, [reload]);

    const commands = useMemo<CommandItem[]>(() => [
        {
            key: 'sewComplete',
            label: '缝制生产进度',
            icon: <BarChartOutlined/>,
            onClick: () => setCompleteOpen(true),
        },
        {
            key: 'sewList',
            label: 'NC计划单详情',
            icon: <ProfileOutlined/>,
            onClick: () => setListOpen(true),
        },
        {
            key: 'biProgress',
            label: '订单工序进度',
            icon: <UnorderedListOutlined/>,
            onClick: () => setBiOpen(true),
        },
        {
            key: 'orderNode',
            label: '订单计划节点',
            icon: <SplitCellsOutlined/>,
            onClick: () => openView('V0253_V0311', {orderCode: projectCode}),
        },
        {
            key: 'orderPO',
            label: '订单分批',
            icon: <ApartmentOutlined/>,
            onClick: () => setPoOpen(true),
        },
    ], [openView, projectCode]);

    const extraActions = useMemo(() => commands.map((item) => ({
        id: item.key,
        label: item.label,
        group: 'toolbar' as const,
    })), [commands]);
    const extraHandlers = useMemo(() => Object.fromEntries(commands.map((item) => [
        item.key,
        () => {
            item.onClick?.();
            return `已打开${item.label}`;
        },
    ])), [commands]);

    return (
        <>
            <PlanLoadReadOnlyDialog
                open={open}
                view={view}
                dialogId="planLoadSewOrderDetail"
                title={title ?? `缝制订单详情 - ${projectCode}`}
                columns={PLAN_LOAD_ORDER_DETAIL_COLUMNS}
                rows={rows}
                loading={loading}
                onClose={onClose}
                toolbar={<CommandBar view={view} items={commands}/>}
                extraActions={extraActions}
                extraHandlers={extraHandlers}
                guide={{
                    summary: '缝制订单详情：查看订单在各周的待完成数量与工时，并打开生产进度、计划单、BI 进度、计划节点和订单分批',
                    cautions: ['关联报表会顶掉当前弹窗的界面桥'],
                }}
            />
            <PlanSewCompleteQtyModal
                open={completeOpen}
                view={view}
                projectCode={projectCode}
                currentOrgId={currentOrgId}
                onClose={() => setCompleteOpen(false)}
            />
            <PlanLoadSewListModal
                open={listOpen}
                view={view}
                projectCode={projectCode}
                currentOrgId={currentOrgId}
                onClose={() => setListOpen(false)}
            />
            <BiProgressModal
                open={biOpen}
                view={view}
                orderCode={projectCode}
                orgId={currentOrgId}
                onClose={() => setBiOpen(false)}
            />
            <POListModal
                open={poOpen}
                view={view}
                orderCode={projectCode}
                onClose={() => setPoOpen(false)}
            />
        </>
    );
}
