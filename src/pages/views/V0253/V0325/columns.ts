import type {AppColumnDef} from '@/components/grid-table';
import {formatNumber} from '@/utils';

/**
 * 订单计划节点(分批)列定义（页面与界面桥共用一份）。
 *
 * 顺序与旧客户端 `Views/V0253/V0325.Designer.cs` 的 `VisibleIndex` 逐列一致
 * （0 项目号 … 38 订单周期）；`Title` 对应 `Caption`。
 * `colFZTotalHour` 是旧客户端 GridView 的 UnboundExpression 计算列，
 * 值在 `@/services/planOrderNode` 里按同一公式算好写进行数据。
 */
const DATE_WIDTH = 120;

export const COLUMNS: AppColumnDef[] = [
    {field: 'ProjectCode', title: '项目号', width: 110, filterType: 'text', sortable: true},
    {field: 'OrderCode', title: '订单号', width: 120, filterType: 'text', sortable: true},
    {field: 'ProjectTypeName', title: '订单状态', width: 110, filterType: 'enum', sortable: true},
    {field: 'StyleCode', title: '款号', width: 110, filterType: 'text', sortable: true},
    {field: 'ProductCode', title: '物料编码', width: 110, filterType: 'text', sortable: true},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text', sortable: true},
    {field: 'Color', title: '颜色', width: 80, filterType: 'text', sortable: true},
    {field: 'Size', title: '尺码', width: 70, filterType: 'text', sortable: true},
    {field: 'SewGroup', title: '缝制产线分组', width: 120, filterType: 'enum', sortable: true},
    {field: 'StartDate', title: '开始日期', width: DATE_WIDTH, dataType: 'date', filterType: 'date', sortable: true},
    {field: 'EndDate', title: '结束日期', width: DATE_WIDTH, dataType: 'date', filterType: 'date', sortable: true},
    {field: 'Qty', title: '剩余数量', width: 90, dataType: 'int', aggregate: 'sum', sortable: true},
    {
        field: 'KnitWt',
        title: '单件织造工时(s)',
        width: 130,
        dataType: 'double',
        fieldFormat: (record) => formatNumber(record.KnitWt, 2),
        sortable: true,
    },
    {
        field: 'DyeWg',
        title: '单件染色克重(g)',
        width: 130,
        dataType: 'double',
        fieldFormat: (record) => formatNumber(record.DyeWg, 2),
        sortable: true,
    },
    {
        field: 'SewWt',
        title: '单件缝制工时(s)',
        width: 130,
        dataType: 'double',
        fieldFormat: (record) => formatNumber(record.SewWt, 2),
        sortable: true,
    },
    {
        field: 'colFZTotalHour',
        title: '缝制总工时(含效率h)',
        width: 160,
        dataType: 'double',
        fieldFormat: (record) => formatNumber(record.colFZTotalHour, 2),
        aggregate: 'sum',
        sortable: true,
    },
    {field: 'KnitStartDate', title: '织造开始时间', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'RealKnitStartDate', title: '织造计划开始', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'KnitEndDate', title: '织造结束时间', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'RealKnitEndDate', title: '织造计划结束', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'KnitRate', title: '织造效率', width: 90, dataType: 'double', sortable: true},
    {field: 'KnitDays', title: '织造周期', width: 90, dataType: 'int', sortable: true},
    {field: 'DyeStartDate', title: '染色开始', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'RealDyeStartDate', title: '染色计划开始', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'DyeEndDate', title: '染色结束', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'RealDyeEndDate', title: '染色计划结束', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'DyeRate', title: '染色效率', width: 90, dataType: 'double', sortable: true},
    {field: 'DyeDays', title: '染色周期', width: 90, dataType: 'int', sortable: true},
    {field: 'SewStartDate', title: '缝制开始', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'RealSewStartDate', title: '缝制计划开始', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'SewEndDate', title: '缝制结束', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'RealSewEndDate', title: '缝制计划结束', width: DATE_WIDTH, dataType: 'date', sortable: true},
    {field: 'SewRate', title: '缝制效率', width: 90, dataType: 'double', sortable: true},
    {field: 'SewDays', title: '缝制周期', width: 90, dataType: 'int', sortable: true},
    {field: 'ErrChecked', title: '是否异常', width: 90, dataType: 'boolean', filterType: 'boolean', sortable: true},
    {field: 'ErrMsg', title: '异常消息', width: 200, filterType: 'enum', sortable: true},
    {field: 'UpdateTime', title: '更新时间', width: 160, dataType: 'datetime', sortable: true},
    {field: 'OrgName', title: '组织名称', width: 100, filterType: 'enum', sortable: true},
    {field: 'OrderDays', title: '订单周期', width: 90, dataType: 'int', sortable: true},
];
