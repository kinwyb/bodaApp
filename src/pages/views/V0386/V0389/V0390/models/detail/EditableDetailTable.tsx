import React, {useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {Button} from 'antd';
import {DeleteOutlined} from '@ant-design/icons';
import {
    type AppColumnDef,
    GridTable,
    type GridTableCellValueChangeInfo,
    type GridTableMenuConfig,
    type GridTableSelectedRowChangeInfo,
} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {stripRowIdentity} from './rowIdentity';

/** 明细行：__key 是本表内部的稳定行号，提交时会被剥掉 */
export type DetailRow = Record<string, unknown> & { __key: string };

export type EditableTableApi = {
    /** 提交用：过滤掉末尾空白行 */
    getRows: () => DetailRow[];
    addRow: (values?: Record<string, unknown>) => string;
    setRows: (rows: DetailRow[]) => void;
};

type Props = {
    value: DetailRow[];
    /** 允许编辑的字段（列定义里其它列只读） */
    fields: readonly string[];
    columns: AppColumnDef[];
    onChange: (rows: DetailRow[]) => void;
    /** 删除前先问父级：由父级按本表的主键字段调后端，返回 false 表示失败、不删本地行 */
    onDelete: (row: DetailRow) => Promise<boolean>;
    /** 只读态：不给编辑单元格，也不显示删除按钮 */
    editable?: boolean;
    /** 贴边模式：父卡片 body padding 已去掉时，按钮行自己留内边距，表格贴边框 */
    flush?: boolean;
    height?: number;
};

const ROW_HEIGHT = 28;
const HEADER_HEIGHT = 32;
const MAX_HEIGHT = 320;
/** 两张明细表的序号列：由表格按当前行序重排，不给用户手改 */
const SEQUENCE_FIELD = 'SortNo';

const heightFor = (count: number) => Math.min(MAX_HEIGHT, HEADER_HEIGHT + Math.max(count, 1) * ROW_HEIGHT + 2);

/**
 * 织造工艺详情里的两张可编辑明细表（尺寸规格 / BOM）。
 *
 * 都用项目的 GridTable（canvas），不能在单元格里放 antd 控件：编辑走 `editableFields`
 * + `onCellValueChange`，删除走表格右上角的按钮（删当前选中行），右键可复制 / 插入 /
 * 上移 / 下移。序号列由表格按当前行序重排，不给手改。末尾空白行仍由父级的
 * `ensureTail` 维护（父级 hasContent 忽略序号），这里展示时补上序号，用户直接点它输入即可。
 */
export const EditableDetailTable = React.forwardRef<EditableTableApi, Props>(function EditableDetailTable(
    {value, fields, columns, onChange, onDelete, editable = true, flush = false, height},
    ref,
) {
    const {t} = usePageI18n();
    const seed = useRef(value.length);
    /** 当前点选的行：右上角「删除」按钮按它删，不依赖表格行号 */
    const [selectedKey, setSelectedKey] = useState('');
    /** 删除请求在途：按钮转圈并禁止重复点 */
    const [deletingKey, setDeletingKey] = useState('');

    /** 序号跟着行序走：任何结构变化后都重排，末尾空白行也带上序号 */
    const renumber = useCallback((source: DetailRow[]): DetailRow[] =>
        source.map((row, index) => ({...row, [SEQUENCE_FIELD]: index + 1})), []);

    /** 算空行时忽略序号，否则自动补的序号会让空白行被当成真实数据 */
    const contentFields = useMemo(
        () => fields.filter((field) => field !== SEQUENCE_FIELD),
        [fields],
    );
    const isBlank = useCallback((row: DetailRow) =>
        contentFields.every((field) => !String(row[field] ?? '').trim()), [contentFields]);

    /** 传给表格的行统一带序号；父级 state 仍只存没有实质内容的空白行 */
    const rows = useMemo(() => renumber(value), [renumber, value]);
    /** 等后端删除期间用户可能又改了别的单元格：用最新行表做本地删除，别把新改动冲掉 */
    const rowsRef = useRef(rows);
    useEffect(() => {
        rowsRef.current = rows;
    }, [rows]);
    /** 最后一条真实数据（末尾空白行不算），用来决定「下移」是否可用 */
    const lastDataIndex = useMemo(
        () => rows.reduce((last, row, index) => (isBlank(row) ? last : index), -1),
        [isBlank, rows],
    );

    const addRow = useCallback((values?: Record<string, unknown>) => {
        seed.current += 1;
        const row: DetailRow = {__key: `r${seed.current}`, ...(values ?? {})};
        const next = [...rows];
        next.splice(lastDataIndex + 1, 0, row);
        onChange(renumber(next));
        return row.__key;
    }, [lastDataIndex, onChange, renumber, rows]);

    const handleCellChange = useCallback(({field, record, value: next}: GridTableCellValueChangeInfo) => {
        const key = String((record as DetailRow | undefined)?.__key ?? '');
        if (!key) return;
        // 保留编辑器给的类型：数字列是 antd 数字编辑器，转 String 会把整数存成字符串
        onChange(rows.map((row) => (row.__key === key ? {...row, [field]: next ?? ''} : row)));
    }, [onChange, rows]);

    const copyRow = useCallback((index: number) => {
        const source = rows[index];
        if (!source || isBlank(source)) return;
        seed.current += 1;
        const next = [...rows];
        // 主键属于来源行：带着它删除会删错单，保存时也可能覆盖来源数据
        next.splice(index + 1, 0, {...stripRowIdentity(source), __key: `r${seed.current}`});
        onChange(renumber(next));
    }, [isBlank, onChange, renumber, rows]);

    const insertRow = useCallback((index: number) => {
        seed.current += 1;
        const next = [...rows];
        next.splice(index + 1, 0, {__key: `r${seed.current}`});
        onChange(renumber(next));
    }, [onChange, renumber, rows]);

    const moveRow = useCallback((index: number, offset: number) => {
        const target = index + offset;
        if (target < 0 || target >= rows.length) return;
        if (isBlank(rows[index]) || isBlank(rows[target])) return;
        const next = [...rows];
        [next[index], next[target]] = [next[target], next[index]];
        onChange(renumber(next));
    }, [isBlank, onChange, renumber, rows]);

    const removeRowByKey = useCallback(async (key: string) => {
        if (deletingKey) return;
        const row = rowsRef.current.find((item) => item.__key === key);
        if (!row) return;
        setDeletingKey(key);
        try {
            const removed = await onDelete(row);
            if (!removed) return;
            onChange(renumber(rowsRef.current.filter((item) => item.__key !== key)));
            setSelectedKey('');
        } finally {
            setDeletingKey('');
        }
    }, [deletingKey, onChange, onDelete, renumber]);

    const handleSelectedChange = useCallback((info: GridTableSelectedRowChangeInfo) => {
        const record = info.isSummaryRow ? null : info.record as DetailRow | undefined;
        setSelectedKey(String(record?.__key ?? ''));
    }, []);

    const canDelete = Boolean(selectedKey && rows.some((row) => row.__key === selectedKey));

    const api: EditableTableApi = {
        getRows: () => rows.filter((row) => !isBlank(row)),
        addRow,
        setRows: (next) => onChange(renumber(next)),
    };
    useImperativeHandle(ref, () => api);

    const editableFields = useMemo(() => {
        const map: Record<string, true> = {};
        contentFields.forEach((field) => {
            map[field] = true;
        });
        return map;
    }, [contentFields]);

    const menu = useMemo<GridTableMenuConfig>(() => ({
        contextMenuItems: (ctx) => {
            if (!editable || !ctx.record || ctx.isSummaryRow) return [];
            const row = ctx.record as DetailRow;
            if (isBlank(row)) return [];
            const index = ctx.rowIndex;
            return [
                ...(index > 0 && !isBlank(rows[index - 1]) ? [{text: t('上移'), menuKey: 'moveUp'}] : []),
                ...(index >= 0 && index < lastDataIndex ? [{text: t('下移'), menuKey: 'moveDown'}] : []),
                {text: t('复制本行'), menuKey: 'copy'},
                {text: t('在下方插入一行'), menuKey: 'insert'},
            ];
        },
        onClick: (info) => {
            if (!editable) return;
            const index = info.rowIndex;
            if (!Number.isInteger(index) || index < 0) return;
            if (info.menuKey === 'moveUp') moveRow(index, -1);
            else if (info.menuKey === 'moveDown') moveRow(index, 1);
            else if (info.menuKey === 'copy') copyRow(index);
            else if (info.menuKey === 'insert') insertRow(index);
        },
    }), [copyRow, editable, insertRow, isBlank, lastDataIndex, moveRow, rows, t]);

    return (
        <div>
            {editable && (
                <div style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    marginBottom: 8,
                    ...(flush ? {padding: '8px 12px 0'} : {}),
                }}>
                    <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined/>}
                        loading={Boolean(deletingKey)}
                        disabled={!canDelete}
                        onClick={() => removeRowByKey(selectedKey)}
                    >
                        {t('删除选中行')}
                    </Button>
                </div>
            )}
            <div style={{height: height ?? heightFor(rows.length)}}>
                <GridTable
                    columns={columns}
                    records={rows as Array<Record<string, unknown>>}
                    rowKey="__key"
                    rowNumber={false}
                    autoFillWidth={true}
                    rowHeight={ROW_HEIGHT}
                    headerRowHeight={HEADER_HEIGHT}
                    editCellTrigger="click"
                    editableFields={editable ? editableFields : undefined}
                    onCellValueChange={handleCellChange}
                    onSelectedChange={handleSelectedChange}
                    menu={editable ? menu : undefined}
                />
            </div>
        </div>
    );
});
