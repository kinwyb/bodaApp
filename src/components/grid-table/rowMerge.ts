/**
 * 行内横向合并：把同一行里连续的几列并成一格。
 *
 * 与 `mergeGroups`（纵向按行合并）互补：这里只处理「这一行」的横向跨列，
 * 典型场景是产能表的「实际产能」行——Z/Y/A/R/L 五列其实只有一个值。
 *
 * 页面只声明字段组，不接触 VTable 的 `customMergeCell`：
 *
 * ```tsx
 * mergeRowCells={({record}) => record.IsActualCapacity ? [
 *   {fields: ['WeekName', 'WeekStartDate', 'WeekEndDate']},
 *   {fields: ['11Z', '11Y', '11A', '11R', '11L']},
 * ] : undefined}
 * ```
 *
 * `fields` 必须是在表格里连续排列的列；不连续时只合并连续的那一段。
 */
export type RowCellMergeGroup = {
    fields: string[];
};

export type RowCellMergeHook = (args: {
    record: Record<string, unknown>;
    /** 数据行下标（不含表头，0 起） */
    rowIndex: number;
}) => RowCellMergeGroup[] | undefined;
