import type {AppColumnDef} from '@/components/grid-table';

// 弹窗列
// ============================================================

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

export const PLAN_LOAD_WEEK_DETAIL_COLUMNS: AppColumnDef[] = [
    ...BASE_ORDER_COLUMNS,
    {field: 'WorkDate', title: '日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'Qty', title: '数量', width: 84, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Gs', title: '单件工时', width: 96, dataType: 'double', precision: 2, filterType: 'number'},
    {
        field: 'WorkHour',
        title: '工时',
        width: 96,
        dataType: 'double',
        precision: 2,
        filterType: 'number',
        aggregate: 'sum',
    },
    {field: 'PlanGroup', title: '机型', width: 100, filterType: 'text'},
    {field: 'SrcPlanGroup', title: '原机型', width: 100, filterType: 'text'},
    {field: 'OutTag', title: '委外', width: 72, dataType: 'boolean', style: CENTER},
    {field: 'WorkPlace', title: '产地', width: 90, filterType: 'enum'},
    {field: 'OrgName', title: '组织', width: 90, filterType: 'enum'},
];

export const PLAN_LOAD_ORDER_SETTING_COLUMNS: AppColumnDef[] = [
    ...BASE_ORDER_COLUMNS,
    {field: 'Qty', title: '数量', width: 84, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Gs', title: '单件工时', width: 96, dataType: 'double', precision: 2, filterType: 'number'},
    {
        field: 'WorkHour',
        title: '工时',
        width: 96,
        dataType: 'double',
        precision: 2,
        filterType: 'number',
        aggregate: 'sum',
    },
    {field: 'PlanGroup', title: '机型', width: 100, filterType: 'text'},
    {field: 'SrcPlanGroup', title: '原机型', width: 100, filterType: 'text'},
    {field: 'OutTag', title: '委外', width: 72, dataType: 'boolean', style: CENTER},
    {field: 'WorkPlace', title: '产地', width: 90, filterType: 'enum'},
    {field: 'OrgName', title: '组织', width: 90, filterType: 'enum'},
];

export const PLAN_LOAD_ORDER_DETAIL_COLUMNS: AppColumnDef[] = [
    ...BASE_ORDER_COLUMNS,
    {field: 'WeekName', title: '周', width: 100, filterType: 'text', style: CENTER},
    {field: 'Qty', title: '待完成数量', width: 100, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Gs', title: '单件工时', width: 96, dataType: 'double', precision: 2, filterType: 'number'},
    {
        field: 'WorkHour',
        title: '待完成工时',
        width: 108,
        dataType: 'double',
        precision: 2,
        filterType: 'number',
        aggregate: 'sum',
    },
    {field: 'PlanGroup', title: '机型', width: 100, filterType: 'text'},
];

export const KNIT_COMPLETE_QTY_COLUMNS: AppColumnDef[] = [
    {field: 'ProjectCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'ProductCode', title: '物料号', width: 110, filterType: 'text'},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'StyleCode', title: '款号', width: 110, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 86, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 76, filterType: 'text', style: CENTER},
    {field: 'MachCode', title: '机台号', width: 90, filterType: 'text', style: CENTER},
    {field: 'WorkDate', title: '日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'Qty', title: '数量', width: 84, dataType: 'int', filterType: 'number', aggregate: 'sum'},
];

export const PLAN_LOAD_LIST_COLUMNS: AppColumnDef[] = [
    {field: 'BillCode', title: '计划单号', width: 130, filterType: 'text'},
    {field: 'OrderCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'ProductCode', title: '物料号', width: 110, filterType: 'text'},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 86, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 76, filterType: 'text', style: CENTER},
    {field: 'OrderDate', title: '下单期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'DeliveryDate', title: '走货期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    // 开始 / 结束是一个区间：面板里合成一条「起止日期」，判的是与所选区间相交
    {field: 'StartDate', title: '开始日期', width: 112, dataType: 'date', filterType: 'date', filterRangeEnd: 'EndDate', filterTitle: '起止日期', style: CENTER},
    {field: 'EndDate', title: '结束日期', width: 112, dataType: 'date', style: CENTER},
    {field: 'PlanQty', title: '计划数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'OutQty', title: '委外数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'WorkQty', title: '生产数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'CompleteQty', title: '完成数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'WaitQty', title: '待完成数量', width: 108, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Gs', title: '单件工时(s)', width: 106, dataType: 'double', precision: 2, filterType: 'number'},
    {field: 'PlanGroup', title: '机型', width: 100, filterType: 'text'},
    {
        field: 'WaitWorkHour',
        title: '待完成工时(h)',
        width: 118,
        dataType: 'double',
        precision: 2,
        filterType: 'number',
        aggregate: 'sum',
    },
    {field: 'OrgName', title: '组织', width: 90, filterType: 'enum'},
];

export const KNIT_DELIVERY_COLUMNS: AppColumnDef[] = [
    {field: 'ProjectCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'ZZStyleNo', title: '物料号', width: 110, filterType: 'text'},
    {field: 'ZZProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'ZZColor', title: '颜色', width: 86, filterType: 'text'},
    {field: 'ZZSize', title: '尺码', width: 76, filterType: 'text', style: CENTER},
    {field: 'Qty', title: '缝制数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Dsenddate', title: '交期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'zzdishu', title: '底数', width: 84, dataType: 'int', filterType: 'number'},
    {field: 'KnitQty', title: '织造数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
];

export const KNIT_ORDER_DELIVERY_COLUMNS: AppColumnDef[] = [
    {field: 'ProjectCode', title: '项目', width: 130, filterType: 'text'},
    {field: 'OrderCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'StyleCode', title: '款号', width: 110, filterType: 'text'},
    {field: 'ProductCode', title: '物料编码', width: 110, filterType: 'text'},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 86, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 76, filterType: 'text', style: CENTER},
    {field: 'Qty', title: '生产数', width: 90, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'CompleteQty', title: '完成数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'OrderDate', title: '订单日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'DeliveryDate', title: '交货期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    // 开始 / 结束是一个区间：面板里合成一条「起止日期」，判的是与所选区间相交
    {field: 'StartDate', title: '开始日期', width: 112, dataType: 'date', filterType: 'date', filterRangeEnd: 'EndDate', filterTitle: '起止日期', style: CENTER},
    {field: 'EndDate', title: '结束日期', width: 112, dataType: 'date', style: CENTER},
    {field: 'Gs', title: '工时', width: 86, dataType: 'double', precision: 2, filterType: 'number'},
    {field: 'Weight', title: '克重', width: 86, dataType: 'double', precision: 2, filterType: 'number'},
    {field: 'PlanGroup', title: '计划分组', width: 100, filterType: 'text'},
];

export const EXTRA_COMPLETE_COLUMNS: AppColumnDef[] = [
    {field: 'ProductName', title: '物料', width: 180, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 90, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 80, filterType: 'text', style: CENTER},
    {field: 'PlanQty', title: '原计划总数', width: 110, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Qty', title: '额外完成数', width: 110, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {
        field: 'WaitPlanQty',
        title: '总生产数',
        width: 100,
        dataType: 'int',
        filterType: 'number',
        aggregate: 'sum',
    },
];
