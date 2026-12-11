/**
 * 销售报价 / 财务报价（PLM 打样管理）接口。
 *
 * 两套后端接口同构，DTO 也完全一致（Swagger 里是同一批 definition：
 * `DesignCostList` / `SaleCost` 及其明细），所以 schema 只生成了一份
 * `@/api/schemas/plm/saleCost`，这里用 `mode` 选择具体的 API 基路径：
 *
 * - 销售报价：`/plm/cost/sale/**`（旧站 `#/dayang/salesQuotation`，详情 `salesQuotationDetail`）
 * - 财务报价：`/plm/cost/finance/**`（旧站 `#/dayang/financeQuotation`，详情 `financeQuotationDetail`）
 *
 * 形状（照旧站原样）：
 * - 列表：POST + body（查询条件）+ query（page / pageSize）
 * - 详情：GET + query（costID）
 * - 保存 / 审核 / 确认 / 删除：POST / DELETE + query 或 body
 *
 * 财务报价**没有**「提交 / 收回」这一步（旧站只有审核），`check` 只对销售报价开放。
 */

import {http} from '../../request';
import type {ApiResponse} from '../../types';
import {
    DesignCostListSchema,
    SaleCostSchema,
    type DesignCostDye,
    type DesignCostKnitMaterial,
    type DesignCostList,
    type DesignCostOther,
    type DesignCostSewMaterial,
    type DesignCostWorker,
    type SaleCost,
    type SaleCostManager,
    type SaleCostRun,
} from '../../schemas/plm/saleCost';

/** http.* 返回 ApiResponse<T>，页面侧只需要 data（code 非 0 时 request 已经抛错） */
async function unwrapData<T>(pending: Promise<ApiResponse<T>>): Promise<T> {
    const res = await pending;
    return res.data as T;
}

export type QuotationMode = 'sale' | 'finance';

/** 列表查询条件（字段名就是后端入参名，两套接口一致） */
export type QuotationQuery = {
    StyleCode?: string;
    OrderCode?: string;
    CreateStartDate?: string;
    CreateEndDate?: string;
    /** 'true' / 'false' / 空（仅销售报价的查询条有） */
    IsCheck?: string;
    IsAudit?: string;
};

export type QuotationPaging = {
    page: number;
    pageSize: number;
};

export type QuotationListResult = {
    data: DesignCostList[];
    page: {total: number; page: number; rows: number};
};

export type {
    DesignCostDye,
    DesignCostKnitMaterial,
    DesignCostList,
    DesignCostOther,
    DesignCostSewMaterial,
    DesignCostWorker,
    SaleCost,
    SaleCostManager,
    SaleCostRun,
};

const BASE: Record<QuotationMode, string> = {
    sale: '/plm/cost/sale',
    finance: '/plm/cost/finance',
};

/** 各模式的能力差异，界面据它决定显示哪些按钮 */
export const QUOTATION_CAPS: Record<QuotationMode, {check: boolean; create: boolean}> = {
    sale: {check: true, create: true},
    finance: {check: false, create: false},
};

export const quotationApi = {
    /** 列表：body=查询条件，query=分页；分页信息在响应体的 page 段 */
    list: async (
        mode: QuotationMode,
        query: QuotationQuery,
        paging: QuotationPaging,
    ): Promise<QuotationListResult> => {
        const res = await http.postSchema(
            `${BASE[mode]}/list`,
            DesignCostListSchema.array(),
            query,
            {params: paging},
        );
        return {
            data: res.data ?? [],
            page: res.page ?? {total: res.data?.length ?? 0, page: paging.page, rows: paging.pageSize},
        };
    },

    /** 详情 */
    info: async (mode: QuotationMode, costID: string): Promise<SaleCost> => {
        const res = await http.getSchema(`${BASE[mode]}/info`, SaleCostSchema, {costID});
        // 后端用 null 表示「没查到」，上层按空单渲染（RunCost / WorkerCost 是对象，缺省给空壳）
        return res.data ?? ({RunCost: {}, WorkerCost: {}} as SaleCost);
    },

    /** 保存（整单提交，明细一起） */
    save: (mode: QuotationMode, payload: SaleCost) =>
        unwrapData(http.post<unknown>(`${BASE[mode]}/save`, payload)),

    /** 删除（财务报价的列表按钮叫「驳回」，调的是同一个删除接口） */
    del: (mode: QuotationMode, costID: string) =>
        unwrapData(http.delete<unknown>(`${BASE[mode]}/del`, {costID})),

    /** 审核 / 取消审核 */
    audit: (mode: QuotationMode, costID: string, isAudit: boolean) =>
        unwrapData(http.post<unknown>(`${BASE[mode]}/audit`, undefined, {params: {costID, isAudit}})),

    /** 提交 / 收回（只有销售报价有） */
    check: (costID: string, isCheck: boolean) =>
        unwrapData(http.post<unknown>('/plm/cost/sale/check', undefined, {params: {costID, isCheck}})),

    /** 自制报价（销售）：整单提交，后端分配主键 */
    createCustom: (payload: SaleCost) =>
        unwrapData(http.post<unknown>('/plm/cost/sale/createFormCustom', payload)),

    /** 复制报价（销售）：把来源单的明细套到新单上 */
    createCopy: (payload: SaleCost) =>
        unwrapData(http.post<unknown>('/plm/cost/sale/createFormCopy', payload)),

    /** 从销售报价生成财务报价（财务侧唯一的新建入口） */
    createFromSale: (saleCostID: string) =>
        unwrapData(http.post<unknown>('/plm/cost/finance/createFormSaleCost', undefined, {params: {saleCostID}})),

};

/** 款号详情（自制报价：输入款号带出颜色、尺码、名称、类型、图片、客户） */
export type StyleBrief = {
    StyleName?: string;
    StyleType?: string;
    Image?: string;
    Customer?: string;
    Colors?: Array<{Name?: string}>;
    Sizes?: Array<{Name?: string}>;
};

export const styleBriefApi = {
    info: async (styleCode: string): Promise<StyleBrief> => {
        const res = await http.get<StyleBrief>('/plm/base/style/info', {styleCode});
        return res.data ?? {};
    },
};
