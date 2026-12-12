import type {AppColumnDef} from '@/components/grid-table';
import {createPageTranslator} from '@/i18n';
import {toStringOrEmpty} from '@/utils';

const t = createPageTranslator('V0386_V0387_V0427');

/**
 * 销售报价列表列。
 *
 * 顺序与旧站 `#/dayang/salesQuotation` 的 el-table 逐列一致，列宽沿用旧值。
 * 「提交 / 审核」两列旧站是绿勾，这里用 boolean 列的复选框表示。
 *
 * `filterType` 决定 FilterTable 工具栏的筛选面板收哪些列（不配就不参与筛选）：
 * 编码 / 名称类用 text，人员 / 类别 / 状态用 enum（候选从当前页数据去重），
 * 布尔勾选用 boolean（单选是 / 否），时间用 date，克重用 number 区间。
 */
export function buildSaleColumns(): AppColumnDef[] {
    return [
        {field: 'CreateTime', title: '创建时间', width: 140, dataType: 'datetime', filterType: 'date'},
        {field: 'CreateUser', title: '创建人', width: 75, filterType: 'enum'},
        {field: 'OrderCode', title: '订单号', width: 120, filterType: 'text'},
        {field: 'StyleCode', title: '款号', width: 90, sortable: true, filterType: 'text'},
        {
            field: 'IsCheck',
            title: '提交',
            width: 50,
            dataType: 'boolean',
            style: {textAlign: 'center'},
            filterType: 'boolean'
        },
        {
            field: 'IsAudit',
            title: '审核',
            width: 50,
            dataType: 'boolean',
            style: {textAlign: 'center'},
            filterType: 'boolean'
        },
        {
            field: 'DesignStyleID',
            title: '来源单据号',
            width: 90,
            style: {textAlign: 'center'},
            filterType: 'text',
            // 旧站：没有来源单的打样单号就显示「自制报价」
            fieldFormat: (record) => toStringOrEmpty((record as Record<string, unknown>).DesignStyleID) || t('自制报价'),
        },
        {field: 'ProductName', title: '款名称', width: 150, filterType: 'text'},
        {field: 'DesignTypeName', title: '样品类别', width: 80, filterType: 'enum'},
        {field: 'Color', title: '颜色', width: 150},
        {field: 'Size', title: '尺码', width: 60},
        {field: 'Weight', title: '下机克重', width: 80, style: {textAlign: 'right'}},
        {field: 'Ywy', title: '业务员', width: 70, filterType: 'text'},
        {field: 'Department', title: '业务部门', width: 110, filterType: 'enum'},
        {field: 'CheckUser', title: '提交人', width: 80, filterType: 'text'},
        {field: 'CheckTime', title: '提交时间', width: 140, dataType: 'datetime', filterType: 'date'},
        {field: 'OrderCompleteDate', title: '下单时间', width: 100, dataType: 'date', filterType: 'date'},
        {field: 'UpdateUser', title: '更新人', width: 70, filterType: 'text'},
        {field: 'UpdateTime', title: '更新时间', width: 140, dataType: 'datetime', filterType: 'date'},
        {field: 'AuditUser', title: '审核人', width: 70, filterType: 'text'},
        {field: 'AuditTime', title: '审核时间', width: 140, dataType: 'datetime', filterType: 'date'},
    ];
}
