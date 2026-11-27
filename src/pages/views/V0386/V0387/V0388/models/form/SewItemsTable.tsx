import React, {useCallback, useMemo, useRef, useState} from 'react';
import {Button} from 'antd';
import {PlusOutlined} from '@ant-design/icons';
import {
    type AppColumnDef,
    GridTable,
    type GridTableCellValueChangeInfo,
    type GridTableMenuConfig
} from '@/components/grid-table';
import type {DyOrderSewItem} from "@/api/schemas/plm/dyOrder.ts";

type Props = {
    value?: DyOrderSewItem[];
    onChange?: (value: DyOrderSewItem[]) => void;
    disabled?: boolean;
};

type SewRow = {
    __key: string;
    ItemType: string;
    ItemColor: string;
    ItemVendor: string;
    ExtendVal1: string;
};

const FIELDS = ['ItemType', 'ItemColor', 'ItemVendor', 'ExtendVal1'] as const;

/**
 * 行高 / 表头高。
 *
 * 显式传给 GridTable，**同时**用来算外层容器高度 —— 容器高度按行数算，
 * 只有当这两个数和表格实际用的行高一致时，表格才会刚好铺满、不剩空白也不出滚动条。
 * 别在这里凭感觉写「约 36」，GridTable 的默认值是 28 / 32。
 */
const ROW_HEIGHT = 28;
const HEADER_HEIGHT = 32;

/** 容器最高高度（再多就滚动） */
const MAX_HEIGHT = 280;

/** 按行数算容器高度，末尾留 2px 容差，避免差半像素就冒出纵向滚动条 */
const heightFor = (rowCount: number) => Math.min(
    MAX_HEIGHT,
    HEADER_HEIGHT + Math.max(rowCount, 1) * ROW_HEIGHT + 2,
);

const isBlank = (row: SewRow) =>
    !row.ItemType && !row.ItemColor && !row.ItemVendor && !row.ExtendVal1;

/**
 * 行数据 → 提交值。
 *
 * **必须过滤空白行**：末尾永远留着一行空白（用于继续输入），不过滤就会把空行提交上去，
 * 也会让保存校验里的「辅料类别空白行」永远命中。
 */
const toRows = (rows: SewRow[]): DyOrderSewItem[] => rows
    .filter((row) => !isBlank(row))
    .map((row) => ({
        ItemType: row.ItemType,
        ItemColor: row.ItemColor,
        ItemVendor: row.ItemVendor,
        ExtendVal1: row.ExtendVal1,
    }));

const fromRows = (items: DyOrderSewItem[] | undefined): SewRow[] =>
    (items ?? []).map((item, index) => ({
        __key: `s${index}`,
        ItemType: String(item.ItemType ?? ''),
        ItemColor: String(item.ItemColor ?? ''),
        ItemVendor: String(item.ItemVendor ?? ''),
        ExtendVal1: String(item.ExtendVal1 ?? ''),
    }));

const COLUMNS: AppColumnDef[] = [
    {field: 'ItemType', title: '辅料类别', width: 180},
    {field: 'ItemColor', title: '辅料颜色', width: 140},
    {field: 'ItemVendor', title: '指定供应商', width: 180},
    // 备注给更大的 width：autoFillWidth 是按列宽比例放大，不写就会被压得很窄
    {field: 'ExtendVal1', title: '备注', width: 360},
];

/**
 * 缝制辅料表（类别 / 颜色 / 指定供应商 / 备注）。
 *
 * 表格用项目的 GridTable，与页面其它表格同一套交互：单元格内联编辑、右键增删行。
 * 末尾始终保留一行空白，在最后一行填完内容会自动再补一行（类似 Excel），
 * 所以「新增辅料」按钮只是给「想提前多加几行」的人准备的。
 *
 * 数据是「挂载时读一次 value、之后只出不进」，父组件必须等数据就位后
 * 才挂载它（见 DayangEdit 的 `dataReady`）。
 */
