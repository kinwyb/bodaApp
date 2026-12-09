import React, {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {ErrorMessage} from '@/api/request';
import {
    loadPlanLoadSewWeekDetailRows,
    type PlanLoadSewWeekDetailRow,
} from '@/services/planLoad';
import {PLAN_LOAD_SEW_WEEK_DETAIL_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from '../../V0309/models/PlanLoadReadOnlyDialog';
import {PlanLoadSewOrderDetailModal} from './PlanLoadSewOrderDetailModal';

type Props = {
    open: boolean;
    view: string;
    orgId: string;
    workPlace: string;
    orderCode: string;
    fieldName: string;
    machineType?: string;
    year: number;
    weekNum: number;
    onClose: () => void;
};

export function PlanLoadSewWeekDetailModal({
    open,
    view,
    orgId,
    workPlace,
    orderCode,
    fieldName,
    machineType,
    year,
    weekNum,
    onClose,
}: Props): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<PlanLoadSewWeekDetailRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [orderDetailOpen, setOrderDetailOpen] = useState(false);
    const [detailProjectCode, setDetailProjectCode] = useState('');

    const reload = useCallback(async () => {
        if (!open || !fieldName) return;
        setLoading(true);
        try {
            setRows(await loadPlanLoadSewWeekDetailRows({
                orgId,
                workPlace,
                projectCode: orderCode,
                fieldName,
                machineType,
                year,
                weekNum,
            }));
        } catch (error) {
            void message.error(ErrorMessage(error, '缝制周明细加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, orgId, workPlace, orderCode, fieldName, machineType, year, weekNum, message]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return (
        <>
            <PlanLoadReadOnlyDialog
                open={open}
                view={view}
                dialogId="planLoadSewWeekDetail"
                title={`缝制周明细 - ${fieldName}`}
                columns={PLAN_LOAD_SEW_WEEK_DETAIL_COLUMNS}
                rows={rows}
                loading={loading}
                onClose={onClose}
                onCellDblClick={(info) => {
                    if (info.field !== 'OrderCode') return;
                    const projectCode = String(info.record?.ProjectCode ?? '').trim();
                    if (!projectCode) return;
                    setDetailProjectCode(projectCode);
                    setOrderDetailOpen(true);
                }}
                guide={{
                    summary: '缝制周明细：查看某缝制分类在指定周的订单负荷、缝制效率与缝制工时',
                    steps: ['用 rows.get 读取明细', '双击订单号查看订单详情'],
                    cautions: ['这是只读明细，不提供完成 / 委外操作'],
                }}
            />
            <PlanLoadSewOrderDetailModal
                open={orderDetailOpen}
                view={view}
                projectCode={detailProjectCode}
                currentOrgId={orgId}
                onClose={() => setOrderDetailOpen(false)}
            />
        </>
    );
}
