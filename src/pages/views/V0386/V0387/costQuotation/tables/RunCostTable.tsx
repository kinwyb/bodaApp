import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef} from 'react';
import {EditableTable, type EditableTableApi} from '@/components/editable-table';
import type {AppColumnDef} from '@/components/grid-table';
import {toStringOrEmpty} from '@/utils';
import {formatCost} from '../constants';
import {manufactureCostOf} from '../costMath';
import {createRunRow} from '../rows';
import {ANTD_NUMBER_EDITOR, ensureQuotationEditors} from '../tableSupport';
import type {RunRow} from '../types';

/** 制造费用表（单行）对外暴露的 API */
export type RunCostTableApi = EditableTableApi<RunRow>;

type Props = {
    value: RunRow;
    onChange: (row: RunRow) => void;
    editable?: boolean;
};

/** 只有「小计」与备注可改，其余由织造机型和难度系数算出来 */
const FIELDS = ['Sum', 'Memo'] as const satisfies ReadonlyArray<keyof RunRow & string>;

/**
 * 制造费用表（整单只有一行）。
 *
 * 折旧 / 机物料 / 水电 / 利用率 / 每天产量由后端带出来，界面只放开「小计」；
 * 制造成本 = 小计 / 每天产量 × 1.02。
 */
export const RunCostTable = forwardRef<RunCostTableApi, Props>(function RunCostTable(
    {value, onChange, editable = true},
    ref,
) {
    const tableRef = useRef<RunCostTableApi | null>(null);

    useEffect(() => {
        ensureQuotationEditors();
    }, []);

    useImperativeHandle(ref, () => ({
        getRows: () => tableRef.current?.getRows() ?? [value],
        addRow: () => '',
        updateRow: (rowId, patch) => tableRef.current?.updateRow(rowId, patch) ?? false,
        applyRow: (rowId, fields) => tableRef.current?.applyRow(rowId, fields) ?? false,
        removeRow: async () => false,
        setRows: (rows) => tableRef.current?.setRows(rows),
    }));

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'ZJ', title: '折旧', width: 110, style: {textAlign: 'right'}},
        {field: 'Machine', title: '机物料', width: 110, style: {textAlign: 'right'}},
        {field: 'WatherPower', title: '水电', width: 110, style: {textAlign: 'right'}},
        {field: 'LYRate', title: '利用率', width: 100, style: {textAlign: 'right'}},
        {field: 'Sum', title: '小计', width: 130, style: {textAlign: 'right'}},
        {field: 'DayNum', title: '每天产量', width: 110, style: {textAlign: 'right'}},
        {
            field: 'Cost',
            title: '制造成本X1.02',
            width: 150,
            style: {textAlign: 'right'},
            fieldFormat: (record) => formatCost(manufactureCostOf(record as RunRow)),
        },
        {field: 'Memo', title: '备注', width: 220, fillRemaining: true},
    ], []);

    const editors = useMemo<Record<string, string | true>>(() => ({
        Sum: ANTD_NUMBER_EDITOR,
    }), []);

    const createRow = useCallback((key: string) => createRunRow(key), []);
    /** 单行表也要给表格一个稳定数组：每次渲染新建 [value] 会让表格反复 setRecords */
    const single = useMemo(() => [value], [value]);

    const handleChange = useCallback((rows: RunRow[]) => {
        const row = rows[0];
        if (!row) return;
        const text = toStringOrEmpty(row.Sum).trim();
        row.Sum = text && Number.isFinite(Number(text)) ? String(Number(text)) : text;
        onChange({...row});
    }, [onChange]);

    return (
        <EditableTable
            ref={tableRef}
            value={single}
            fields={FIELDS}
            columns={columns}
            editors={editors}
            onChange={handleChange}
            onDelete={async () => false}
            createRow={createRow}
            editable={editable}
            canAddRemove={false}
            growWithRows
        />
    );
});
