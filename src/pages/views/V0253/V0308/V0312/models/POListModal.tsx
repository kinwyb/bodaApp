import React, {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {ErrorMessage} from '@/api/request';
import {loadOrderPORows, type OrderPORow} from '@/services/planLoad';
import {ORDER_PO_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from '../../V0309/models/PlanLoadReadOnlyDialog';

type Props = {
    open: boolean;
    view: string;
    orderCode: string;
    onClose: () => void;
};

export function POListModal({open, view, orderCode, onClose}: Props): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<OrderPORow[]>([]);
    const [loading, setLoading] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !orderCode) return;
        setLoading(true);
        try {
            setRows(await loadOrderPORows(orderCode));
        } catch (error) {
            void message.error(ErrorMessage(error, '订单分批加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, orderCode, message]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return (
        <PlanLoadReadOnlyDialog
            open={open}
            view={view}
            dialogId="orderPOList"
            title={`${orderCode} 分批`}
            columns={ORDER_PO_COLUMNS}
            rows={rows}
            loading={loading}
            onClose={onClose}
            guide={{summary: '订单分批：查看 ProduceOrderDeliverPlan 中的 PO 出货计划'}}
        />
    );
}
