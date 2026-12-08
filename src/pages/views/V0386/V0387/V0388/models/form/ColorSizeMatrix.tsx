import React, {useCallback, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {Button, Input, Space} from 'antd';
import {DeleteOutlined, PlusOutlined} from '@ant-design/icons';
import {
    type AppColumnDef,
    GridTable,
    type GridTableCellValueChangeInfo,
    type GridTableMenuConfig
} from '@/components/grid-table';
import type {DyOrderColorSize} from "@/api/schemas/plm/dyOrder.ts";
import {usePageI18n} from '@/i18n/context';


type Props = {
    value?: DyOrderColorSize[];
    onChange?: (value: DyOrderColorSize[]) => void;
    disabled?: boolean;
};

/**
 * 表格里的一行 = 一个颜色。
 *
 * 尺码不进数据：它的字段名是**列下标**（`s0` / `s1` …），显示名放在列 title 上。
 * 这样「改尺码名」只改表头，不会动到数量。
 */
type MatrixRow = {
    __key: string;
    Color: string;
    [sizeField: string]: string | number;
};

type Matrix = {
    rows: MatrixRow[];
    sizes: string[];
};

const sizeField = (index: number) => `s${index}`;

/**
 * 行高 / 表头高。
 *
 * 显式传给 GridTable，**同时**用来算外层容器高度 —— 只有这两者和表格实际行高一致，
 * 表格才会刚好铺满容器，不多出一块空白、也不冒出滚动条。
 * 别凭感觉写「约 36」，GridTable 的默认值是 28 / 32。
 */
const ROW_HEIGHT = 28;
const HEADER_HEIGHT = 32;

/** 容器最高高度（再多就滚动） */
const MAX_HEIGHT = 320;

/**
 * 按行数算容器高度；末尾留 2px 容差，避免差半像素就冒出纵向滚动条。
 *
 * 没有颜色行时不算行高：这时表格要显示「暂无数据」，得留出画空态提示的高度。
 */
const heightFor = (rowCount: number) => (rowCount === 0
    ? 120
    : Math.min(MAX_HEIGHT, HEADER_HEIGHT + rowCount * ROW_HEIGHT + 2));

/** 扁平行 → 行数据 + 尺码表（顺序按首次出现） */
function fromRows(input: DyOrderColorSize[] | undefined): Matrix {
    const list = input ?? [];
    const colors: string[] = [];
    const sizes: string[] = [];
    list.forEach((item) => {
        const color = String(item.Color ?? '');
        const size = String(item.Size ?? '');
        if (!colors.includes(color)) colors.push(color);
        if (!sizes.includes(size)) sizes.push(size);
    });

    const rows: MatrixRow[] = colors.map((color, rowIndex) => {
        const row: MatrixRow = {__key: `r${rowIndex}`, Color: color};
        sizes.forEach((_size, sizeIndex) => {
            row[sizeField(sizeIndex)] = 0;
        });
        return row;
    });

    list.forEach((item) => {
        const row = rows[colors.indexOf(String(item.Color ?? ''))];
        const field = sizeField(sizes.indexOf(String(item.Size ?? '')));
        if (!row) return;
        row[field] = (Number(row[field]) || 0) + (Number(item.Qty) || 0);
    });

    return {rows, sizes};
}

/** 行数据 + 尺码表 → 扁平行。数量为 0 的组合不提交（旧系统同样口径） */
function toRows(rows: MatrixRow[], sizes: string[]): DyOrderColorSize[] {
    const out: DyOrderColorSize[] = [];
    rows.forEach((row) => {
        sizes.forEach((size, sizeIndex) => {
            const qty = Number(row[sizeField(sizeIndex)]) || 0;
            if (qty <= 0) return;
            out.push({Color: String(row.Color ?? ''), Size: size, Qty: qty});
        });
    });
    return out;
}

/** 一格（颜色 + 尺码 + 数量）：保存时提交的就是这个形状 */
export type ColorSizeCell = {Color: string; Size: string; Qty: number};

/**
 * 命令式 API：界面桥用它读写这张矩阵。
 *
 * 为什么必须走这里：组件的内部 state 是唯一真相（见下方注释），父组件往 Form 里
 * `setFieldsValue({ColorSize})` 只会改到提交值，**屏幕上一点都不动** ——
 * 那会造出「界面看起来是 A、保存下去是 B」，比不支持写更糟。
 *
 * 语义刻意做成**扁平**的（颜色 / 尺码 / 数量），与保存 payload 同构，
 * 而不是把「颜色行 × 尺码列」暴露出去：矩阵只是展示形式，业务上说的就是「某色某码几件」。
 */
export type ColorSizeMatrixApi = {
    /** 有数量的格子（与提交值一致：0 的不在） */
    getCells: () => ColorSizeCell[];
    /** 矩阵里现有的颜色行（含数量全为 0 的行） */
    getColors: () => string[];
    /** 矩阵里现有的尺码列（决定表头） */
    getSizes: () => string[];
    /** 写一格：颜色 / 尺码不存在时自动补一行 / 一列；qty<=0 等价于清掉这一格 */
    setCell: (color: string, size: string, qty: number) => void;
    /** 改颜色名（整行改名）；目标名已存在或原行不存在时返回 false */
    renameColor: (color: string, nextColor: string) => boolean;
    /** 改尺码名（整列改名）；目标名已存在或原列不存在时返回 false */
    renameSize: (size: string, nextSize: string) => boolean;
};

/**
 * 颜色 × 尺码 × 数量矩阵（可编辑）。
 *
 * 表格用项目的 GridTable：单元格直接改数量，增删行/列在表格上方的两排输入框里，
 * 行级操作另配右键菜单。**颜色列在表格里只读**，改颜色去上方第二排。
 *
 * 数据是「挂载时读一次 value、之后只出不进」：
 * 组件内部的 rows/sizes 是唯一真相，不再监听外部回传的 value。
 * 因此父组件必须在数据就位之后才挂载它（见 DyOrderEdit 的 `dataReady`）——
 * 这也是为什么这里没有 useEffect，也不需要判断「这个值是不是我自己发出去的」。
 *
 * 唯一的例外是命令式 API（`ColorSizeMatrixApi`）：界面桥的写入**必须**落到这份
 * 内部 state 上，否则屏幕上不会变。所有 API 都走 `commit`，与用户手动改格子同一条路。
 */
export const ColorSizeMatrix = React.forwardRef<ColorSizeMatrixApi, Props>(function ColorSizeMatrix(
    {value, onChange, disabled},
    ref,
) {
    const {t} = usePageI18n();
    const [matrix, setMatrix] = useState<Matrix>(() => fromRows(value));
    const {rows, sizes} = matrix;
    const keySeed = useRef(rows.length);

    /** 所有改动的唯一出口：更新内部状态，再把扁平结果交给 Form（不回头听） */
    const commit = useCallback((next: Matrix) => {
        setMatrix(next);
        onChange?.(toRows(next.rows, next.sizes));
    }, [onChange]);

    /**
     * 写一格。
     *
     * 补列时给已有行把这个新列的键补 0：GridTable 的列是按 `sizes` 生成的，
     * 行里缺这个键会渲染成空白而不是 0，看起来像「这一格坏了」。
     */
    const setCell = useCallback((color: string, size: string, qty: number) => {
        const colorName = String(color ?? '');
        const sizeName = String(size ?? '');
        // 空颜色 / 空尺码的格子不进数据（旧系统同样口径：没有颜色名的行提交上去后端也认不出）
        if (!colorName || !sizeName) return;

        const nextSizes = sizes.includes(sizeName) ? sizes : [...sizes, sizeName];
        const sizeIndex = nextSizes.indexOf(sizeName);
        const field = sizeField(sizeIndex);
        const amount = Number.isFinite(qty) ? qty : 0;

        const existingIndex = rows.findIndex((row) => String(row.Color ?? '') === colorName);
        if (existingIndex >= 0) {
            commit({
                rows: rows.map((row, index) => {
                    if (index === existingIndex) return {...row, [field]: amount};
                    return row[field] === undefined ? {...row, [field]: 0} : row;
                }),
                sizes: nextSizes,
            });
            return;
        }

        keySeed.current += 1;
        const row: MatrixRow = {__key: `r${keySeed.current}`, Color: colorName};
        nextSizes.forEach((_size, index) => {
            row[sizeField(index)] = index === sizeIndex ? amount : 0;
        });
        commit({
            rows: [
                ...rows.map((item) => (item[field] === undefined ? {...item, [field]: 0} : item)),
                row,
            ],
            sizes: nextSizes,
        });
    }, [rows, sizes, commit]);

    const renameColor = useCallback((color: string, nextColor: string): boolean => {
        const from = String(color ?? '');
        const to = String(nextColor ?? '').trim();
        if (!from || !to) return false;
        const index = rows.findIndex((row) => String(row.Color ?? '') === from);
        if (index < 0) return false;
        // 两个颜色行同名就等于把两行合成一行 —— 后端按 颜色+尺码 去重，数量会被合并
        if (from !== to && rows.some((row) => String(row.Color ?? '') === to)) return false;
        commit({rows: rows.map((row, i) => (i === index ? {...row, Color: to} : row)), sizes});
        return true;
    }, [rows, sizes, commit]);

    const renameSize = useCallback((size: string, nextSize: string): boolean => {
        const from = String(size ?? '');
        const to = String(nextSize ?? '').trim();
        if (!from || !to) return false;
        const index = sizes.indexOf(from);
        if (index < 0) return false;
        if (from !== to && sizes.includes(to)) return false;
        commit({rows, sizes: sizes.map((name, i) => (i === index ? to : name))});
        return true;
    }, [rows, sizes, commit]);

    useImperativeHandle(ref, () => ({
        getCells: () => toRows(rows, sizes).map((item) => ({
            Color: String(item.Color ?? ''),
            Size: String(item.Size ?? ''),
            Qty: Number(item.Qty) || 0,
        })),
        getColors: () => rows.map((row) => String(row.Color ?? '')),
        getSizes: () => [...sizes],
        setCell,
        renameColor,
        renameSize,
    }), [rows, sizes, setCell, renameColor, renameSize]);

    const addSize = useCallback(() => {
        commit({rows, sizes: [...sizes, '']});
    }, [rows, sizes, commit]);

    const removeSize = useCallback((index: number) => {
        // 删列要连带把每行这一列的数量丢掉，否则列号会错位到别的尺码上
        const nextRows = rows.map((row) => {
            const copy: MatrixRow = {...row};
            for (let i = index; i < sizes.length - 1; i += 1) {
                copy[sizeField(i)] = row[sizeField(i + 1)];
            }
            delete copy[sizeField(sizes.length - 1)];
            return copy;
        });
        commit({rows: nextRows, sizes: sizes.filter((_, i) => i !== index)});
    }, [rows, sizes, commit]);

    const setSizeName = useCallback((index: number, text: string) => {
        const next = [...sizes];
        next[index] = text;
        commit({rows, sizes: next});
    }, [rows, sizes, commit]);

    const addRow = useCallback(() => {
        keySeed.current += 1;
        const row: MatrixRow = {__key: `r${keySeed.current}`, Color: ''};
        sizes.forEach((_size, sizeIndex) => {
            row[sizeField(sizeIndex)] = 0;
        });
        commit({rows: [...rows, row], sizes});
    }, [rows, sizes, commit]);

    const insertRowAfter = useCallback((index: number) => {
        keySeed.current += 1;
        const row: MatrixRow = {__key: `r${keySeed.current}`, Color: ''};
        sizes.forEach((_size, sizeIndex) => {
            row[sizeField(sizeIndex)] = 0;
        });
        const next = [...rows];
        next.splice(index + 1, 0, row);
        commit({rows: next, sizes});
    }, [rows, sizes, commit]);

    const copyRow = useCallback((index: number) => {
        keySeed.current += 1;
        const next = [...rows];
        next.splice(index + 1, 0, {...rows[index], __key: `r${keySeed.current}`});
        commit({rows: next, sizes});
    }, [rows, sizes, commit]);

    const removeRow = useCallback((index: number) => {
        commit({rows: rows.filter((_, i) => i !== index), sizes});
    }, [rows, sizes, commit]);

    const setColorName = useCallback((index: number, text: string) => {
        commit({rows: rows.map((row, i) => (i === index ? {...row, Color: text} : row)), sizes});
    }, [rows, sizes, commit]);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'Color', title: "颜色", width: 160},
        ...sizes.map((size, index) => ({
            field: sizeField(index),
            title: size || t('尺码{n}', {vars: {n: index + 1}}),
            titleIsLocalized: !size,
            width: 96,
            dataType: 'int' as const,
            style: {textAlign: 'right' as const},
        })),
    ], [sizes, t]);

    /** 颜色列只读：不在可编辑字段里 */
    const editableFields = useMemo(() => {
        if (disabled) return undefined;
        const map: Record<string, true> = {};
        sizes.forEach((_size, index) => {
            map[sizeField(index)] = true;
        });
        return map;
    }, [sizes, disabled]);

    const handleCellChange = useCallback(({field, record, value: next}: GridTableCellValueChangeInfo) => {
        const key = String((record as MatrixRow | undefined)?.__key ?? '');
        if (!key) return;
        const nextRows = rows.map((row) => (row.__key === key ? {...row, [field]: next as number} : row));
        commit({rows: nextRows, sizes});
    }, [rows, sizes, commit]);

    /**
     * 行操作走右键菜单：GridTable 是 canvas 渲染，单元格里放不了按钮。
     * 行号直接用菜单上下文给的 `rowIndex`。
     */
    const menu = useMemo<GridTableMenuConfig | undefined>(() => (disabled ? undefined : {
        contextMenuItems: (ctx) => {
            if (!ctx.record || ctx.isSummaryRow) return [];
            return [
                {text: t('复制本行'), menuKey: 'copyRow'},
                {text: t('在下方插入一行'), menuKey: 'insertRow'},
                {type: 'split'},
                {text: t('删除本行'), menuKey: 'deleteRow'},
            ];
        },
        onClick: (info) => {
            const index = info.rowIndex;
            if (!Number.isInteger(index) || index < 0) return;
            if (info.menuKey === 'copyRow') copyRow(index);
            else if (info.menuKey === 'insertRow') insertRowAfter(index);
            else if (info.menuKey === 'deleteRow') removeRow(index);
        },
    }), [disabled, copyRow, insertRowAfter, removeRow, t]);

    return (
        <div>
            {!disabled && (
                <div style={{display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 8}}>
                    {/* 颜色：与尺码排同构 */}
                    <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center'}}>
                        <Button
                            size="small"
                            icon={<PlusOutlined/>}
                            onClick={addRow}
                            style={{flex: 'none'}}
                        >
                            {t("增加颜色")}</Button>
                        {rows.map((row, index) => (
                            <Space.Compact key={row.__key}>
                                <Input
                                    size="small"
                                    style={{width: 120}}
                                    value={row.Color}
                                    placeholder={t('颜色{n}', {vars: {n: index + 1}})}
                                    onChange={(event) => setColorName(index, event.target.value)}
                                />
                                <Button
                                    size="small"
                                    icon={<DeleteOutlined/>}
                                    onClick={() => removeRow(index)}
                                    title={t("删除这个颜色")}
                                />
                            </Space.Compact>
                        ))}
                    </div>
                    {/* 尺码：按钮钉在行首，输入框多了自己折行 */}
                    <div style={{display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center'}}>
                        <Button
                            size="small"
                            icon={<PlusOutlined/>}
                            onClick={addSize}
                            style={{flex: 'none'}}
                        >
                            {t("增加尺码")}</Button>
                        {sizes.map((size, index) => (
                            <Space.Compact key={index}>
                                <Input
                                    size="small"
                                    style={{width: 90}}
                                    value={size}
                                    placeholder={t('尺码{n}', {vars: {n: index + 1}})}
                                    onChange={(event) => setSizeName(index, event.target.value)}
                                />
                                <Button
                                    size="small"
                                    icon={<DeleteOutlined/>}
                                    onClick={() => removeSize(index)}
                                    title={t("删除这个尺码")}
                                />
                            </Space.Compact>
                        ))}
                    </div>
                </div>
            )}

            {sizes.length === 0 && (
                <div style={{color: '#9ca3af', fontSize: 12, marginBottom: 8}}>
                    {t("先增加一个尺码，表格才有数量列")}</div>
            )}

            {/* 高度按行数算，与传下去的 rowHeight / headerRowHeight 用同一组常数 */}
            <div style={{height: heightFor(rows.length)}}>
                <GridTable
                    columns={columns}
                    records={rows as unknown as Array<Record<string, unknown>>}
                    rowKey="__key"
                    rowNumber={false}
                    frozenColCount={1}
                    autoFillWidth
                    rowHeight={ROW_HEIGHT}
                    headerRowHeight={HEADER_HEIGHT}
                    editCellTrigger="click"
                    editableFields={editableFields}
                    onCellValueChange={handleCellChange}
                    menu={menu}
                />
            </div>
        </div>
    );
});
