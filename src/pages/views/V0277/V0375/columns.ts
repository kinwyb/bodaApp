/**
 * V0375 两张上表的列定义（页面与界面桥共用同一份）。
 *
 * 下方矩阵三张表（子项物料 / 配色 / 配码）的列在共享组件
 * `components/nc/bomMatrix/columns.ts` 里，不在这里重复。
 */

import type {AppColumnDef} from '@/components/grid-table';

/**
 * 工艺包主表（C# processPackView）：只读、无分组，顺序按 VisibleIndex。
 * 一行一个工艺包版本，选中哪一行决定右侧物料表看哪个包。
 * 列上配了 filterType，FilterTable 提供列头筛选（纯前端收窄，不查库）。
 */
export const PACK_COLUMNS: AppColumnDef[] = [
    {field: 'DesignStyleID', title: '打样单号', width: 117, minWidth: 100, filterType: 'text'},
    {field: 'DesignType', title: '打样类型', width: 117, minWidth: 90, filterType: 'enum'},
    {field: 'OrderCode', title: '订单号', width: 117, minWidth: 100, filterType: 'text'},
    {field: 'StyleCode', title: '款号', width: 117, minWidth: 100, filterType: 'text'},
    {field: 'ProductName', title: '款式名称', width: 151, minWidth: 120, filterType: 'text'},
    {field: 'Version', title: '版本号', width: 63, minWidth: 60, filterType: 'text'},
];

/**
 * 工艺包物料表（C# dataView1，开了自动筛选行）：选中哪一行决定下方看哪份 BOM 矩阵。
 * MaterialType=3（缝制）的行部件名称由页面补成「成衣」（C# parseMaterialData）。
 */
export const MATERIAL_COLUMNS: AppColumnDef[] = [
    {field: 'Part', title: '部件名称', minWidth: 100, filterType: 'text'},
    {field: 'MaterialCode', title: '物料编码', minWidth: 120, filterType: 'text'},
    {field: 'MaterialName', title: '物料名称', minWidth: 140, filterType: 'text'},
];
