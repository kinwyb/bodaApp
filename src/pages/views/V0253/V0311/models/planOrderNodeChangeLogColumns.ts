import type {AppColumnDef, AppColumnLeafDef} from '@/components/grid-table';
import {pickColumn} from '../columns';

/**
 * 计划订单节点修改日志列（旧客户端 `Views/Dialog/V0311/PlanOrderNodeChangeLogForm.Designer.cs`）。
 *
 * 顺序按 `VisibleIndex`（0 更新人 … 43 组织名称）。与主表复用同一份列配置，
 * 只覆盖弹窗里的差异、并去掉 `filterType`（弹窗表格不需要筛选）：
 * - 弹窗第一列是「更新人」（主表没有这一列）；
 * - 弹窗的 `EndDate` 叫「结束日期」（主表叫「计划结束日期」）；
 * - 主表左冻结的日期锁定 / 织造组织名称 / 业务员三列，弹窗里没有。
 */
function logColumn(field: string, override?: Partial<AppColumnLeafDef>): AppColumnLeafDef {
    const column = {...pickColumn(field, override)};
    delete column.filterType;
    return column;
}

export const CHANGE_LOG_COLUMNS: AppColumnDef[] = [
    {field: 'UpdateUser', title: '更新人', width: 90, sortable: true},
    logColumn('UpdateTime'),
    logColumn('OrderCode'),
    logColumn('OrderStatusName'),
    logColumn('StyleCode'),
    logColumn('ProductCode'),
    logColumn('ProductName'),
    logColumn('Qty'),
    logColumn('QRDate'),
    logColumn('CompleteDate'),
    logColumn('StartDate'),
    logColumn('EndDate', {title: '结束日期'}),
    logColumn('SewMainWork'),
    logColumn('SewGroup'),
    logColumn('KnitWt'),
    logColumn('colZZZTime'),
    logColumn('DyeWg'),
    logColumn('colRSZWeight'),
    logColumn('SewWt'),
    logColumn('colFZZTime'),
    logColumn('YLDate'),
    logColumn('YLZLDate'),
    logColumn('YLDHDate'),
    logColumn('KnitStartDate'),
    logColumn('KnitEndDate'),
    logColumn('KnitRate'),
    logColumn('KnitDays'),
    logColumn('DyeStartDate'),
    logColumn('DyeEndDate'),
    logColumn('DyeRate'),
    logColumn('DyeDays'),
    logColumn('FLDate'),
    logColumn('colFLDCDate'),
    logColumn('SewStartDate'),
    logColumn('SewEndDate'),
    logColumn('SewRate'),
    logColumn('SewDays'),
    logColumn('BZFLDate'),
    logColumn('colBZRKDate'),
    logColumn('OrderDays'),
    logColumn('NodeDays'),
    logColumn('ErrChecked'),
    logColumn('ErrMsg'),
    logColumn('OrgName'),
];
