import React, {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {ErrorMessage} from '@/api/request';
import {loadSewCompleteQtyRows, type KnitCompleteQtyRow} from '@/services/planLoad';
import {KNIT_COMPLETE_QTY_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from '../../V0309/models/PlanLoadReadOnlyDialog';

type Props = {
    open: boolean;
    view: string;
    projectCode: string;
    currentOrgId: string;
    onClose: () => void;
};

export function PlanSewCompleteQtyModal({
    open,
    view,
    projectCode,
    currentOrgId,
    onClose,
}: Props): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<KnitCompleteQtyRow[]>([]);
    const [loading, setLoading] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !projectCode) return;
        setLoading(true);
        try {
            setRows(await loadSewCompleteQtyRows(projectCode, currentOrgId));
        } catch (error) {
            void message.error(ErrorMessage(error, '缝制生产进度加载失败'));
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
            dialogId="planSewCompleteQty"
            title="缝制生产进度报表"
            columns={KNIT_COMPLETE_QTY_COLUMNS}
            rows={rows}
            loading={loading}
            onClose={onClose}
            guide={{summary: '缝制生产进度：查看手工成品检验数量，并追加产量抵扣行'}}
        />
    );
}
