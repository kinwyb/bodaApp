import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Button, Modal, Space} from 'antd';
import {ErrorMessage} from '@/api/request';
import {FilterTable} from '@/components/grid-table';
import {
    createDialogRowsBridge,
    toUIColumns,
    useUIBridgeDialog,
    type DialogRowsBridgeContext,
} from '@/pages/agent/ui-bridge';
import {
    loadPlanLoadExtraCompleteRows,
    savePlanLoadExtraComplete,
    type PlanLoadExtraCompleteRow,
} from '@/services/planLoad';
import {toNumberOrZero} from '@/utils';
import {EXTRA_COMPLETE_COLUMNS} from '../columns';

export type PlanLoadExtraCompleteModalProps = {
    open: boolean;
    view: string;
    projectCode: string;
    planType: number;
    planOrgId: string;
    onClose: () => void;
};

function normalizeRows(rows: Array<Record<string, unknown>>): PlanLoadExtraCompleteRow[] {
    return rows.map((row) => {
        const planQty = toNumberOrZero(row.PlanQty);
        const qty = toNumberOrZero(row.Qty);
        return {
            ...row,
            PlanQty: planQty,
            Qty: qty,
            WaitPlanQty: planQty - qty,
        } as PlanLoadExtraCompleteRow;
    });
}

export function PlanLoadExtraCompleteModal({
    open,
    view,
    projectCode,
    planType,
    planOrgId,
    onClose,
}: PlanLoadExtraCompleteModalProps): React.ReactElement {
    const {message} = App.useApp();
    const [rows, setRows] = useState<PlanLoadExtraCompleteRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const reload = useCallback(async () => {
        if (!open || !projectCode) {
            return;
        }
        setLoading(true);
        try {
            setRows(await loadPlanLoadExtraCompleteRows(projectCode, planType, planOrgId));
        } catch (error) {
            void message.error(ErrorMessage(error, '产量抵扣数据加载失败'));
        } finally {
            setLoading(false);
        }
    }, [open, projectCode, planType, planOrgId, message]);

    useEffect(() => {
        void reload();
    }, [reload]);

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        setSaving(true);
        try {
            const payload = rows.map((row) => {
                const planQty = toNumberOrZero(row.PlanQty);
                const qty = Math.max(0, Math.min(toNumberOrZero(row.Qty), planQty));
                return {...row, Qty: qty};
            }).filter((row) => toNumberOrZero(row.Qty) > 0);
            await savePlanLoadExtraComplete(payload);
            void message.success('保存成功');
            return {ok: true, message: '保存成功'};
        } catch (error) {
            const text = ErrorMessage(error, '保存失败');
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [rows, message]);

    const bridgeContext = useMemo<DialogRowsBridgeContext>(() => ({
        id: 'planLoadExtraComplete',
        title: `产量抵扣 - ${projectCode}`,
        columns: toUIColumns(EXTRA_COMPLETE_COLUMNS),
        rowKey: '_rowKey',
        getRows: () => rows,
        setRows: (next) => setRows(normalizeRows(next)),
        lockReason: () => (loading ? '数据加载中' : saving ? '正在保存' : null),
        submit,
        close: onClose,
        guide: {
            summary: '产量抵扣：给指定订单的物料 / 颜色 / 尺码填写额外完成数',
            steps: [
                '用 items.get 读取明细；rowId 是 _rowKey',
                '用 items.update 改 Qty（额外完成数）；超过原计划总数会被截到原计划总数',
                '保存时只提交 Qty > 0 的行',
            ],
            cautions: ['Qty 不能为负；保存只作用于当前订单'],
        },
        ready: () => !loading,
    }), [projectCode, rows, loading, saving, submit, onClose]);
    const bridge = useMemo(() => createDialogRowsBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={`产量抵扣 - ${projectCode}`}
            width={900}
            destroyOnHidden
            onCancel={onClose}
            footer={(
                <Space>
                    <Button onClick={onClose}>取消</Button>
                    <Button type="primary" loading={saving} onClick={() => void submit()}>保存</Button>
                </Space>
            )}
        >
            <div style={{height: '50vh', display: 'flex', flexDirection: 'column'}}>
                <FilterTable
                    columns={EXTRA_COMPLETE_COLUMNS}
                    records={rows}
                    rowKey="_rowKey"
                    loading={loading}
                    showPagination={false}
                    editableFields={{Qty: true}}
                    onCellValueChange={(info) => {
                        if (info.field !== 'Qty' || !info.record) return;
                        const key = String(info.record._rowKey ?? '');
                        const qty = toNumberOrZero(info.value);
                        setRows((current) => current.map((row) => (
                            String(row._rowKey) === key
                                ? {...row, Qty: qty, WaitPlanQty: toNumberOrZero(row.PlanQty) - qty}
                                : row
                        )));
                    }}
                    emptyTip="暂无产量抵扣数据"
                />
            </div>
        </Modal>
    );
}
