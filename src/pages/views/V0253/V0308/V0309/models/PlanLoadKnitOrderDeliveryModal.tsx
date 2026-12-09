import React, {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {ErrorMessage} from '@/api/request';
import {
    loadKnitOrderDeliveryRows,
    type KnitOrderDeliveryRow,
} from '@/services/planLoad';
import {KNIT_ORDER_DELIVERY_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from './PlanLoadReadOnlyDialog';

export type PlanLoadKnitOrderDeliveryModalProps = {
    open: boolean;
    view: string;
    projectCode: string;
    onClose: () => void;
};

export function PlanLoadKnitOrderDeliveryModal({
    open,
    view,
    projectCode,
    onClose,
}: PlanLoadKnitOrderDeliveryModalProps): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<KnitOrderDeliveryRow[]>([]);
    const [loading, setLoading] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !projectCode) {
            return;
        }
        setLoading(true);
        try {
            setRows(await loadKnitOrderDeliveryRows(projectCode));
        } catch (error) {
            void message.error(ErrorMessage(error, '订单分批拆解加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, projectCode, message]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return (
        <PlanLoadReadOnlyDialog
            open={open}
            view={view}
            dialogId="planLoadKnitOrderDelivery"
            title="订单分批拆解"
            columns={KNIT_ORDER_DELIVERY_COLUMNS}
            rows={rows}
            loading={loading}
            onClose={onClose}
            guide={{
                summary: '订单分批拆解：通过 /plan/planLoad/orderDelivery/list 查看订单的生产数、完成数和交期',
                cautions: ['只读接口；日期字段由后端按字符串返回'],
            }}
        />
    );
}
