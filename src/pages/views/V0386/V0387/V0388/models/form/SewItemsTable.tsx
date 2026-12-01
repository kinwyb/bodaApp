import React, {useCallback, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {Button} from 'antd';
import {PlusOutlined} from '@ant-design/icons';
import {
    type AppColumnDef,
    GridTable,
    type GridTableCellValueChangeInfo,
    type GridTableMenuConfig
} from '@/components/grid-table';
import type {DyOrderSewItem} from "@/api/schemas/plm/dyOrder.ts";
import {usePageI18n} from '@/i18n/context';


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

/** 一行辅料（不含内部的 __key）：界面桥读写的形状 */
export type SewItemRow = {
    rowId: string;
    ItemType: string;
    ItemColor: string;
    ItemVendor: string;
    ExtendVal1: string;
};

/**
 * 命令式 API：界面桥用它读写这张辅料表。
 *
 * 为什么必须走这里：组件内部 state 是唯一真相（末尾自动补空行、`__key` 也是内部来的），
 * 父组件往 Form 里写 `SewItems` 只会改提交值、屏幕上一点都不动。
 *
 * `rowId` 就是内部的 `__key`，只在本表内有效；保存时按 `toRows` 过滤掉空行与 `__key`。
 */
export type SewItemsTableApi = {
    /** 有内容的行（末尾那行待输入的空行不在里面 —— 它不算一条辅料） */
    getRows: () => SewItemRow[];
    /** 改一行的若干格；rowId 不存在返回 false */
    updateRow: (rowId: string, patch: Partial<Omit<SewItemRow, 'rowId'>>) => boolean;
    /** 插一行（afterRowId 之后；不给就插在最后一行有内容的后面），返回新行 rowId */
    addRow: (values?: Partial<Omit<SewItemRow, 'rowId'>>, afterRowId?: string) => string;
    /** 删一行；rowId 不存在返回 false */
    removeRow: (rowId: string) => boolean;
};

/**
 * 缝制辅料表（类别 / 颜色 / 指定供应商 / 备注）。
 *
 * 表格用项目的 GridTable，与页面其它表格同一套交互：单元格内联编辑、右键增删行。
 * 末尾始终保留一行空白，在最后一行填完内容会自动再补一行（类似 Excel），
 * 所以「新增辅料」按钮只是给「想提前多加几行」的人准备的。
 *
 * 数据是「挂载时读一次 value、之后只出不进」，父组件必须等数据就位后
 * 才挂载它（见 DyOrderEdit 的 `dataReady`）。
 *
 * 命令式 API 是唯一的例外：界面桥的写入必须落到这份内部 state 上，
 * 所有 API 都走 `commit`，与用户手动改格子同一条路。
 */
export const SewItemsTable = React.forwardRef<SewItemsTableApi, Props>(function SewItemsTable(
    {value, onChange, disabled},
    ref,
) {
    const {t} = usePageI18n();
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

    const addBlankRow = useCallback(() => {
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

    const removeRowAt = useCallback((index: number) => {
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

    /** 把外部给的值收敛成这一行的四列（字符串）；不认识的键直接丢掉，别让 `__key` 被覆盖 */
    const toRowPatch = (patch: Partial<Omit<SewItemRow, 'rowId'>>): Partial<SewRow> => {
        const picked: Partial<SewRow> = {};
        FIELDS.forEach((field) => {
            if (patch[field] === undefined) return;
            picked[field] = String(patch[field] ?? '');
        });
        return picked;
    };

    const api: SewItemsTableApi = {
        getRows: () => rows
            .filter((row) => !isBlank(row))
            .map((row) => ({
                rowId: row.__key,
                ItemType: row.ItemType,
                ItemColor: row.ItemColor,
                ItemVendor: row.ItemVendor,
                ExtendVal1: row.ExtendVal1,
            })),
        updateRow: (rowId, patch) => {
            const index = rows.findIndex((row) => row.__key === rowId);
            if (index < 0) return false;
            const nextRows = rows.map((row, i) => (i === index ? {...row, ...toRowPatch(patch)} : row));
            // 与手动改格子同一条判据：改的是最后一行（待输入的空行）就补一行给它继续填
            commit(index === nextRows.length - 1 ? ensureTail(nextRows) : nextRows);
            return true;
        },
        addRow: (values, afterRowId) => {
            keySeed.current += 1;
            const row: SewRow = {
                __key: `s${keySeed.current}`,
                ItemType: '',
                ItemColor: '',
                ItemVendor: '',
                ExtendVal1: '',
                ...toRowPatch(values ?? {}),
            } as SewRow;
            const next = [...rows];
            const anchor = afterRowId ? next.findIndex((item) => item.__key === afterRowId) : -1;
            if (anchor >= 0) {
                next.splice(anchor + 1, 0, row);
            } else {
                // 不给插入点就接在最后一行有内容的后面（末尾那行是待输入的空行，不算明细）
                let lastFilled = -1;
                next.forEach((item, index) => {
                    if (!isBlank(item)) lastFilled = index;
                });
                next.splice(lastFilled + 1, 0, row);
            }
            commit(ensureTail(next));
            return row.__key;
        },
        removeRow: (rowId) => {
            if (!rows.some((row) => row.__key === rowId)) return false;
            commit(ensureTail(rows.filter((row) => row.__key !== rowId)));
            return true;
        },
    };
    // 依赖 rows / commit / ensureTail 的都是新对象，所以每次渲染重建即可；
    // 不放进 useMemo：桥每次调用时读到的必须是当前这一帧的行
    useImperativeHandle(ref, () => api);

    const editableFields = useMemo(() => {
        if (disabled) return undefined;
        const map: Record<string, true> = {};
        FIELDS.forEach((field) => {
            map[field] = true;
        });
        return map;
    }, [disabled]);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'ItemType', title: t('辅料类别'), width: 180},
        {field: 'ItemColor', title: t('辅料颜色'), width: 140},
        {field: 'ItemVendor', title: t('指定供应商'), width: 180},
        // 备注给更大的 width：autoFillWidth 是按列宽比例放大，不写就会被压得很窄
        {field: 'ExtendVal1', title: t('备注'), width: 360},
    ], [t]);

    /** 行操作走右键菜单：GridTable 是 canvas 渲染，单元格里放不了按钮 */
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
            else if (info.menuKey === 'deleteRow') removeRowAt(index);
        },
    }), [disabled, copyRow, insertRowAfter, removeRowAt, t]);

    return (
        <div>
            {!disabled && (
                <div style={{marginBottom: 8}}>
                    <Button size="small" icon={<PlusOutlined/>} onClick={addBlankRow}>{t("新增辅料")}</Button>
                </div>
            )}
            {/*
             * 高度按行数算，必须和上面传下去的 rowHeight / headerRowHeight 用同一组常数：
             * 之前这里按「表头 40 + 行 36」估算，比表格实际的 32 + 28 每行多出 8px，
             * 行数一多就在表格下面拖出一大块空白（最大差 60px 以上）。
             */}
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
