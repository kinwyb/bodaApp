import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef} from 'react';
import {EditableTable, type EditableTableApi} from '@/components/editable-table';
import type {AppColumnDef, GridTableEditableCellInfo} from '@/components/grid-table';
import {toStringOrEmpty} from '@/utils';
import {formatCost} from '../constants';
import {managerCostChainOf} from '../costMath';
import {createManagerRow} from '../rows';
import {ANTD_NUMBER_EDITOR, ensureQuotationEditors} from '../tableSupport';
import type {ManagerRow} from '../types';

/** 经营费用表对外只暴露这一种行对象 */
export type ManagerCostTableApi = EditableTableApi<ManagerRow>;

type Props = {
    value: ManagerRow[];
    onChange: (rows: ManagerRow[]) => void;
    /** 生产成本合计（第一行「生产成本合计」的金额，也是第 2 行起算比例的基数） */
    totalCost: number;
    editable?: boolean;
};

/** 第一行的固定名称（旧站按这个字符串判「这是合计行」，没有比例输入框） */
const TOTAL_ROW_NAME = '生产成本合计';

const FIELDS = ['Value', 'Memo'] as const satisfies ReadonlyArray<keyof ManagerRow & string>;

/**
 * 经营费用表。
 *
 * 行由后端给出（费用类型固定），界面只放开「比例」与备注：
 * 第 2~4 行取上一行**计算后**合计的百分比，第 5、6 行取除数 —— 规则见 `costMath.managerCostChainOf`。
 * 第一行「生产成本合计」是明细汇总，没有比例。
 */
export const ManagerCostTable = forwardRef<ManagerCostTableApi, Props>(function ManagerCostTable(
    {value, onChange, totalCost, editable = true},
    ref,
) {
    const tableRef = useRef<ManagerCostTableApi | null>(null);

    useEffect(() => {
        ensureQuotationEditors();
    }, []);

    useImperativeHandle(ref, () => ({
        getRows: () => tableRef.current?.getRows() ?? [],
        addRow: () => '',
        updateRow: (rowId, patch) => tableRef.current?.updateRow(rowId, patch) ?? false,
        applyRow: (rowId, fields) => tableRef.current?.applyRow(rowId, fields) ?? false,
        removeRow: async () => false,
        setRows: (rows) => tableRef.current?.setRows(rows),
    }));

    /** 合计行没有比例，点它不该进编辑态 */
    const canEditCell = useCallback((info: GridTableEditableCellInfo) => {
        const row = info.record as ManagerRow | undefined;
        if (info.field === 'Value' && row?.ManagerName === TOTAL_ROW_NAME) return false;
        return true;
    }, []);

    /** 整条链一次算完：展示与保存都用它，避免中途读回旧的 Cost 字段 */
    const costs = useMemo(() => managerCostChainOf(value, totalCost), [totalCost, value]);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'ManagerName', title: '费用类型', width: 240},
        {field: 'Value', title: '比例(%)', width: 140, style: {textAlign: 'right'}},
        {
            field: 'Cost',
            title: '费用合计',
            width: 200,
            style: {textAlign: 'right'},
            // 就地算，不另外投影一份行数据：投影会换掉行对象，编辑中的格子找不到锚点。
            // 合计行按**名称**认（旧站也是 `ManagerName === '生产成本合计'`），不是按行号
            fieldFormat: (record) => {
                const row = record as ManagerRow;
                if (toStringOrEmpty(row.ManagerName) === TOTAL_ROW_NAME) return formatCost(totalCost);
                const index = value.findIndex((item) => item.__key === row.__key);
                if (index < 0) return '';
                return formatCost(costs[index]);
            },
        },
        // 备注不给 `fillRemaining`：这张表按精确列宽排（配合 autoFillWidth=false），右侧留白
        {field: 'Memo', title: '备注', width: 260},
    ], [costs, totalCost, value]);

    const editors = useMemo<Record<string, string | true>>(() => ({
        Value: ANTD_NUMBER_EDITOR,
    }), []);

    const createRow = useCallback((key: string) => createManagerRow(key), []);

    const handleChange = useCallback((rows: ManagerRow[]) => {
        rows.forEach((row) => {
            const text = toStringOrEmpty(row.Value).trim();
            row.Value = text && Number.isFinite(Number(text)) ? String(Number(text)) : text;
        });
        onChange(rows);
    }, [onChange]);

    return (
        <EditableTable
            ref={tableRef}
            value={value}
            fields={FIELDS}
            columns={columns}
            editors={editors}
            autoFillWidth={false}
            canEditCell={canEditCell}
            onChange={handleChange}
            onDelete={async () => false}
            createRow={createRow}
            editable={editable}
            canAddRemove={false}
            growWithRows
        />
    );
});
