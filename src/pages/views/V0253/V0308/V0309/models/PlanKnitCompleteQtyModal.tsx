import React, {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {ErrorMessage} from '@/api/request';
import {
    loadKnitCompleteQtyRows,
    type KnitCompleteQtyRow,
} from '@/services/planLoad';
import {KNIT_COMPLETE_QTY_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from './PlanLoadReadOnlyDialog';

export type PlanKnitCompleteQtyModalProps = {
    open: boolean;
    view: string;
    projectCode: string;
    currentOrgId: string;
    onClose: () => void;
};

export function PlanKnitCompleteQtyModal({
    open,
    view,
    projectCode,
    currentOrgId,
    onClose,
}: PlanKnitCompleteQtyModalProps): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<KnitCompleteQtyRow[]>([]);
    const [loading, setLoading] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !projectCode) {
            return;
        }
        setLoading(true);
        try {
            setRows(await loadKnitCompleteQtyRows(projectCode, currentOrgId));
        } catch (error) {
            void message.error(ErrorMessage(error, '织造生产进度加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, projectCode, currentOrgId, message]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return (
        <PlanLoadReadOnlyDialog
            open={open}
            view={view}
            dialogId="planKnitCompleteQty"
            title="织造生产进度报表"
            columns={KNIT_COMPLETE_QTY_COLUMNS}
            rows={rows}
            loading={loading}
            onClose={onClose}
            guide={{
                summary: '织造生产进度报表：按订单查看各物料 / 颜色 / 尺码 / 机台的完成数量',
                cautions: ['数据来自存储过程 PLAN_ORDERS_COMPLETENUM，并追加产量抵扣行（机台号固定为 0）'],
            }}
        />
    );
}
