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

import {ApiError, http, requestBlob} from '../../request';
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

/** 导出文件：接口直接返回二进制流，文件名优先取响应头 */
export type QuotationExportFile = {
    blob: Blob;
    filename: string;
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

/** Windows-1252 里 0x80~0x9F 的特殊字符 → 原始字节，用于修复「UTF-8 被当单字节读」的乱码 */
const CP1252_BYTES: Record<number, number> = {
    0x20ac: 0x80,
    0x201a: 0x82,
    0x0192: 0x83,
    0x201e: 0x84,
    0x2026: 0x85,
    0x2020: 0x86,
    0x2021: 0x87,
    0x02c6: 0x88,
    0x2030: 0x89,
    0x0160: 0x8a,
    0x2039: 0x8b,
    0x0152: 0x8c,
    0x017d: 0x8e,
    0x2018: 0x91,
    0x2019: 0x92,
    0x201c: 0x93,
    0x201d: 0x94,
    0x2022: 0x95,
    0x2013: 0x96,
    0x2014: 0x97,
    0x02dc: 0x98,
    0x2122: 0x99,
    0x0161: 0x9a,
    0x203a: 0x9b,
    0x0153: 0x9c,
    0x017e: 0x9e,
    0x0178: 0x9f,
};

const CJK_TEXT = /[\u3400-\u9fff]/;

/** Content-Disposition 里的文件名既可能是百分号编码，也可能被浏览器按单字节读成乱码 */
function decodeFilename(value: string): string {
    let text = value.trim();
    if (
        (text.startsWith('"') && text.endsWith('"'))
        || (text.startsWith("'") && text.endsWith("'"))
    ) {
        text = text.slice(1, -1);
    }
    if (/%[0-9A-F]{2}/i.test(text)) {
        try {
            text = decodeURIComponent(text);
        } catch {
            // 保留原值，交给后面的乱码修复 / 默认名
        }
    }
    // 已经是可读中文（可能带 —、·、"" 等正常标点），不要再按乱码转一遍
    if (CJK_TEXT.test(text)) return text;

    const highChars = [...text].filter((char) => (char.codePointAt(0) ?? 0) > 0x7f).length;
    if (highChars < 2) return text;

    const bytes: number[] = [];
    for (const char of text) {
        const code = char.codePointAt(0) ?? 0;
        const byte = CP1252_BYTES[code] ?? (code <= 0xff ? code : -1);
        if (byte < 0) return text;
        bytes.push(byte);
    }
    try {
        const decoded = new TextDecoder('utf-8', {fatal: true}).decode(Uint8Array.from(bytes));
        // 只有还原出中文才采用；普通重音字母（Résumé 等）原样保留
        return CJK_TEXT.test(decoded) ? decoded : text;
    } catch {
        // 大量高位字符仍解不出来，说明不是 UTF-8 文件名，交给调用方用默认名
        return highChars >= 4 ? '' : text;
    }
}

/** 从 Content-Disposition 取文件名，兼容 RFC 5987、百分号编码与常见 UTF-8 乱码 */
function exportFilename(disposition: string | null, fallback: string): string {
    if (disposition) {
        const encoded = /filename\*=([^']*)'[^']*'([^;]+)/i.exec(disposition);
        // 引号内允许分号；没有引号时才按分号截断
        const quoted = /filename\s*=\s*"([^"]*)"/i.exec(disposition);
        const bare = /filename\s*=\s*([^;]+)/i.exec(disposition);
        const plain = quoted?.[1] ?? bare?.[1]?.trim() ?? '';
        const encodedName = encoded?.[2] && (!encoded[1] || /^utf-8$/i.test(encoded[1]))
            ? decodeFilename(encoded[2])
            : '';
        const name = encodedName || decodeFilename(plain);
        const basename = name.split(/[\\/]/).pop()?.trim();
        if (basename) return basename;
    }
    return fallback;
}

/**
 * 下载类接口走原生 fetch：`request` 固定按 JSON 解析，二进制流会在这里被当成非法响应。
 *
 * 鉴权仍然是 `token` 请求头（Swagger 的 securityDefinitions 也是 header），
 * 所以不能直接 window.open —— 新页面带不上请求头。
 */
async function fetchExcel(
    path: string,
    params: Record<string, string>,
    fallbackFilename: string,
): Promise<QuotationExportFile> {
    const {blob, headers} = await requestBlob(path, {params});
    if (blob.size === 0) throw new ApiError(-1, '导出文件为空');
    return {
        blob,
        filename: exportFilename(headers.get('Content-Disposition'), fallbackFilename),
    };
}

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

    /** 销售报价导出 Excel：返回 Blob，由页面触发浏览器下载 */
    exportExcel: (costID: string) =>
        fetchExcel('/plm/cost/sale/export/excel', {costID, isRead: '0'}, `销售报价_${costID}.xlsx`),

    /** 销售 / 财务报价列表的总结导出：按当前查询日期范围生成 Excel */
    exportSummary: (mode: QuotationMode, startDate: string, endDate: string) =>
        fetchExcel(
            `${BASE[mode]}/sum/export/excel`,
            {startDate, endDate},
            `${mode === 'sale' ? '销售报价' : '财务报价'}_汇总.xlsx`,
        ),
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
