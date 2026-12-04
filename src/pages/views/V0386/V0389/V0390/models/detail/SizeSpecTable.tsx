import {forwardRef, useCallback, useImperativeHandle, useMemo, useRef} from 'react';
import type {AppColumnDef} from '@/components/grid-table';
import {ANTD_INPUT_EDITOR} from '@/components/grid-table/editors/register';
import {usePageI18n} from '@/i18n/context';
import type {SizeSpecRow} from '../../types';
import {EditableDetailTable, type EditableTableApi} from './EditableDetailTable';
import {createSizeSpecRow} from './rows';

/** 尺寸规格表对外只暴露这一种行对象，桥与表单不再用通用 Record */
export type SizeSpecTableApi = EditableTableApi<SizeSpecRow>;

type Props = {
    value: SizeSpecRow[];
    onChange: (rows: SizeSpecRow[]) => void;
    onDelete: (row: SizeSpecRow) => Promise<boolean>;
    editable?: boolean;
};

/** 可编辑列；序号由表格按行序生成，不在这里 */
const FIELDS = [
    'SpecID',
    'SpecName',
    'HotDownSize',
    'DyeBackSize',
    'CompSize',
    'Memo',
    'EndProduct',
    'Allowance',
] as const satisfies ReadonlyArray<keyof SizeSpecRow & string>;

/** 尺寸表的编辑器集中在这里，后续换哪个格子都不会影响 BOM 表 */
const EDITORS = Object.fromEntries(FIELDS.map((field) => [field, ANTD_INPUT_EDITOR]));

/**
 * 织造工艺详情里的「尺寸规格」表。
 *
 * 与 BOM 表共用底层表格交互，但列、可编辑字段、编辑器和对外 API 都独立，
 * 以后两张表的桥读写规则不同也不会互相牵连。
 */
export const SizeSpecTable = forwardRef<SizeSpecTableApi, Props>(function SizeSpecTable(
    {value, onChange, onDelete, editable = true},
    ref,
) {
    const {t} = usePageI18n();
    const tableRef = useRef<SizeSpecTableApi | null>(null);

    useImperativeHandle(ref, () => ({
        getRows: () => tableRef.current?.getRows() ?? [],
        addRow: (values, afterRowId) => tableRef.current?.addRow(values, afterRowId) ?? '',
        updateRow: (rowId, patch) => tableRef.current?.updateRow(rowId, patch) ?? false,
        applyRow: (rowId, fields) => tableRef.current?.applyRow(rowId, fields) ?? false,
        removeRow: (rowId) => tableRef.current?.removeRow(rowId) ?? Promise.resolve(false),
        setRows: (rows) => tableRef.current?.setRows(rows),
    }), []);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'SortNo', title: t('序号'), maxWidth: 50, dataType: 'int'},
        {field: 'SpecID', title: t('部位编码'), maxWidth: 110},
        {field: 'SpecName', title: t('部位名称'), maxWidth: 130},
        {field: 'HotDownSize', title: t('热下机'), maxWidth: 100},
        {field: 'DyeBackSize', title: t('回染尺寸'), maxWidth: 100},
        {field: 'CompSize', title: t('定型尺寸'), maxWidth: 100},
        {field: 'Memo', title: t('备注'), width: 180, fillRemaining: true},
        {field: 'EndProduct', title: t('成品尺寸'), maxWidth: 100},
        {field: 'Allowance', title: t('公差'), maxWidth: 100},
    ], [t]);

    const createRow = useCallback((key: string) => createSizeSpecRow(key), []);

    return (
        <EditableDetailTable
            ref={tableRef}
            value={value}
            fields={FIELDS}
            columns={columns}
            editors={EDITORS}
            onChange={onChange}
            onDelete={onDelete}
            createRow={createRow}
            editable={editable}
            flush
        />
    );
});
