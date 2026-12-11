import type {AppColumnDef} from '@/components/grid-table/columnBuilder.ts';
import {YupaiMachineSizeColumn} from "@/api/modules/yupai.ts";

/**
 * 「预排汇总」列定义。
 *
 * 顺序照旧客户端 `V0282.Designer.cs` 的 `VisibleIndex` 排（产地与出货月份都是 0，
 * 出货月份是分组列、排在更前）；`XDMonth`（下单月份）是**界面派生列**，
 * 后端不返回，由页面按 `QRDate` 算成 `YYYY-MM` 后塞进记录（对应旧客户端的
 * `UnboundExpression = Concat(GetYear([QRDate]),'-',PadLeft(GetMonth([QRDate]),2,'0'))`）。
 */
export const PRESCHEDULE_COLUMNS: AppColumnDef[] = [
    {
        field: 'ZHMonth',
        title: '出货月份',
        width: 100,
        // 旧客户端 GroupCount = 1 且按它升序分组，进来就是收起的分组表
        group: true,
        sortable: 'asc',
    },
    {field: 'WorkPlace', title: '产地', width: 90, filterType: 'enum'},
    {field: 'YPDate', title: '预排日期', width: 100, dataType: 'date', sortable: true, filterType: 'date'},
    {field: 'Ywy', title: '业务员', width: 85, filterType: 'enum'},
    {field: 'OrderCode', title: '订单号', width: 110, filterType: 'text'},
    {field: 'Qty', title: '总数量', width: 90, dataType: 'int', sortable: true},
    {field: 'Number', title: '款式数量', width: 85, dataType: 'int', sortable: true, aggregate: 'sum'},
    {field: 'StyleCode', title: '款号', width: 110, filterType: 'text'},
    {field: 'ProduceName', title: '款式描述', width: 150, filterType: 'text'},
    {field: 'Color', title: '预估颜色', width: 140},
    {field: 'HDWorkName', title: '后道主工序', width: 100, filterType: 'enum'},
    {field: 'XDMonth', title: '下单月份', width: 100, sortable: true},
    {field: 'JHDate', title: '计划下单期', width: 105, dataType: 'date', filterType: 'date'},
    {field: 'QRDate', title: '确认下单期', width: 105, dataType: 'date', filterType: 'date'},
    {field: 'WCDate', title: '尾查期', width: 100, dataType: 'date'},
    {field: 'ZHDate', title: '走货期', width: 100, dataType: 'date', filterType: 'date'},
    {field: 'XDRate', title: '下单把握率', width: 100, style: {textAlign: 'right'}},
    {field: 'Memo', title: '备注', width: 180},
    {field: 'YLDate', title: '原料可下单期', width: 115, dataType: 'date'},
    {field: 'FLDate', title: '辅料可下单期', width: 115, dataType: 'date'},
    {field: 'MCycle', title: '中码下机时间', width: 115},
    {field: 'MWeight', title: '中码下机克重', width: 115, style: {textAlign: 'right'}},
    {field: 'MSewWt', title: '缝制工时', width: 95, dataType: 'double'},
    ...YupaiMachineSizeColumn,
    {field: 'CreateTime', title: '创建时间', width: 150, dataType: 'datetime'},
    {field: 'CreateUser', title: '创建人', width: 90},
    {field: 'UpdateTime', title: '最后修改时间', width: 150, dataType: 'datetime'},
    {field: 'UpdateUser', title: '最后修改人', width: 100},
];
