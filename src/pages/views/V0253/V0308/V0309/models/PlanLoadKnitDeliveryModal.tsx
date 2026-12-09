import React, {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {ErrorMessage} from '@/api/request';
import {loadKnitDeliveryRows, type KnitDeliveryRow} from '@/services/planLoad';
import {KNIT_DELIVERY_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from './PlanLoadReadOnlyDialog';

export type PlanLoadKnitDeliveryModalProps = {
    open: boolean;
    view: string;
    projectCode: string;
    currentOrgId: string;
    onClose: () => void;
};

export function PlanLoadKnitDeliveryModal({
    open,
    view,
    projectCode,
    currentOrgId,
    onClose,
}: PlanLoadKnitDeliveryModalProps): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<KnitDeliveryRow[]>([]);
    const [loading, setLoading] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !projectCode) {
            return;
        }
        setLoading(true);
        try {
            setRows(await loadKnitDeliveryRows(projectCode, currentOrgId));
        } catch (error) {
            void message.error(ErrorMessage(error, '订单分批数据加载失败'));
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
            dialogId="planLoadKnitDelivery"
            title="订单分批数据"
            columns={KNIT_DELIVERY_COLUMNS}
            rows={rows}
            loading={loading}
            onClose={onClose}
            guide={{
                summary: '订单分批数据：查看 PlanLoadKnitDelivery 里按交期拆分的缝制数量、底数和织造数量',
                cautions: ['数据来自 transitDB.dbo.PlanLoadKnitDelivery，按 Dsenddate 排序'],
            }}
        />
    );
}
