import type {DyOrderRow} from '@/api';
import type {AppColumnDef} from '@/components/grid-table';
import {CHECK_STATUS_LABELS, YP_LEVEL_LABELS} from './constants';

/** 勾选类布尔列的显示：不管后端给 true/false 还是 1/0，都只认真值 */
const yesMark = (value: unknown): string => (value ? '√' : '');

/**
 * 打样单主列表列定义。
 *
 * 36 个数据列的顺序与旧系统**逐列一致**（创建日期 → 更新日期），改动顺序会让
 * 用惯了旧界面的人找不到列，不是纯样式问题。
 *
 * 列宽沿用旧值：旧界面就是按这些宽度排的，改宽会把「单据编号 / 打样单号」
 * 这类短列挤出屏幕。
 */
export const COLUMNS: AppColumnDef[] = [
    {field: 'CreateTime', title: '创建日期', width: 140, dataType: 'date', sortable: true, filterType: 'date'},
    {field: 'SubmitTime', title: '发布日期', width: 140, dataType: 'date', sortable: true},
    {field: 'DyBillCode', title: '单据编号', width: 90},
    {
        field: 'Status',
        title: '单据状态',
        width: 70,
        dataType: 'tag',
        style: {textAlign: 'center'},
        tagMap: {
            '0': {label: '未发布', color: '#1677ff'},
            '1': {label: '已发布', color: '#cf1322'},
        },
    },
    {field: 'StyleCode', title: '打样单号', width: 100, sortable: true},
    {field: 'ProductName', title: '款式名称', width: 180},
    {field: 'WorkPlace', title: '生产基地', width: 80, filterType: 'enum'},
    {field: 'ScanProcess', title: '打样进度', width: 100, filterType: 'enum'},
    {
        field: 'YPLevel',
        title: '样品等级',
        width: 70,
        filterType: 'enum',
        fieldFormat: (record: DyOrderRow) => YP_LEVEL_LABELS[String(record.YPLevel)] ?? String(record.YPLevel ?? ''),
    },
    {field: 'SimpleTypeName', title: '样品类别', width: 100, filterType: 'enum'},
    {field: 'Customer', title: '客户代号', width: 80},
    {field: 'JJ', title: '是否加急', width: 60, style: {textAlign: 'center'}},
    {field: 'StyleLevel', title: '款式难度', width: 60, style: {textAlign: 'center'}, filterType: 'enum'},
    {field: 'ProductType', title: '产品类型', width: 70, filterType: 'enum'},
    {
        field: 'IsAudit',
        title: '是否审核',
        width: 60,
        style: {textAlign: 'center'},
        fieldFormat: (record: DyOrderRow) => yesMark(record.IsAudit),
    },
    {
        field: 'IsSign',
        title: '是否签字',
        width: 60,
        style: {textAlign: 'center'},
        fieldFormat: (record: DyOrderRow) => yesMark(record.IsSign),
    },
    {
        field: 'IsDispatch',
        title: '是否派工',
        width: 60,
        style: {textAlign: 'center'},
        fieldFormat: (record: DyOrderRow) => yesMark(record.IsDispatch),
    },
    {
        field: 'HasPrice',
        title: '是否维护工价',
        width: 80,
        style: {textAlign: 'center'},
        fieldFormat: (record: DyOrderRow) => yesMark(record.HasPrice),
    },
    {
        field: 'CheckStatus',
        title: '核板是否合格',
        width: 90,
        style: {textAlign: 'center'},
        fieldFormat: (record: DyOrderRow) => CHECK_STATUS_LABELS[String(record.CheckStatus)] ?? '',
    },
    {
        field: 'TDCheckStatus',
        title: 'TD确认品质',
        width: 90,
        style: {textAlign: 'center'},
        fieldFormat: (record: DyOrderRow) => CHECK_STATUS_LABELS[String(record.TDCheckStatus)] ?? '',
    },
    {
        field: 'CustomCheckStatus',
        title: '客户确认品质',
        width: 100,
        style: {textAlign: 'center'},
        fieldFormat: (record: DyOrderRow) => CHECK_STATUS_LABELS[String(record.CustomCheckStatus)] ?? '',
    },
    {field: 'EndDate', title: '样品交期', width: 100, dataType: 'date'},
    {field: 'PlanEndDate', title: '研发计划交期', width: 110, dataType: 'date'},
    {field: 'DiffcultyName', title: '难度系数', width: 80},
    {field: 'DyUser', title: '打样师傅', width: 80, filterType: 'enum'},
    {
        field: 'Qty',
        title: '数量',
        width: 70,
        dataType: 'int',
        sortable: true,
        style: {textAlign: 'right'},
    },
    {field: 'CreateUser', title: '创建人', width: 80},
    {field: 'Ywy', title: '业务员', width: 80, filterType: 'enum'},
    {field: 'YwyDepartment', title: '部门名称', width: 100},
    {field: 'AuditUser', title: '审核人', width: 80},
    {field: 'AuditTime', title: '审核日期', width: 110, dataType: 'date'},
    {field: 'SignUser', title: '签字人', width: 80},
    {field: 'SignTime', title: '签字日期', width: 110, dataType: 'date'},
    {field: 'TDUser', title: '指派TD', width: 80},
    {field: 'UpdateUser', title: '更新人', width: 80},
    {field: 'UpdateTime', title: '更新日期', width: 140, dataType: 'date', sortable: true},
];

/**
 * 「导出数据」用的列映射：旧系统导出的是 32 列、原值、xlsx。
 *
 * 屏幕上是 36 列（多出「单据状态 / 是否加急 / 款式难度 / 更新人 / 更新日期」），
 * 导出沿用旧口径而不是屏幕列，否则下游对账模板对不上。
 */
export const EXPORT_HEADERS: Array<[string, string]> = [
    ['创建日期', 'CreateTime'],
    ['发布日期', 'SubmitTime'],
    ['单据编号', 'DyBillCode'],
    ['订单号', 'OrderCode'],
    ['打样单号', 'StyleCode'],
    ['款式名称', 'ProductName'],
    ['生产基地', 'WorkPlace'],
    ['打样进度', 'ScanProcess'],
    ['样品等级', 'YPLevel'],
    ['样品类别', 'SimpleTypeName'],
    ['客户代号', 'Customer'],
    ['产品类型', 'ProductType'],
    ['是否审核', 'IsAudit'],
    ['是否签字', 'IsSign'],
    ['是否派工', 'IsDispatch'],
    ['是否维护工价', 'HasPrice'],
    ['核板是否合格', 'CheckStatus'],
    ['TD确认合格', 'TDCheckStatus'],
    ['客户确认品质', 'CustomCheckStatus'],
    ['样品交期', 'EndDate'],
    ['研发计划交期', 'PlanEndDate'],
    ['难度系数', 'DiffcultyName'],
    ['打样师傅', 'DyUser'],
    ['数量', 'Qty'],
    ['创建人', 'CreateUser'],
    ['业务员', 'Ywy'],
    ['部门名称', 'YwyDepartment'],
    ['审核人', 'AuditUser'],
    ['审核时间', 'AuditTime'],
    ['签字人', 'SignUser'],
    ['签字时间', 'SignTime'],
    ['指派TD', 'TDUser'],
];
