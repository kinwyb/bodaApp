import React, {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {ErrorMessage} from '@/api/request';
import {loadPlanLoadSewListRows, type PlanLoadListRow} from '@/services/planLoad';
import {PLAN_LOAD_LIST_COLUMNS} from '../columns';
import {PlanLoadReadOnlyDialog} from '../../V0309/models/PlanLoadReadOnlyDialog';

type Props = {
    open: boolean;
    view: string;
    projectCode: string;
    currentOrgId: string;
    onClose: () => void;
};

export function PlanLoadSewListModal({
    open,
    view,
    projectCode,
    currentOrgId,
    onClose,
}: Props): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<PlanLoadListRow[]>([]);
    const [loading, setLoading] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !projectCode) return;
        setLoading(true);
        try {
            setRows(await loadPlanLoadSewListRows(projectCode, currentOrgId));
        } catch (error) {
            void message.error(ErrorMessage(error, '缝制计划单加载失败'));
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
            dialogId="planLoadSewList"
            title="NC计划单详情"
            columns={PLAN_LOAD_LIST_COLUMNS}
            rows={rows}
            loading={loading}
            onClose={onClose}
            guide={{summary: '缝制 NC 计划单：查看 PlanLoad 里的计划、委外、完成与待完成工时'}}
        />
    );
}
