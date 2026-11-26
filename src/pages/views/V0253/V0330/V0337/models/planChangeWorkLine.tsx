import {useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Modal, Select, Space, Typography} from 'antd';
import {GridTable, type GridTableApi} from '@/components/grid-table';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import type {UIDialogHost} from '@/pages/agent/ui-bridge';
import {usePageI18n} from '@/i18n/context';
import {PLAN_LIST_COLUMNS} from '../columns';
import {calcPlanTimes, sortPlansForLine} from '../planUtils';
import type {AutoPlanRow, AutoPlanWorkLine} from '../types';
import {
    createPlanChangeWorkLineBridge,
    type PlanChangeWorkLineBridgeContext,
} from './planChangeWorkLineBridge';

export type PlanChangeWorkLineModalProps = {
    open: boolean;
    view: string;
    plan: AutoPlanRow | null;
    sourceLine: AutoPlanWorkLine | null;
    workLines: AutoPlanWorkLine[];
    allRows: AutoPlanRow[];
    skipSunday: boolean;
    beginTime: string;
    onApply: (rows: AutoPlanRow[]) => void;
    onClose: () => void;
};

export function PlanChangeWorkLineModal({
    open,
    view,
    plan,
    sourceLine,
    workLines,
    allRows,
    skipSunday,
    beginTime,
    onApply,
    onClose,
}: PlanChangeWorkLineModalProps): React.ReactElement {
    const {message} = App.useApp();
    const {t} = usePageI18n(view);
    const tableRef = useRef<GridTableApi | null>(null);
    const [targetLineID, setTargetLineID] = useState('');
    const [targetRows, setTargetRows] = useState<AutoPlanRow[]>([]);
    const [selectedRowID, setSelectedRowID] = useState('');

    const targetLines = useMemo(
        () => workLines.filter((line) => String(line.ID ?? '') !== String(sourceLine?.ID ?? '')),
        [workLines, sourceLine],
    );

    useEffect(() => {
        if (!open) return;
        setTargetLineID('');
        setTargetRows([]);
        setSelectedRowID('');
    }, [open, plan?.ID]);

    const chooseTarget = (lineID: string) => {
        setTargetLineID(lineID);
        setSelectedRowID('');
        if (!lineID) {
            setTargetRows([]);
            return;
        }
        const rows = sortPlansForLine(allRows.filter((row) => String(row.WorkLineID ?? '') === lineID));
        setTargetRows(rows);
    };

    const submit = async () => {
        if (!plan || !sourceLine) throw new Error(t('缺少待调整计划或原产线'));
        const targetLine = workLines.find((line) => String(line.ID ?? '') === targetLineID);
        if (!targetLine) throw new Error(t('请选择目标产线'));
        const insertIndex = selectedRowID
            ? Math.max(0, targetRows.findIndex((row) => String(row.ID ?? '') === selectedRowID))
            : 0;
        const moved: AutoPlanRow = {...plan, WorkLineID: targetLineID, RowNo: insertIndex + 1};
        const nextTarget = targetRows.slice();
        nextTarget.splice(insertIndex, 0, moved);
        const sourcePlans = sortPlansForLine(
            allRows.filter((row) =>
                String(row.WorkLineID ?? '') === String(sourceLine.ID ?? '') &&
                String(row.ID ?? '') !== String(plan.ID ?? ''),
            ),
        );
        const recalculatedSource = calcPlanTimes(
            sourceLine.StartTime ?? 0,
            sourcePlans,
            skipSunday,
            beginTime,
        );
        const recalculatedTarget = calcPlanTimes(
            targetLine.StartTime ?? 0,
            nextTarget,
            skipSunday,
            beginTime,
        ).map((row, index) => ({...row, RowNo: index + 1}));
        onApply([...recalculatedSource, ...recalculatedTarget]);
        void message.success(t('计划产线已更换'));
        onClose();
    };

    const bridgeContext = useMemo<PlanChangeWorkLineBridgeContext>(() => ({
        plan,
        sourceLine,
        targetLineID,
        targetLines,
        targetRows,
        selectedRowID,
        readTable: () => tableRef.current,
        setTargetLineID: chooseTarget,
        submit,
        close: onClose,
    }), [plan, sourceLine, targetLineID, targetLines, targetRows, selectedRowID, skipSunday, beginTime, allRows, onClose]);
    const bridge = useMemo<UIDialogHost>(
        () => createPlanChangeWorkLineBridge(() => bridgeContext),
        [bridgeContext],
    );
    useUIBridgeDialog(view, bridge, open);

    const canSubmit = !!targetLineID && (targetRows.length === 0 || !!selectedRowID);

    return (
        <Modal
            open={open}
            title={t('修改计划产线')}
            width={980}
            footer={null}
            destroyOnHidden
            onCancel={onClose}
        >
            <Space style={{marginBottom: 10}} wrap>
                <Typography.Text>{t('目标产线')}</Typography.Text>
                <Select
                    value={targetLineID || undefined}
                    placeholder={t('请选择')}
                    style={{width: 220}}
                    options={[
                        {value: '', label: t('无')},
                        ...targetLines.map((line) => ({
                            value: String(line.ID ?? ''),
                            label: String(line.Name ?? ''),
                        })),
                    ]}
                    onChange={chooseTarget}
                />
                <Typography.Text type="secondary">
                    {targetRows.length > 0 ? t('请选中计划插入位置') : t('目标产线无计划，可直接确认')}
                </Typography.Text>
            </Space>
            <div style={{height: 430}}>
                <GridTable
                    ref={tableRef}
                    columns={PLAN_LIST_COLUMNS}
                    records={targetRows as unknown as Array<Record<string, unknown>>}
                    rowKey="ID"
                    emptyTip={t('没有任何记录')}
                    onSelectedChange={(info) => {
                        setSelectedRowID(info.record ? String(info.record.ID ?? '') : '');
                    }}
                />
            </div>
            <Space style={{display: 'flex', justifyContent: 'flex-end', marginTop: 12}}>
                <Button onClick={onClose}>{t('取消')}</Button>
                <Button type="primary" disabled={!canSubmit} onClick={() => void submit()}>
                    {t('确认')}
                </Button>
            </Space>
        </Modal>
    );
}
