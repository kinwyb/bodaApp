import type {AppColumnDef, ColumnTagItemLike} from '@/components/grid-table';
import type {Translate} from '@/i18n';
import {YP_LEVEL_LABELS} from './constants';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

/**
 * 打样单主列表列定义。
 *
 * 36 个数据列的顺序与旧系统**逐列一致**（创建日期 → 更新日期），改动顺序会让
 * 用惯了旧界面的人找不到列，不是纯样式问题。
 *
 * 列宽沿用旧值：旧界面就是按这些宽度排的，改宽会把「单据编号 / 打样单号」
 * 这类短列挤出屏幕。
 *
 * 列定义里有 tag 文案与等级映射，所以用 builder 而不是模块级常量：
 * 语言切换后页面重渲染，列标题和标签会跟着变化；界面桥拿到的也是当前语言。
 */
export function buildDyOrderColumns(t: Translate): AppColumnDef[] {
    const checkTagMap: Record<string, ColumnTagItemLike> = {
        '1': {label: '不合格', color: '#cf1322'},
        '2': {label: '合格', color: '#389e0d'},
    };

    return [
        {field: 'CreateTime', title: '创建日期', width: 130, dataType: 'datetime', sortable: true, filterType: 'date'},
        {field: 'SubmitTime', title: '发布日期', width: 130, dataType: 'datetime', sortable: true},
        {field: 'DyBillCode', title: '单据编号', width: 90},
        {
            field: 'Status',
            title: '单据状态',
            width: 70,
            dataType: 'tag',
            style: {textAlign: 'center'},
            tagUnmapped: 'hide',
            tagMap: {
                '0': {label: '未发布', color: '#cf1322'},
                '1': {label: '已发布', color: '#389e0d'},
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
            fieldFormat: (record: DyOrderList) => t(
                YP_LEVEL_LABELS[String(record.YPLevel)] ?? String(record.YPLevel ?? ''),
            ),
        },
        {field: 'SimpleTypeName', title: '样品类别', width: 100, filterType: 'enum'},
        {field: 'Customer', title: '客户代号', width: 80},
        {field: 'JJ', title: '是否加急', width: 60, style: {textAlign: 'center'}},
        {field: 'StyleLevel', title: '款式难度', width: 60, style: {textAlign: 'center'}, filterType: 'enum'},
        {field: 'ProductType', title: '产品类型', width: 70, filterType: 'enum'},
        {
            field: 'IsAudit',
            title: '审核',
            width: 60,
            style: {textAlign: 'center'},
            dataType: 'boolean',
        },
        {
            field: 'IsSign',
            title: '签字',
            width: 60,
            style: {textAlign: 'center'},
            dataType: 'boolean',
        },
        {
            field: 'IsDispatch',
            title: '派工',
            width: 60,
            style: {textAlign: 'center'},
            dataType: 'boolean',
        },
        {
            field: 'HasPrice',
            title: '维护工价',
            width: 80,
            style: {textAlign: 'center'},
            dataType: 'boolean',
        },
        {
            field: 'CheckStatus',
            title: '核板',
            width: 90,
            dataType: 'tag',
            style: {textAlign: 'center'},
            tagUnmapped: 'hide',
            tagMap: checkTagMap,
        },
        {
            field: 'TDCheckStatus',
            title: 'TD确认品质',
            width: 90,
            dataType: 'tag',
            style: {textAlign: 'center'},
            tagUnmapped: 'hide',
            tagMap: checkTagMap,
        },
        {
            field: 'CustomCheckStatus',
            title: '客户确认品质',
            width: 100,
            dataType: 'tag',
            style: {textAlign: 'center'},
            tagUnmapped: 'hide',
            tagMap: checkTagMap,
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
        {field: 'AuditTime', title: '审核日期', width: 140, dataType: 'datetime'},
        {field: 'SignUser', title: '签字人', width: 80},
        {field: 'SignTime', title: '签字日期', width: 140, dataType: 'datetime'},
        {field: 'TDUser', title: '指派TD', width: 80},
        {field: 'UpdateUser', title: '更新人', width: 80},
        {field: 'UpdateTime', title: '更新日期', width: 140, dataType: 'datetime', sortable: true},
    ];
}
