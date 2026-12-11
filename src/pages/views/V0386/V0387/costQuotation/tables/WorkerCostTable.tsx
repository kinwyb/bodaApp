import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef} from 'react';
import {EditableTable, type EditableTableApi} from '@/components/editable-table';
import type {AppColumnDef} from '@/components/grid-table';
import {toStringOrEmpty} from '@/utils';
import {formatCost} from '../constants';
import {laborCostOf} from '../costMath';
import {createWorkerRow} from '../rows';
import {ANTD_NUMBER_EDITOR, ensureQuotationEditors, RATE_EDITOR, SEW_POWER_EDITOR} from '../tableSupport';
import type {WorkerRow} from '../types';

/** 工序工资表（单行）对外暴露的 API */
export type WorkerCostTableApi = EditableTableApi<WorkerRow>;

type Props = {
    value: WorkerRow;
    onChange: (row: WorkerRow) => void;
    editable?: boolean;
};

const FIELDS = [
    'Knit',
    'SewPower',
    'Sew',
    'Pack',
    'Check',
    'Manage',
    'Loss',
    'Memo',
] as const satisfies ReadonlyArray<keyof WorkerRow & string>;

/**
 * 工序工资表（整单只有一行）。
 *
 * 旧站的「缝制」列：来源打样单有缝制原价时是算出来的（原价 × 倍率），自制报价可手填，
 * 所以这一列的可编辑性跟着行里有没有 `SrcSew` 走；列标题也把算式显示出来。
 */
export const WorkerCostTable = forwardRef<WorkerCostTableApi, Props>(function WorkerCostTable(
    {value, onChange, editable = true},
    ref,
) {
    const tableRef = useRef<WorkerCostTableApi | null>(null);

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

    const sewLabel = useMemo(() => {
        const src = toStringOrEmpty(value.SrcSew);
        const power = toStringOrEmpty(value.SewPower);
        return src ? `缝制 ${src}*${power || '?'}` : '缝制';
    }, [value.SewPower, value.SrcSew]);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'Knit', title: '织造', width: 150, style: {textAlign: 'right'}},
        {field: 'SewPower', title: '缝制倍率', maxWidth: 110},
        {field: 'Sew', title: sewLabel, width: 150, style: {textAlign: 'right'}},
        {field: 'Pack', title: '包装', width: 120, style: {textAlign: 'right'}},
        {field: 'Check', title: '检验', width: 110},
        {field: 'Manage', title: '生产管理费', width: 120},
        {field: 'Loss', title: '损耗%', maxWidth: 90, style: {textAlign: 'right'}},
        {
            field: 'Cost',
            title: '工资成本',
            width: 130,
            style: {textAlign: 'right'},
            fieldFormat: (record) => formatCost(laborCostOf(record as WorkerRow)),
        },
        {field: 'Memo', title: '备注', width: 220, fillRemaining: true},
    ], [sewLabel]);

    const editors = useMemo<Record<string, string | true>>(() => ({
        Knit: ANTD_NUMBER_EDITOR,
        SewPower: SEW_POWER_EDITOR,
        Sew: ANTD_NUMBER_EDITOR,
        Pack: ANTD_NUMBER_EDITOR,
        Check: RATE_EDITOR,
        Manage: RATE_EDITOR,
        Loss: ANTD_NUMBER_EDITOR,
    }), []);

    const createRow = useCallback((key: string) => createWorkerRow(key), []);
    /** 单行表也要给表格一个稳定数组：每次渲染新建 [value] 会让表格反复 setRecords */
    const single = useMemo(() => [value], [value]);

    /** 接口这些列都是字符串，数字编辑器回传 number，落回行里统一成文本 */
    const handleChange = useCallback((rows: WorkerRow[]) => {
        const row = rows[0];
        if (!row) return;
        (['Knit', 'Sew', 'Pack', 'Loss'] as const).forEach((field) => {
            const text = toStringOrEmpty(row[field]).trim();
            row[field] = text && Number.isFinite(Number(text)) ? String(Number(text)) : text;
        });
        // 换一个对象引用：父级是单值 state，原地改会让它判不出变化、算出来的工资成本不刷新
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
