import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef} from 'react';
import {EditableTable, type EditableTableApi} from '@/components/editable-table';
import type {AppColumnDef} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import {formatCost} from '../constants';
import {dyeCostOf} from '../costMath';
import {createDyeRow} from '../rows';
import {ANTD_NUMBER_EDITOR, BLANK_FIELDS, DYE_EDITOR, ensureQuotationEditors, isSummaryRecord, summaryOf} from '../tableSupport';
import type {DyeRow} from '../types';

/** 染色成本表对外只暴露这一种行对象 */
export type DyeCostTableApi = EditableTableApi<DyeRow>;

type Props = {
    value: DyeRow[];
    onChange: (rows: DyeRow[]) => void;
    /** 表单上的下机克重（已转成文本，空值保持空）：染色克重只读，始终跟它一致 */
    weight: string;
    editable?: boolean;
};

const FIELDS = ['DyeName', 'Color', 'Price', 'Sunhao', 'Memo'] as const satisfies ReadonlyArray<keyof DyeRow & string>;

const SUM_FIELDS = ['Weight', 'Cost'] as const;

/** 接口这几列是字符串，数字编辑器回传 number，落回行里统一成文本 */
const toNumericText = (value: unknown): string => {
    const text = toStringOrEmpty(value).trim();
    if (!text) return '';
    const number = Number(text);
    return Number.isFinite(number) ? String(number) : text;
};

/**
 * 染色成本表。
 *
 * 「染色处理」格子里给出染色项目下拉，选中后按旧站弹窗的行为带出颜色与单价；
 * 克重取整单的下机克重（只读），染色成本 = 单价 × 克重 × (1 + 损耗%) / 1000。
 */
export const DyeCostTable = forwardRef<DyeCostTableApi, Props>(function DyeCostTable(
    {value, onChange, weight, editable = true},
    ref,
) {
    const tableRef = useRef<DyeCostTableApi | null>(null);
    const {t} = usePageI18n();

    useEffect(() => {
        ensureQuotationEditors();
    }, []);

    useImperativeHandle(ref, () => ({
        getRows: () => tableRef.current?.getRows() ?? [],
        addRow: (values, afterRowId) => tableRef.current?.addRow(values, afterRowId) ?? '',
        updateRow: (rowId, patch) => tableRef.current?.updateRow(rowId, patch) ?? false,
        applyRow: (rowId, fields) => tableRef.current?.applyRow(rowId, fields) ?? false,
        removeRow: (rowId) => tableRef.current?.removeRow(rowId) ?? Promise.resolve(false),
        setRows: (rows) => tableRef.current?.setRows(rows),
    }));

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'SortNo', title: '序号', width: 44},
        {field: 'DyeName', title: '染色处理', width: 150},
        {field: 'Color', title: '颜色', width: 100},
        {field: 'Price', title: '单价', width: 90, style: {textAlign: 'right'}},
        {field: 'Weight', title: '克重(g)', width: 90, style: {textAlign: 'right'}},
        {field: 'Sunhao', title: '损耗(%)', width: 80, style: {textAlign: 'right'}},
        {
            field: 'Cost',
            title: '染色成本',
            width: 100,
            style: {textAlign: 'right'},
            fieldFormat: (record) => (isSummaryRecord(record)
                ? formatCost((record as DyeRow).Cost)
                : formatCost(dyeCostOf(record as DyeRow))),
        },
        {field: 'Memo', title: '备注', width: 160, fillRemaining: true},
    ], []);

    const editors = useMemo<Record<string, string | true>>(() => ({
        DyeName: DYE_EDITOR,
        Price: ANTD_NUMBER_EDITOR,
        Sunhao: ANTD_NUMBER_EDITOR,
    }), []);

    const createRow = useCallback((key: string) => ({...createDyeRow(key), Weight: weight}), [weight]);

    const handleChange = useCallback((rows: DyeRow[]) => {
        rows.forEach((row) => {
            row.Price = toNumericText(row.Price);
            row.Sunhao = toNumericText(row.Sunhao);
        });
        onChange(rows);
    }, [onChange]);

    /** 小计按「界面上看到的染色成本」求和（行里的 Cost 不存计算值） */
    const summary = useMemo(
        () => summaryOf(
            value.map((row) => ({...row, Cost: dyeCostOf(row)})) as unknown as Array<Record<string, unknown>>,
            SUM_FIELDS,
            'SortNo',
            t('小计'),
        ),
        [t, value],
    );

    return (
        <EditableTable
            ref={tableRef}
            value={value}
            fields={FIELDS}
            columns={columns}
            editors={editors}
            onChange={handleChange}
            onDelete={async () => true}
            createRow={createRow}
            identityFields={['CostValueID']}
            blankFields={BLANK_FIELDS.DyeCost}
            editable={editable}
            autoAppendBlank
            summary={summary}
            growWithRows
        />
    );
});
