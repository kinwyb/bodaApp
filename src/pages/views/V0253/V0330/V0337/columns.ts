import type {AppColumnDef} from '@/components/grid-table';

/**
 * 计划列表 / 更换产线弹窗的列，与旧客户端 `PlanListForm.Designer.cs` 一一对应：
 * 排序、项目号、物料号、款号、物料名称、计划数、开始时间、结束日期、计划ID。
 */
export const PLAN_LIST_COLUMNS: AppColumnDef[] = [
    {field: 'RowNo', title: '排序', width: 60, dataType: 'int'},
    {field: 'ProjectCode', title: '项目号', width: 110},
    {field: 'ProductCode', title: '物料号', width: 110},
    {field: 'StyleCode', title: '款号', width: 100},
    {field: 'ProductName', title: '物料名称', width: 140},
    {field: 'Qty', title: '计划数', width: 80, dataType: 'int'},
    {field: 'StartDate', title: '开始时间', width: 150},
    {field: 'EndDate', title: '结束日期', width: 150},
    {field: 'PlanID', title: '计划ID', width: 100},
];

/**
 * 界面桥里的计划表列。
 *
 * 比弹窗多出「产线 / 状态 / 计划描述」，因为甘特图任务条本身包含这些信息，
 * agent 从表里读一行时要能还原用户看到的是哪一条计划。
 */
export const SCHEDULE_COLUMNS: AppColumnDef[] = [
    {field: 'ID', title: '计划数据ID', width: 110},
    {field: 'WorkLineName', title: '产线', width: 100},
    {field: 'Description', title: '计划描述', width: 180},
    {field: 'ProjectCode', title: '项目号', width: 110},
    {field: 'ProductCode', title: '物料号', width: 110},
    {field: 'StyleCode', title: '款号', width: 100},
    {field: 'ProductName', title: '物料名称', width: 140},
    {field: 'Qty', title: '计划数', width: 80, dataType: 'int'},
    {field: 'StartDate', title: '开始时间', width: 150},
    {field: 'EndDate', title: '结束时间', width: 150},
    {field: 'PlanEndDate', title: '最晚结束', width: 110},
    {field: 'Status', title: '状态', width: 100, fieldFormat: (value) => {
        const status = Number(value);
        return status === 0 ? '正常' : status === 1 ? '超出计划结束' : status === 2 ? '警告' : '占用';
    }},
    {field: 'RowNo', title: '排序', width: 60, dataType: 'int'},
];