export const SewItemsTable: React.FC<Props> = ({value, onChange, disabled}) => {
    const keySeed = useRef((value ?? []).length);

    const blankRow = useCallback((): SewRow => {
        keySeed.current += 1;
        return {
            __key: `s${keySeed.current}`,
            ItemType: '',
            ItemColor: '',
            ItemVendor: '',
            ExtendVal1: '',
        };
    }, []);

    /** 末尾最多一行空白；已有就原样复用（绝不换 __key，否则整表重建会打断正在编辑的格子） */
    const ensureTail = useCallback((list: SewRow[]): SewRow[] => {
        if (list.length === 0) return [blankRow()];
        return isBlank(list[list.length - 1]) ? list : [...list, blankRow()];
    }, [blankRow]);

    const [rows, setRows] = useState<SewRow[]>(() => {
        const initial = fromRows(value);
        return disabled ? initial : ensureTail(initial);
    });

    /** 所有改动的唯一出口：更新内部状态，再把过滤后的结果交给 Form（不回头听） */
    const commit = useCallback((next: SewRow[]) => {
        setRows(next);
        onChange?.(toRows(next));
    }, [onChange]);

    const addRow = useCallback(() => {
        commit([...rows, blankRow()]);
    }, [rows, commit, blankRow]);

    const insertRowAfter = useCallback((index: number) => {
        const next = [...rows];
        next.splice(index + 1, 0, blankRow());
        commit(next);
    }, [rows, commit, blankRow]);

    const copyRow = useCallback((index: number) => {
        keySeed.current += 1;
        const next = [...rows];
        next.splice(index + 1, 0, {...rows[index], __key: `s${keySeed.current}`});
        commit(next);
    }, [rows, commit]);

    const removeRow = useCallback((index: number) => {
        // 删完要补回末尾空白行，否则没有可点的格子继续输入
        commit(ensureTail(rows.filter((_, i) => i !== index)));
    }, [rows, commit, ensureTail]);

    const handleCellChange = useCallback(({field, record, value: next}: GridTableCellValueChangeInfo) => {
        const key = String((record as SewRow | undefined)?.__key ?? '');
        if (!key) return;
        const nextRows = rows.map((row) => (row.__key === key ? {...row, [field]: String(next ?? '')} : row));
        const index = nextRows.findIndex((row) => row.__key === key);
        // 改的是最后一行且已有内容 → 补一行空白给它继续填；改中间行不动末尾
        commit(index === nextRows.length - 1 ? ensureTail(nextRows) : nextRows);
    }, [rows, commit, ensureTail]);

    const editableFields = useMemo(() => {
        if (disabled) return undefined;
        const map: Record<string, true> = {};
        FIELDS.forEach((field) => {
            map[field] = true;
        });
        return map;
    }, [disabled]);

    /** 行操作走右键菜单：GridTable 是 canvas 渲染，单元格里放不了按钮 */
    const menu = useMemo<GridTableMenuConfig | undefined>(() => (disabled ? undefined : {
        contextMenuItems: (ctx) => {
            if (!ctx.record || ctx.isSummaryRow) return [];
            return [
                {text: '复制本行', menuKey: 'copyRow'},
                {text: '在下方插入一行', menuKey: 'insertRow'},
                {type: 'split'},
                {text: '删除本行', menuKey: 'deleteRow'},
            ];
        },
        onClick: (info) => {
            const index = info.rowIndex;
            if (!Number.isInteger(index) || index < 0) return;
            if (info.menuKey === 'copyRow') copyRow(index);
            else if (info.menuKey === 'insertRow') insertRowAfter(index);
            else if (info.menuKey === 'deleteRow') removeRow(index);
        },
    }), [disabled, copyRow, insertRowAfter, removeRow]);

    return (
        <div>
            {!disabled && (
                <div style={{marginBottom: 8}}>
                    <Button size="small" icon={<PlusOutlined/>} onClick={addRow}>新增辅料</Button>
                </div>
            )}
            {/*
             * 高度按行数算，必须和上面传下去的 rowHeight / headerRowHeight 用同一组常数：
             * 之前这里按「表头 40 + 行 36」估算，比表格实际的 32 + 28 每行多出 8px，
             * 行数一多就在表格下面拖出一大块空白（最大差 60px 以上）。
             */}
            <div style={{height: heightFor(rows.length)}}>
                <GridTable
                    columns={COLUMNS}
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
};
