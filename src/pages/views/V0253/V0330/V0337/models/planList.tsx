import {useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Modal, Space, Typography} from 'antd';
import {ArrowDownOutlined, ArrowUpOutlined} from '@ant-design/icons';
import {GridTable, type GridTableApi} from '@/components/grid-table';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {usePageI18n} from '@/i18n/context';
import {calcPlanTimes, sortPlansForLine} from '../planUtils';
import {PLAN_LIST_COLUMNS} from '../columns';
import type {AutoPlanRow, AutoPlanWorkLine} from '../types';
import {createPlanListBridge, type PlanListBridgeContext, planRowId} from './planListBridge';

export type PlanListModalProps = {
    open: boolean;
    view: string;
    rows: AutoPlanRow[];
    workLine: AutoPlanWorkLine;
    skipSunday: boolean;
    beginTime: string;
    onApply: (rows: AutoPlanRow[]) => void;
    onClose: () => void;
};

export function PlanListModal({
    open,
    view,
    rows,
    workLine,
    skipSunday,
    beginTime,
    onApply,
    onClose,
}: PlanListModalProps): React.ReactElement {
    const {message} = App.useApp();
    const {t} = usePageI18n(view);
    const tableRef = useRef<GridTableApi | null>(null);
    const [items, setItems] = useState<AutoPlanRow[]>(() => sortPlansForLine(rows));
    const [selectedRowID, setSelectedRowID] = useState('');

    useEffect(() => {
        if (!open) return;
        setItems(sortPlansForLine(rows));
        setSelectedRowID('');
    }, [open, rows]);

    const moveRow = (rowID: string, direction: -1 | 1) => {
        setItems((current) => {
            const index = current.findIndex((row) => planRowId(row) === rowID);
            const target = index + direction;
            if (index < 0 || target < 0 || target >= current.length) return current;
            const next = current.slice();
            [next[index], next[target]] = [next[target], next[index]];
            return next.map((row, nextIndex) => ({...row, RowNo: nextIndex + 1}));
        });
    };

    const submit = async () => {
        const next = calcPlanTimes(workLine.StartTime ?? 0, items, skipSunday, beginTime);
        onApply(next);
        void message.success(t('计划顺序已应用'));
        onClose();
    };

    const bridgeContext = useMemo<PlanListBridgeContext>(() => ({
        view,
        rows: items,
        title: `${t('计划列表')} - ${workLine.Name ?? ''}`,
        selectedRowID,
        readTable: () => tableRef.current,
        moveRow,
        submit,
        close: onClose,
    }), [view, items, workLine.Name, selectedRowID, skipSunday, beginTime, onClose, t]);
    const bridge = useMemo(() => createPlanListBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    const selectedIndex = items.findIndex((row) => planRowId(row) === selectedRowID);

    return (
        <Modal
            open={open}
            title={`${t('计划列表')} - ${workLine.Name ?? ''}`}
            width={980}
            footer={null}
            destroyOnHidden
            onCancel={onClose}
        >
            <Space style={{marginBottom: 10}}>
                <Button
                    icon={<ArrowUpOutlined/>}
                    disabled={selectedIndex <= 0}
                    onClick={() => moveRow(selectedRowID, -1)}
                >
                    {t('上移')}
                </Button>
                <Button
                    icon={<ArrowDownOutlined/>}
                    disabled={selectedIndex < 0 || selectedIndex >= items.length - 1}
                    onClick={() => moveRow(selectedRowID, 1)}
                >
                    {t('下移')}
                </Button>
                <Typography.Text type="secondary">{t('选中一行后用上移 / 下移调整计划顺序')}</Typography.Text>
            </Space>
            <div style={{height: 430}}>
                <GridTable
                    ref={tableRef}
                    columns={PLAN_LIST_COLUMNS}
                    records={items as unknown as Array<Record<string, unknown>>}
                    rowKey="ID"
                    emptyTip={t('没有任何记录')}
                    onSelectedChange={(info) => {
                        setSelectedRowID(info.record ? String(info.record.ID ?? '') : '');
                    }}
                />
            </div>
            <Space style={{display: 'flex', justifyContent: 'flex-end', marginTop: 12}}>
                <Button onClick={onClose}>{t('取消')}</Button>
                <Button type="primary" onClick={() => void submit()}>{t('应用')}</Button>
            </Space>
        </Modal>
    );
}
