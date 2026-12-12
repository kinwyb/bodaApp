import React, {useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {
    type AppColumnDef,
    GridTable,
    type GridTableCanEditCellHook,
    type GridTableCellValueChangeInfo,
    type GridTableMenuConfig,
} from '@/components/grid-table';
import {registerAntdEditors} from '@/components/grid-table/editors/register';
import {usePageI18n} from '@/i18n/context';
import {isBlankFields} from '@/utils';

/**
 * 带常用菜单的可编辑表格（**任何需要「边看边改 + 增删行」的表格都能用**，不限明细）。
 *
 * 它把「一张可编辑表格总要做的那几件事」收在一层里，调用方只需要提供行对象与列定义：
 * 序号按行序重排、末尾自动补空白行、右键菜单（上移 / 下移 / 复制本行 / 下方插入）、
 * 右上角「删除选中行」、单元格编辑回写、底部统计行。
 *
 * 典型用法：详情页里一个卡片一张表（BOM、尺寸规格、报价成本），
 * 也可以用在弹窗里做多行录入 —— 行结构由调用方决定，这里的 `__key` 只是本表内的行标识。
 *
 * 与 `GridTable` 的分工：`GridTable` 是渲染层（列、编辑、筛选全都要自己接），
 * 这一层是「编辑态交互」的默认实现；需要自定义交互时直接用 `GridTable`。
 */

/** 行的最小约束：`__key` 只在本表内当行标识，提交给后端前会剥掉 */
export type EditableRowBase = {__key: string};

/** 一张可编辑表格的命令式 API；具体表用各自的行对象收窄 */
export type EditableTableApi<TRow extends EditableRowBase> = {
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

export type EditableTableProps<TRow extends EditableRowBase> = {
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
    /**
     * 判断「整行没填过内容」只看这些字段（默认 = `fields`）。
     *
     * 有些列在新建行时就有默认值（损耗率、单位…），它们不该让空白行算作有内容 ——
     * 否则末尾自动补的那一行会永远「不空」，保存时被当成真实数据提交。
     */
    blankFields?: ReadonlyArray<string>;
    /**
     * 复制本行时要剥掉的身份字段（各表自己的主键）。
     *
     * 这些主键属于来源行：原样复制后删除会按来源主键调后端，删掉别人的数据。
     * 默认不剥（表里没有主键时无需传）。
     */
    identityFields?: ReadonlyArray<string>;
    /** 只读态：不给编辑单元格，也不显示删除按钮 */
    editable?: boolean;
    /**
     * 是否允许增删行（默认 true）。
     *
     * 单行表（一组参数只录一次：工资、制造费用）传 false —— 关掉删除按钮、右键菜单，
     * `autoAppendBlank` 随之失效，只保留单元格编辑。
     */
    canAddRemove?: boolean;
    /**
     * 编辑态在末尾自动补一行空白行（点它就能直接录入）。
     *
     * 只读态不补；`getRows()` 永远过滤掉空白行，所以父级拿到的一定是真实数据。
     * 需要「添加」按钮手动加行时不要开它。
     */
    autoAppendBlank?: boolean;
    /** 底部统计行：按列 field 给值（主键由表格自己补，不用写） */
    summary?: Record<string, unknown>;
    /**
     * 列宽不足时是否拉伸填满容器（默认 true）。
     *
     * 传 false 就按各列的 `width` 原样排，右侧留空 —— 列宽是精确算过的表用它，
     * 避免最后一列（比如备注）被拉得过宽。
     */
    autoFillWidth?: boolean;
    /**
     * 是否允许拖动列宽（默认 false）。
     *
     * 编辑表格的列宽是按「能放下编辑器」算好的：拖窄了搜索按钮会把输入区挤没，
     * 拖宽了会挤掉后面的列。确实需要让用户调列宽时再传 true。
     */
    resizableColumns?: boolean;
    /**
     * 高度跟着行数长，不封顶（默认封顶 320px、超出表内滚动）。
     *
     * 用在「页面整体滚动、表内不要独立滚动条」的详情页：几层表格叠加时，
     * 内层滚动 + 外层滚动会变成两层滚动条，鼠标滚到表格上就卡住不动了。
     */
    growWithRows?: boolean;
    height?: number;
};

const ROW_HEIGHT = 28;
const HEADER_HEIGHT = 32;
const MAX_HEIGHT = 320;
/**
 * 容器与内容之间的余量。
 *
 * 普通表 2px 就够（边框 + 取整）；**有底部统计行时要多给 4px** —— 冻结行在
 * vtable 里另有一段分隔与取整误差，只留 2px 会差 2~3px，冒出纵向滚动条。
 * 反过来，给没有统计行的表也留 6px，就会在表格底部看到一条明显的白边。
 */
const BORDER_ALLOWANCE = 2;
const FROZEN_ROW_ALLOWANCE = 4;
/** 序号列由表格按当前行序重排，不给用户手改 */
const SEQUENCE_FIELD = 'SortNo';

/**
 * 容器高度 = 表头 + 真实内容行数（数据行 + 统计行）。
 *
 * 三个容易错的点：
 * - **统计行自己占一行**：不算进来它就被挤到容器外，只能表内再滚一次；
 * - **空表不要多算一行**：有统计行时内容只有那一行，再加「占位行」就会在表格底部留一大条空白；
 * - **不加滚动条余量**：vtable 的滚动条是覆盖绘制的，不占布局高度，加了就是纯空白。
 */
const heightFor = (count: number, grow: boolean, summaryRow: number) => {
    const dataRows = count > 0 ? count : (summaryRow > 0 ? 0 : 1);
    const full = HEADER_HEIGHT + (dataRows + summaryRow) * ROW_HEIGHT
        + BORDER_ALLOWANCE + (summaryRow > 0 ? FROZEN_ROW_ALLOWANCE : 0);
    return grow ? full : Math.min(MAX_HEIGHT, full);
};

/**
 * 末尾空白行的 key：只存在于界面上，但必须全局唯一。
 *
 * 从行数推导会在增删后复用旧 key（表格把新行当成旧行，编辑器回填到错的行）。
 */
let tailSeq = 0;
function nextTailKey(): string {
    tailSeq += 1;
    return `tail-${Date.now().toString(36)}-${tailSeq}`;
}

function EditableTableInner<TRow extends EditableRowBase>(
    {
        value,
        fields,
        columns,
        editors,
        canEditCell,
        onChange,
        onDelete,
        createRow,
        blankFields,
        identityFields,
        editable = true,
        canAddRemove = true,
        autoAppendBlank = false,
        summary,
        growWithRows = false,
        resizableColumns = false,
        autoFillWidth = true,
        height,
    }: EditableTableProps<TRow>,
    ref: React.ForwardedRef<EditableTableApi<TRow>>,
): React.ReactElement {
    const {t} = usePageI18n();
    const seed = useRef(value.length);
    /** 基础编辑器是显式名字挂在列上的；不注册的话 vtable 找不到编辑器，格子点不进编辑态 */
    useEffect(() => {
        registerAntdEditors();
    }, []);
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
    const blankFieldsToCheck = useMemo(
        () => (blankFields ?? contentFields).filter((field) => field !== SEQUENCE_FIELD),
        [blankFields, contentFields],
    );
    const isBlankRow = useCallback((row: TRow) =>
        isBlankFields(row, blankFieldsToCheck), [blankFieldsToCheck]);

    /** 传给表格的行统一带序号；父级 state 仍只存没有实质内容的空白行 */
    const numberedRows = useMemo(() => renumber(value), [renumber, value]);
    /** 末尾空白行的 key 只随行数变化：编辑别的行时不要重建它，否则正在编辑的格子会掉焦点 */
    const tailKey = useMemo(() => `${nextTailKey()}-n${value.length}`, [value.length]);
    const rows = useMemo(() => {
        if (!editable || !autoAppendBlank || !canAddRemove) return numberedRows;
        const blank = createRow(tailKey);
        if (numberedRows.length === 0) return renumber([blank]);
        return isBlankRow(numberedRows[numberedRows.length - 1])
            ? numberedRows
            : renumber([...numberedRows, blank]);
    }, [autoAppendBlank, canAddRemove, createRow, editable, isBlankRow, numberedRows, renumber, tailKey]);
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

    /** 复制行时剥掉来源行的身份字段 */
    const stripIdentity = useCallback((row: TRow): TRow => {
        if (!identityFields || identityFields.length === 0) return {...row};
        const next = {...row} as Record<string, unknown>;
        identityFields.forEach((field) => {
            Reflect.deleteProperty(next, field);
        });
        return next as TRow;
    }, [identityFields]);

    const addRow = useCallback((values?: Partial<Omit<TRow, '__key'>>, afterRowId?: string) => {
        const row = {...createRow(nextKey()), ...(values ?? {})} as TRow;
        const next = [...rows];
        const anchor = afterRowId ? next.findIndex((item) => item.__key === afterRowId) : -1;
        next.splice(anchor >= 0 ? anchor + 1 : lastDataIndex + 1, 0, row);
        onChange(renumber(next));
        return row.__key;
    }, [createRow, lastDataIndex, nextKey, onChange, renumber, rows]);

    const handleCellChange = useCallback(({field, record, value: next}: GridTableCellValueChangeInfo) => {
        const key = String((record as Partial<EditableRowBase> | undefined)?.__key ?? '');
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
        next.splice(index + 1, 0, {...stripIdentity(source), __key: nextKey()} as TRow);
        onChange(renumber(next));
    }, [isBlankRow, nextKey, onChange, renumber, rows, stripIdentity]);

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
        } finally {
            setDeletingKey('');
        }
    }, [deletingKey, onChange, onDelete, renumber]);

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
            onChange(renumber(rowsRef.current.filter((row) => row.__key !== rowId)));
            return true;
        },
        setRows: (next) => onChange(renumber(next)),
    };
    useImperativeHandle(ref, () => api);

    const editableFields = useMemo(() => {
        const map: Record<string, string | true> = {};
        contentFields.forEach((field) => {
            map[field] = editors?.[field] ?? true;
        });
        return map;
    }, [contentFields, editors]);

    /** 默认给每列加 `disableColumnResize`：编辑表格的列宽是算好的，别让拖动破坏 */
    const tableColumns = useMemo(
        () => (resizableColumns
            ? columns
            : columns.map((column) => ({
                ...column,
                columnProps: {...column.columnProps, disableColumnResize: true},
            }))),
        [columns, resizableColumns],
    );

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
                {text: t('删除本行'), menuKey: 'deleteRow'},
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
            else if (info.menuKey === 'deleteRow') {
                const row = rows[index];
                if (row) void removeRowByKey(row.__key);
            }
        },
    }), [copyRow, editable, insertRow, isBlankRow, lastDataIndex, moveRow, removeRowByKey, rows, t]);

    return (
        <div>
            <div style={{height: height ?? heightFor(rows.length, growWithRows, summary ? 1 : 0)}}>
                <GridTable
                    columns={tableColumns}
                    records={rows as unknown as Array<Record<string, unknown>>}
                    rowKey="__key"
                    rowNumber={false}
                    // 编辑表格一次只操作一行：关掉 Ctrl / Shift 多选与拖选，
                    // 右键菜单、删除、桥的 items.* 都以「当前这一行」为准
                    multiSelect={false}
                    autoFillWidth={autoFillWidth}
                    rowHeight={ROW_HEIGHT}
                    headerRowHeight={HEADER_HEIGHT}
                    summary={summary}
                    editCellTrigger="click"
                    editableFields={editable ? editableFields : undefined}
                    canEditCell={editable ? canEditCell : undefined}
                    onCellValueChange={handleCellChange}
                    menu={editable && canAddRemove ? menu : undefined}
                />
            </div>
        </div>
    );
}

export const EditableTable = React.forwardRef(EditableTableInner) as <
    TRow extends EditableRowBase,
>(
    props: EditableTableProps<TRow> & {ref?: React.Ref<EditableTableApi<TRow>>},
) => React.ReactElement;
