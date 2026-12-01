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
        '1': {label: t('不合格'), color: '#cf1322'},
        '2': {label: t('合格'), color: '#389e0d'},
    };

    return [
        {field: 'CreateTime', title: t('创建日期'), width: 130, dataType: 'datetime', sortable: true, filterType: 'date'},
        {field: 'SubmitTime', title: t('发布日期'), width: 130, dataType: 'datetime', sortable: true},
        {field: 'DyBillCode', title: t('单据编号'), width: 90},
        {
            field: 'Status',
            title: t('单据状态'),
            width: 70,
            dataType: 'tag',
            style: {textAlign: 'center'},
            tagUnmapped: 'hide',
            tagMap: {
                '0': {label: t('未发布'), color: '#cf1322'},
                '1': {label: t('已发布'), color: '#389e0d'},
            },
        },
        {field: 'StyleCode', title: t('打样单号'), width: 100, sortable: true},
        {field: 'ProductName', title: t('款式名称'), width: 180},
        {field: 'WorkPlace', title: t('生产基地'), width: 80, filterType: 'enum'},
        {field: 'ScanProcess', title: t('打样进度'), width: 100, filterType: 'enum'},
        {
            field: 'YPLevel',
            title: t('样品等级'),
            width: 70,
            filterType: 'enum',
            fieldFormat: (record: DyOrderList) => t(
                YP_LEVEL_LABELS[String(record.YPLevel)] ?? String(record.YPLevel ?? ''),
            ),
        },
        {field: 'SimpleTypeName', title: t('样品类别'), width: 100, filterType: 'enum'},
        {field: 'Customer', title: t('客户代号'), width: 80},
        {field: 'JJ', title: t('是否加急'), width: 60, style: {textAlign: 'center'}},
        {field: 'StyleLevel', title: t('款式难度'), width: 60, style: {textAlign: 'center'}, filterType: 'enum'},
        {field: 'ProductType', title: t('产品类型'), width: 70, filterType: 'enum'},
        {
            field: 'IsAudit',
            title: t('审核'),
            width: 60,
            style: {textAlign: 'center'},
            dataType: 'boolean',
        },
        {
            field: 'IsSign',
            title: t('签字'),
            width: 60,
            style: {textAlign: 'center'},
            dataType: 'boolean',
        },
        {
            field: 'IsDispatch',
            title: t('派工'),
            width: 60,
            style: {textAlign: 'center'},
            dataType: 'boolean',
        },
        {
            field: 'HasPrice',
            title: t('维护工价'),
            width: 80,
            style: {textAlign: 'center'},
            dataType: 'boolean',
        },
        {
            field: 'CheckStatus',
            title: t('核板'),
            width: 90,
            dataType: 'tag',
            style: {textAlign: 'center'},
            tagUnmapped: 'hide',
            tagMap: checkTagMap,
        },
        {
            field: 'TDCheckStatus',
            title: t('TD确认品质'),
            width: 90,
            dataType: 'tag',
            style: {textAlign: 'center'},
            tagUnmapped: 'hide',
            tagMap: checkTagMap,
        },
        {
            field: 'CustomCheckStatus',
            title: t('客户确认品质'),
            width: 100,
            dataType: 'tag',
            style: {textAlign: 'center'},
            tagUnmapped: 'hide',
            tagMap: checkTagMap,
        },
        {field: 'EndDate', title: t('样品交期'), width: 100, dataType: 'date'},
        {field: 'PlanEndDate', title: t('研发计划交期'), width: 110, dataType: 'date'},
        {field: 'DiffcultyName', title: t('难度系数'), width: 80},
        {field: 'DyUser', title: t('打样师傅'), width: 80, filterType: 'enum'},
        {
            field: 'Qty',
            title: t('数量'),
            width: 70,
            dataType: 'int',
            sortable: true,
            style: {textAlign: 'right'},
        },
        {field: 'CreateUser', title: t('创建人'), width: 80},
        {field: 'Ywy', title: t('业务员'), width: 80, filterType: 'enum'},
        {field: 'YwyDepartment', title: t('部门名称'), width: 100},
        {field: 'AuditUser', title: t('审核人'), width: 80},
        {field: 'AuditTime', title: t('审核日期'), width: 140, dataType: 'datetime'},
        {field: 'SignUser', title: t('签字人'), width: 80},
        {field: 'SignTime', title: t('签字日期'), width: 140, dataType: 'datetime'},
        {field: 'TDUser', title: t('指派TD'), width: 80},
        {field: 'UpdateUser', title: t('更新人'), width: 80},
        {field: 'UpdateTime', title: t('更新日期'), width: 140, dataType: 'datetime', sortable: true},
    ];
}
