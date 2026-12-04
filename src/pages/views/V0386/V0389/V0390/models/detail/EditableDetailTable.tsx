import React, {useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {Button} from 'antd';
import {DeleteOutlined} from '@ant-design/icons';
import {
    type AppColumnDef,
    GridTable,
    type GridTableCanEditCellHook,
    type GridTableCellValueChangeInfo,
    type GridTableMenuConfig,
    type GridTableSelectedRowChangeInfo,
} from '@/components/grid-table';
import {registerAntdEditors} from '@/components/grid-table/editors/register';
import {usePageI18n} from '@/i18n/context';
import {isBlankFields} from '@/utils';
import {stripRowIdentity} from './rowIdentity';

/** 明细行的最小约束：__key 只在本表内有效，提交时会剥掉 */
export type DetailRowBase = {__key: string};

/** 一张可编辑明细表的命令式 API；具体表用各自的行对象收窄 */
export type EditableTableApi<TRow extends DetailRowBase> = {
    /** 提交 / 桥读取用：过滤掉末尾空白行，保留 rowId（__key） */
    getRows: () => TRow[];
    addRow: (values?: Partial<Omit<TRow, '__key'>>, afterRowId?: string) => string;
    /** 改一行的若干字段；只接受本表 fields 里声明的字段 */
    updateRow: (rowId: string, patch: Partial<Omit<TRow, '__key'>>) => boolean;
    /**
     * 页面内部整行写入：允许写由物料 / 辅助属性 / 供应商带出的隐藏字段。
     *
     * 桥必须先按界面规则解析出完整字段，再把结果交给它；不要把 agent 的原始 values 直传。
     */
    applyRow: (rowId: string, fields: Partial<Omit<TRow, '__key'>>) => boolean;
    removeRow: (rowId: string) => Promise<boolean>;
    setRows: (rows: TRow[]) => void;
};

type Props<TRow extends DetailRowBase> = {
    value: TRow[];
    /** 可编辑字段（列定义里其它列只读）；序号列不要放进来 */
    fields: ReadonlyArray<keyof TRow & string>;
    columns: AppColumnDef[];
    /** 字段 → 编辑器名；不写就用 GridTable 的自动编辑器 */
    editors?: Record<string, string | true>;
    /** 编辑前逐格判断：返回 false 的格子不进编辑态（例如没有物料时的辅助属性） */
    canEditCell?: GridTableCanEditCellHook;
    onChange: (rows: TRow[]) => void;
    /** 删除前先问父级：由父级按本表的主键字段调后端，返回 false 表示失败、不删本地行 */
    onDelete: (row: TRow) => Promise<boolean>;
    /** 新建一行（__key 由本组件生成）；各表在这里补齐自己的所有字段 */
    createRow: (key: string) => TRow;
    /** 只读态：不给编辑单元格，也不显示删除按钮 */
    editable?: boolean;
    /** 贴边模式：父卡片 body padding 已去掉时，按钮行自己留内边距，表格贴边框 */
    flush?: boolean;
    height?: number;
};

const ROW_HEIGHT = 28;
const HEADER_HEIGHT = 32;
const MAX_HEIGHT = 320;
/** 序号列由表格按当前行序重排，不给用户手改 */
const SEQUENCE_FIELD = 'SortNo';

const heightFor = (count: number) => Math.min(MAX_HEIGHT, HEADER_HEIGHT + Math.max(count, 1) * ROW_HEIGHT + 2);

/**
 * 可编辑明细表的公共交互层。
 *
 * 行结构由调用方决定（尺寸规格 / BOM 各用自己的对象），这里只处理两张表一致的
 * 序号重排、末尾空白行、右键复制 / 插入 / 移动、删除选中行和单元格改值。
 * 各表的列、字段、编辑器与桥 API 放在各自组件里，避免以后一处改动串到另一张表。
 */
function EditableDetailTableInner<TRow extends DetailRowBase>(
    {
        value,
        fields,
        columns,
        editors,
        canEditCell,
        onChange,
        onDelete,
        createRow,
        editable = true,
        flush = false,
        height,
    }: Props<TRow>,
    ref: React.ForwardedRef<EditableTableApi<TRow>>,
): React.ReactElement {
    const {t} = usePageI18n();
    const seed = useRef(value.length);
    /** 基础编辑器是显式名字挂在列上的；不注册的话 vtable 找不到编辑器，格子点不进编辑态 */
    useEffect(() => {
        registerAntdEditors();
    }, []);
    /** 当前点选的行：右上角「删除」按钮按它删，不依赖表格行号 */
    const [selectedKey, setSelectedKey] = useState('');
    /** 删除请求在途：按钮转圈并禁止重复点 */
    const [deletingKey, setDeletingKey] = useState('');

    /** 序号跟着行序走：任何结构变化后都重排，末尾空白行也带上序号 */
    const renumber = useCallback((source: TRow[]): TRow[] => {
        // 原地写序号：行对象是编辑器回填的锚点，不能为了重排把整表对象都换掉
        source.forEach((row, index) => {
            (row as unknown as Record<string, unknown>)[SEQUENCE_FIELD] = index + 1;
        });
        return source;
    }, []);

    /** 算空行时忽略序号，否则自动补的序号会让空白行被当成真实数据 */
    const contentFields = useMemo(
        () => fields.filter((field) => field !== SEQUENCE_FIELD),
        [fields],
    );
    const isBlankRow = useCallback((row: TRow) =>
        isBlankFields(row, contentFields), [contentFields]);

    /** 传给表格的行统一带序号；父级 state 仍只存没有实质内容的空白行 */
    const rows = useMemo(() => renumber(value), [renumber, value]);
    /** 等后端删除期间用户可能又改了别的单元格：用最新行表做本地删除，别把新改动冲掉 */
    const rowsRef = useRef(rows);
    useEffect(() => {
        rowsRef.current = rows;
    }, [rows]);
    /** 最后一条真实数据（末尾空白行不算），用来决定「下移」是否可用 */
    const lastDataIndex = useMemo(
        () => rows.reduce((last, row, index) => (isBlankRow(row) ? last : index), -1),
        [isBlankRow, rows],
    );

    const nextKey = useCallback((prefix = 'r') => {
        seed.current += 1;
        return `${prefix}${seed.current}`;
    }, []);

    const addRow = useCallback((values?: Partial<Omit<TRow, '__key'>>, afterRowId?: string) => {
        const row = {...createRow(nextKey()), ...(values ?? {})} as TRow;
        const next = [...rows];
        const anchor = afterRowId ? next.findIndex((item) => item.__key === afterRowId) : -1;
        next.splice(anchor >= 0 ? anchor + 1 : lastDataIndex + 1, 0, row);
        onChange(renumber(next));
        return row.__key;
    }, [createRow, lastDataIndex, nextKey, onChange, renumber, rows]);

    const handleCellChange = useCallback(({field, record, value: next}: GridTableCellValueChangeInfo) => {
        const key = String((record as Partial<DetailRowBase> | undefined)?.__key ?? '');
        if (!key) return;
        // 保留编辑器给的类型：数字列是 antd 数字编辑器，转 String 会把整数存成字符串
        const row = rows.find((item) => item.__key === key);
        if (!row) return;
        (row as unknown as Record<string, unknown>)[field] = next ?? '';
        onChange([...rows]);
    }, [onChange, rows]);

    const copyRow = useCallback((index: number) => {
        const source = rows[index];
        if (!source || isBlankRow(source)) return;
        const next = [...rows];
        // 主键属于来源行：带着它删除会删错单，保存时也可能覆盖来源数据
        next.splice(index + 1, 0, {...stripRowIdentity(source), __key: nextKey()} as TRow);
        onChange(renumber(next));
    }, [isBlankRow, nextKey, onChange, renumber, rows]);

    const insertRow = useCallback((index: number) => {
        const next = [...rows];
        next.splice(index + 1, 0, createRow(nextKey()));
        onChange(renumber(next));
    }, [createRow, nextKey, onChange, renumber, rows]);

    const moveRow = useCallback((index: number, offset: number) => {
        const target = index + offset;
        if (target < 0 || target >= rows.length) return;
        if (isBlankRow(rows[index]) || isBlankRow(rows[target])) return;
        const next = [...rows];
        [next[index], next[target]] = [next[target], next[index]];
        onChange(renumber(next));
    }, [isBlankRow, onChange, renumber, rows]);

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
        const record = info.isSummaryRow ? null : info.record as Partial<DetailRowBase> | undefined;
        setSelectedKey(String(record?.__key ?? ''));
    }, []);

    /** 按字段白名单更新一行；保持行对象身份，编辑器回填才能继续找到它 */
    const patchRow = useCallback((row: TRow, patch: Partial<Omit<TRow, '__key'>>) => {
        contentFields.forEach((field) => {
            const value = (patch as Record<string, unknown>)[field];
            if (value !== undefined) (row as unknown as Record<string, unknown>)[field] = value;
        });
    }, [contentFields]);

    const api: EditableTableApi<TRow> = {
        getRows: () => rows.filter((row) => !isBlankRow(row)),
        addRow,
        updateRow: (rowId, patch) => {
            const row = rowsRef.current.find((item) => item.__key === rowId);
            if (!row) return false;
            patchRow(row, patch);
            onChange(renumber([...rowsRef.current]));
            return true;
        },
        applyRow: (rowId, fields) => {
            const row = rowsRef.current.find((item) => item.__key === rowId);
            if (!row) return false;
            Object.assign(row, fields);
            onChange(renumber([...rowsRef.current]));
            return true;
        },
        removeRow: async (rowId) => {
            const row = rowsRef.current.find((item) => item.__key === rowId);
            if (!row) return false;
            const removed = await onDelete(row);
            if (!removed) return false;
            if (selectedKey === rowId) setSelectedKey('');
            onChange(renumber(rowsRef.current.filter((row) => row.__key !== rowId)));
            return true;
        },
        setRows: (next) => onChange(renumber(next)),
    };
    useImperativeHandle(ref, () => api);

    const canDelete = Boolean(selectedKey && rows.some((row) => row.__key === selectedKey));

    const editableFields = useMemo(() => {
        const map: Record<string, string | true> = {};
        contentFields.forEach((field) => {
            map[field] = editors?.[field] ?? true;
        });
        return map;
    }, [contentFields, editors]);

    const menu = useMemo<GridTableMenuConfig>(() => ({
        contextMenuItems: (ctx) => {
            if (!editable || !ctx.record || ctx.isSummaryRow) return [];
            const row = ctx.record as TRow;
            if (isBlankRow(row)) return [];
            const index = ctx.rowIndex;
            return [
                ...(index > 0 && !isBlankRow(rows[index - 1]) ? [{text: t('上移'), menuKey: 'moveUp'}] : []),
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
    }), [copyRow, editable, insertRow, isBlankRow, lastDataIndex, moveRow, rows, t]);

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
                    records={rows as unknown as Array<Record<string, unknown>>}
                    rowKey="__key"
                    rowNumber={false}
                    autoFillWidth={true}
                    rowHeight={ROW_HEIGHT}
                    headerRowHeight={HEADER_HEIGHT}
                    editCellTrigger="click"
                    editableFields={editable ? editableFields : undefined}
                    canEditCell={editable ? canEditCell : undefined}
                    onCellValueChange={handleCellChange}
                    onSelectedChange={handleSelectedChange}
                    menu={editable ? menu : undefined}
                />
            </div>
        </div>
    );
}

export const EditableDetailTable = React.forwardRef(EditableDetailTableInner) as <
    TRow extends DetailRowBase,
>(
    props: Props<TRow> & {ref?: React.Ref<EditableTableApi<TRow>>},
) => React.ReactElement;
