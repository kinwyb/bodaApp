import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef} from 'react';
import {EditableTable, type EditableTableApi} from '@/components/editable-table';
import type {AppColumnDef} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import {createOtherRow} from '../rows';
import {ANTD_NUMBER_EDITOR, BLANK_FIELDS, ensureQuotationEditors, OTHER_EDITOR, summaryOf} from '../tableSupport';
import type {OtherRow} from '../types';

/** 其他费用表对外只暴露这一种行对象 */
export type OtherCostTableApi = EditableTableApi<OtherRow>;

type Props = {
    value: OtherRow[];
    onChange: (rows: OtherRow[]) => void;
    editable?: boolean;
};

const FIELDS = ['CostName', 'Cost', 'Memo'] as const satisfies ReadonlyArray<keyof OtherRow & string>;
const SUM_FIELDS = ['Cost'] as const;

/**
 * 其他费用表。
 *
 * 项目从固定候选里选（预蒸定型 / 经费运费 / 测试费 / 验货费 / 其他），金额与备注手填。
 */
export const OtherCostTable = forwardRef<OtherCostTableApi, Props>(function OtherCostTable(
    {value, onChange, editable = true},
    ref,
) {
    const tableRef = useRef<OtherCostTableApi | null>(null);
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
        {field: 'SortNo', title: '序号', maxWidth: 40},
        {field: 'CostName', title: '其他项目', width: 260},
        {field: 'Cost', title: '金额', maxWidth: 140, style: {textAlign: 'right'}},
        {field: 'Memo', title: '备注', width: 220, fillRemaining: true},
    ], []);

    const editors = useMemo<Record<string, string | true>>(() => ({
        CostName: OTHER_EDITOR,
        Cost: ANTD_NUMBER_EDITOR,
    }), []);

    const createRow = useCallback((key: string) => createOtherRow(key), []);

    /** 金额是字符串字段，数字编辑器回传 number，落回行里统一成文本 */
    const handleChange = useCallback((rows: OtherRow[]) => {
        rows.forEach((row) => {
            const text = toStringOrEmpty(row.Cost).trim();
            row.Cost = text && Number.isFinite(Number(text)) ? String(Number(text)) : text;
        });
        onChange(rows);
    }, [onChange]);

    const summary = useMemo(
        () => summaryOf(value as unknown as Array<Record<string, unknown>>, SUM_FIELDS, 'SortNo', t('小计')),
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
            blankFields={BLANK_FIELDS.OtherCost}
            editable={editable}
            autoAppendBlank
            summary={summary}
            growWithRows
        />
    );
});
