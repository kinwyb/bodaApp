import type {TableReadApi} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import type {AutoPlanRow} from './types';

type GanttTableContext = {
    rows: AutoPlanRow[];
    activeRowID: string;
    selectRow: (rowID: string) => void;
};

/**
 * 甘特图任务条 → 界面桥可读表格。
 *
 * 甘特图不是 GridTable，但 agent 需要的行号 / 主键 / 选中语义完全一致，
 * 所以在页面侧做一个只读适配器，复用 `createTableBridge` 的取数与列目录。
 */
export function createGanttPlanTableApi(read: () => GanttTableContext): TableReadApi {
    const findIndex = (rowID: string) =>
        read().rows.findIndex((row) => toStringOrEmpty(row.ID) === rowID);

    return {
        getDisplayInfo: () => ({rowCount: read().rows.length, sorts: [], grouped: false}),
        getRowByIndex: (index) => {
            const record = read().rows[index];
            if (!record) return undefined;
            return {
                rowIndex: index,
                rowKey: toStringOrEmpty(record.ID),
                record,
                isSummaryRow: false,
                isGroupRow: false,
            };
        },
        getRowByKey: (key) => {
            const index = findIndex(key);
            if (index < 0) return undefined;
            return {
                rowIndex: index,
                rowKey: key,
                record: read().rows[index],
                isSummaryRow: false,
                isGroupRow: false,
            };
        },
        getActiveRow: () => {
            const index = findIndex(read().activeRowID);
            if (index < 0) {
                return {
                    record: undefined,
                    row: -1,
                    rowIndex: -1,
                    rowKey: '',
                    isSummaryRow: false,
                    isGroupRow: false,
                };
            }
            const record = read().rows[index];
            return {
                record,
                row: index + 1,
                rowIndex: index,
                rowKey: toStringOrEmpty(record.ID),
                isSummaryRow: false,
                isGroupRow: false,
            };
        },
        getSelection: () => {
            const index = findIndex(read().activeRowID);
            return {
                rows: index < 0 ? [] : [read().rows[index]],
                cells: [],
                activeCell: null,
            };
        },
        selectRowsByKeys: (keys) => {
            const key = keys.find((item) => findIndex(item) >= 0);
            if (!key) return 0;
            read().selectRow(key);
            return 1;
        },
    };
}
