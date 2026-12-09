import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App} from 'antd';
import {biApi, type BIList} from '@/api/modules/bi';
import {ErrorMessage} from '@/api/request';
import type {AppColumnDef} from '@/components/grid-table';
import {PlanLoadReadOnlyDialog} from '../../V0309/models/PlanLoadReadOnlyDialog';

type Props = {
    open: boolean;
    view: string;
    orderCode: string;
    orgId: string;
    onClose: () => void;
};

export function BiProgressModal({
    open,
    view,
    orderCode,
    orgId,
    onClose,
}: Props): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
    const [columns, setColumns] = useState<AppColumnDef[]>([]);
    const [loading, setLoading] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !orderCode) return;
        setLoading(true);
        try {
            const request = {
                ID: '79EAA628-F32A-46B5-95BE-0AF4D76A97EF',
                BIName: '',
                Hold: false,
                QuerySQL: '',
                Args: [
                    {Name: 'OrderNoParam', Field: 'OrderNoParam', Val: orderCode, ValType: '', SQL: ''},
                    {Name: 'ISColor', Field: 'ISColor', Val: '1', ValType: '', SQL: ''},
                    {Name: 'ISSize', Field: 'ISSize', Val: '1', ValType: '', SQL: ''},
                    ...(orgId ? [{Name: 'org_name', Field: 'org_name', Val: orgId, ValType: '', SQL: ''}] : []),
                ],
            } satisfies BIList;
            const result = await biApi.query(request);
            const headers = result.data?.Headers ?? [];
            setColumns(headers.map((header) => ({
                field: header,
                title: header,
                width: 120,
                filterType: 'text',
            })));
            setRows((result.data?.DataVals ?? []).map((row, index) => ({...row, _rowKey: String(index)})));
        } catch (error) {
            void message.error(ErrorMessage(error, '订单工序进度加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, orderCode, orgId, message]);

    useEffect(() => {
        void reload();
    }, [reload]);

    const guide = useMemo(() => ({summary: '订单工序进度查询：BI 报表 104110，按订单号查看工序进度'}), []);

    return (
        <PlanLoadReadOnlyDialog
            open={open}
            view={view}
            dialogId="biOrderProgress"
            title="订单工序进度查询"
            columns={columns}
            rows={rows}
            loading={loading}
            onClose={onClose}
            guide={guide}
        />
    );
}
