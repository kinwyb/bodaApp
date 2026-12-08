import type {AppColumnDef} from '@/components/grid-table';

/**
 * 缝制工艺列表列。
 *
 * 顺序与旧站 0e23 模块的 el-table 逐列一致，列宽沿用旧值。
 * 旧站没有序号列、没有状态列，这里也不额外加。
 */
export function buildSewProcessColumns(): AppColumnDef[] {
    return [
        {field: 'CreateTime', title: '创建时间', width: 140, dataType: 'datetime'},
        {field: 'CreateUser', title: '创建人', width: 90},
        {field: 'OrderCode', title: '订单号', width: 150},
        {field: 'StyleCode', title: '款号', width: 100, sortable: true},
        {field: 'ProductType', title: '样品类型', width: 90},
        {field: 'ProductName', title: '款名称', minWidth: 100, fillRemaining: true},
        {field: 'SewProcessName', title: '工艺名称', width: 180},
        {field: 'Color', title: '颜色', width: 100},
        {field: 'Size', title: '尺码', width: 70},
        {field: 'Version', title: '版本', width: 70},
        {field: 'UpdateTime', title: '更新时间', width: 140, dataType: 'datetime'},
        {field: 'UpdateUser', title: '更新人', width: 90},
    ];
}
