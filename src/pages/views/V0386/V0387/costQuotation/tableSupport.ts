/**
 * 报价明细表的共用件：具名编辑器注册 + 底部小计。
 *
 * 编辑器注册是**全局且同名先到先得**的（见 `grid-table/editors/register.ts`），
 * 所以这里用 `quotation-*` 前缀的具名实例，避免和别的页面抢 `antd-select` 这类公共名。
 */

import {SUMMARY_ROW_KEY} from '@/components/grid-table';
import {
    ANTD_NUMBER_EDITOR,
    registerAntdEditors,
    registerAntdSelectEditor,
} from '@/components/grid-table/editors/register';
import {roundTo, toNumberOrZero} from '@/utils';
import {DYE_ITEMS, DYE_OPTIONS, OTHER_ITEMS, RATE_OPTIONS, SEW_POWER_OPTIONS} from './constants';

/** 检验 / 生产管理费下拉（同一个候选表） */
export const RATE_EDITOR = 'quotation-rate';
/** 缝制倍率下拉 */
export const SEW_POWER_EDITOR = 'quotation-sew-power';
/** 染色项目下拉：选中后带出颜色与单价 */
export const DYE_EDITOR = 'quotation-dye';
/** 其他费用项目下拉 */
export const OTHER_EDITOR = 'quotation-other';

const textOptions = (values: readonly string[]) => values.map((value) => ({value, label: value}));

/**
 * 下拉弹层挂到 `document.body`。
 *
 * 编辑器默认（grid-table 的 antd 编辑器）把弹层放进**单元格所在的容器**里，
 * 而表格容器高度就那么几行、还带 `overflow`，列表一长就被裁掉，滚动条也不在
 * 能滚的那一层上 —— 表现为「选项只显示三条，剩下的看不到也点不到」。
 * 挂 body 后弹层不受表格裁剪，和普通 antd Select 一致。
 *
 * 注意：只覆盖这几个本页自己的具名实例，不动公共的 `antd-select`。
 */
const POPUP_ON_BODY = {getPopupContainer: () => document.body};

let registered = false;

/**
 * 注册本页用到的编辑器（幂等，重复调不会覆盖已有实例）。
 *
 * 在每张表的 `useEffect` 里调一次；模块级调用会把 antd 控件带进模块求值期，
 * 首屏没必要。
 */
export function ensureQuotationEditors(): void {
    registerAntdEditors();
    if (registered) return;
    registered = true;
    registerAntdSelectEditor(RATE_EDITOR, {...POPUP_ON_BODY, options: textOptions(RATE_OPTIONS)});
    registerAntdSelectEditor(SEW_POWER_EDITOR, {...POPUP_ON_BODY, options: textOptions(SEW_POWER_OPTIONS)});
    registerAntdSelectEditor(OTHER_EDITOR, {...POPUP_ON_BODY, options: textOptions(OTHER_ITEMS)});
    registerAntdSelectEditor(DYE_EDITOR, {...POPUP_ON_BODY, options: textOptions(DYE_OPTIONS.map((item) => item.value))}, {
        onCommit: (payload, row) => {
            // 旧站是在弹窗里选中一条染色项目，带出颜色与单价；这里用下拉做同一件事
            const item = DYE_ITEMS.find((dye) => dye.ProjectName === payload.value);
            if (!item) return;
            row.setFields({
                Color: item.ColorRate,
                Price: String(item.Price),
            });
        },
    });
}

/** 编辑器名（数字列统一用 antd 数字框） */
export {ANTD_NUMBER_EDITOR};

/**
 * 这一条记录是不是底部小计行。
 *
 * 小计行由 GridTable 补上 `__key = '__summary__'`。列的 `fieldFormat` 对**所有行**生效，
 * 不区分的话小计行会被当成一条普通数据再算一遍（成本列按 Price/Qty 重算 → 0.0000）。
 */
export function isSummaryRecord(record: unknown): boolean {
    return (record as Record<string, unknown> | undefined)?.__key === SUMMARY_ROW_KEY;
}

/** 小计行：给一组字段求和，并在序号列写上「小计」 */
export function summaryOf(
    rows: ReadonlyArray<Record<string, unknown>>,
    fields: readonly string[],
    labelField = 'SortNo',
    label = '小计',
): Record<string, unknown> {
    const summary: Record<string, unknown> = {[labelField]: label};
    fields.forEach((field) => {
        summary[field] = roundTo(
            rows.reduce((sum, row) => sum + toNumberOrZero(row[field]), 0),
            4,
        );
    });
    return summary;
}

/**
 * 各表「算不算填过内容」的字段（新建行带默认值的列不在里面）。
 *
 * 表组件用它判空白尾行，表单用它把尾行从 state 里剔掉 —— 两处必须是同一份，
 * 否则会出现「表格认为这行是空白、表单却把它存进了明细」。
 */
export const BLANK_FIELDS = {
    KnitCost: ['MaterialCode', 'MaterialName', 'NX', 'BatchNo', 'Productor', 'Qty', 'Rate', 'Price'],
    SewCost: ['MaterialCode', 'MaterialName', 'Color', 'Qty', 'Unit', 'Price', 'Memo'],
    PackCost: ['MaterialCode', 'MaterialName', 'Color', 'Qty', 'Unit', 'Price', 'Memo'],
    DyeCost: ['DyeName', 'Color', 'Price', 'Memo'],
    OtherCost: ['CostName', 'Cost', 'Memo'],
} as const;
