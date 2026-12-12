import type {AppColumnDef} from '@/components/grid-table';
import {createPageTranslator} from '@/i18n';
import {toStringOrEmpty} from '@/utils';

const t = createPageTranslator('V0386_V0387_V0428');

/**
 * 财务报价列表列。
 *
 * 与销售报价的差别（照旧站 `#/dayang/financeQuotation`）：
 * 没有「提交」勾选与创建/更新信息，多了「生产成本」，按钮叫「驳回」。
 * `filterType` 的选法与销售列表一致（text / enum / boolean / date / number）。
 */
export function buildFinanceColumns(): AppColumnDef[] {
    return [
        {field: 'CheckUser', title: '提交人', width: 75, filterType: 'enum'},
        {field: 'CheckTime', title: '提交时间', width: 140, dataType: 'datetime', filterType: 'date'},
        {field: 'OrderCode', title: '订单号', width: 120, filterType: 'text'},
        {field: 'StyleCode', title: '款号', width: 100, sortable: true, filterType: 'text'},
        {
            field: 'IsAudit',
            title: '是否审核',
            width: 70,
            dataType: 'boolean',
            style: {textAlign: 'center'},
            filterType: 'boolean'
        },
        {
            field: 'DesignStyleID',
            title: '来源单据号',
            width: 100,
            style: {textAlign: 'center'},
            filterType: 'text',
            fieldFormat: (record) => toStringOrEmpty((record as Record<string, unknown>).DesignStyleID) || t('自制报价'),
        },
        {field: 'ProductName', title: '款名称', width: 150, filterType: 'text'},
        {field: 'DesignTypeName', title: '样品类别', width: 80, filterType: 'enum'},
        {field: 'Color', title: '颜色', width: 150},
        {field: 'Size', title: '尺码', width: 60},
        {field: 'Weight', title: '下机克重', width: 80, style: {textAlign: 'right'}},
        {field: 'BaseCost', title: '生产成本', width: 100, style: {textAlign: 'right'}},
        {field: 'Ywy', title: '业务员', width: 70, filterType: 'text'},
        {field: 'Department', title: '业务部门', width: 110, filterType: 'enum'},
        {field: 'AuditUser', title: '审核人', width: 70, filterType: 'text'},
        {field: 'AuditTime', title: '审核时间', width: 140, dataType: 'datetime', filterType: 'date'},
    ];
}
