import type {AppColumnDef} from '@/components/grid-table';
import {
    KNIT_COMPLETE_QTY_COLUMNS,
    PLAN_LOAD_LIST_COLUMNS,
    PLAN_LOAD_ORDER_DETAIL_COLUMNS,
    PLAN_LOAD_ORDER_SETTING_COLUMNS,
} from '../V0309/columns';

export {
    KNIT_COMPLETE_QTY_COLUMNS,
    PLAN_LOAD_LIST_COLUMNS,
    PLAN_LOAD_ORDER_DETAIL_COLUMNS,
    PLAN_LOAD_ORDER_SETTING_COLUMNS,
};

const CENTER = {textAlign: 'center' as const};

const BASE_ORDER_COLUMNS: AppColumnDef[] = [
    {field: 'ProjectTypeName', title: '订单类型', width: 92, filterType: 'enum', style: CENTER},
    {field: 'OrderCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'ProductCode', title: '物料号', width: 110, filterType: 'text'},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'OrderDate', title: '订单日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'DeliveryDate', title: '走货期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    // 开始 / 结束是一个区间：面板里合成一条「起止日期」，判的是与所选区间相交
    {field: 'StartDate', title: '开始日期', width: 112, dataType: 'date', filterType: 'date', filterRangeEnd: 'EndDate', filterTitle: '起止日期', style: CENTER},
    {field: 'EndDate', title: '结束日期', width: 112, dataType: 'date', style: CENTER},
    {field: 'Color', title: '颜色', width: 86, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 76, filterType: 'text', style: CENTER},
];

export const PLAN_LOAD_SEW_WEEK_DETAIL_COLUMNS: AppColumnDef[] = [
    ...BASE_ORDER_COLUMNS,
    {field: 'WorkDate', title: '日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'Qty', title: '数量', width: 84, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Gs', title: '单件工时', width: 96, dataType: 'double', precision: 2, filterType: 'number'},
    {field: 'SewRate', title: '缝制效率', width: 96, dataType: 'double', precision: 2, filterType: 'number'},
    {field: 'SewWt', title: '缝制工时', width: 96, dataType: 'double', precision: 2, filterType: 'number'},
    {field: 'PlanGroup', title: '缝制分类', width: 100, filterType: 'text'},
    {field: 'SrcPlanGroup', title: '原分类', width: 100, filterType: 'text'},
];

export const ORDER_PO_COLUMNS: AppColumnDef[] = [
    {field: 'OrderCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'ProductCode', title: '物料编码', width: 110, filterType: 'text'},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 86, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 76, filterType: 'text', style: CENTER},
    {field: 'Qty', title: '数量', width: 84, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'DeliveryDate', title: '交期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'PO', title: 'PO', width: 130, filterType: 'text'},
    {field: 'Country', title: '国家', width: 90, filterType: 'text'},
    {field: 'CreateUser', title: '创建人', width: 90, filterType: 'text'},
    {field: 'CreateTime', title: '创建时间', width: 150, dataType: 'datetime', filterType: 'date'},
];
