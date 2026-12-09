import React, {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {ErrorMessage} from '@/api/request';
import {loadPlanLoadListRows, type PlanLoadListRow} from '@/services/planLoad';
import {PLAN_LOAD_LIST_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from './PlanLoadReadOnlyDialog';

export type PlanLoadListModalProps = {
    open: boolean;
    view: string;
    projectCode: string;
    currentOrgId: string;
    onClose: () => void;
};

export function PlanLoadListModal({
    open,
    view,
    projectCode,
    currentOrgId,
    onClose,
}: PlanLoadListModalProps): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<PlanLoadListRow[]>([]);
    const [loading, setLoading] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !projectCode) {
            return;
        }
        setLoading(true);
        try {
            setRows(await loadPlanLoadListRows(projectCode, currentOrgId));
        } catch (error) {
            void message.error(ErrorMessage(error, 'NC 计划单加载失败'));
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
            dialogId="planLoadList"
            title="NC计划单详情"
            columns={PLAN_LOAD_LIST_COLUMNS}
            rows={rows}
            loading={loading}
            onClose={onClose}
            guide={{
                summary: 'NC 计划单详情：查看订单在 PlanLoad 里的计划数量、委外数量、完成数量和待完成工时',
                cautions: ['计划数量 = Qty + OutQty；待完成数量 = 计划数量 - 委外数量 - 完成数量'],
            }}
        />
    );
}
