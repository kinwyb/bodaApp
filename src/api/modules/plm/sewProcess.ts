/**
 * 缝制工艺（PLM 打样管理 > 缝制工艺）接口。
 *
 * 旧站路由 `#/bangjiePLM/PLMdayang/sewProcess`，webpack 模块 0e23（列表）/ c0ba（详情），
 * 接口集中在旧站模块 1987。这批接口在 `/plm/design/sewProcess/**` 下，
 * 不要和 `/produce/productionTaskSheet/sewProcess/**`（生产任务里的缝制单）混用。
 *
 * 请求形状（照旧站原样）：
 * - 列表：POST + body（查询条件）+ query（page / pageSize）
 * - 详情：GET + query（processID）
 * - 保存：POST + body（整个 SewProcess）
 * - 删除物料 / 工序：DELETE + query
 *
 * 读接口（list / info / work/list）用 `scripts/gen-api-schemas.mjs` 从 Swagger 生成的
 * zod schema 校验（生成物在 `src/api/schemas/plm/sewProcess.ts`，不要手改）；
 * 写接口只关心 code/errmsg，响应体没有业务 data，仍走未校验版本。
 */

import {http} from '../../request';
import type {ApiResponse} from '../../types';
import {
    type SewProcess,
    SewProcessSchema,
    type SewProcessWork,
    SewProcessWorkSchema,
} from '../../schemas/plm/sewProcess';

/** http.* 返回 ApiResponse<T>，页面侧只需要 data（code 非 0 时 request 已经抛错） */
async function unwrapData<T>(pending: Promise<ApiResponse<T>>): Promise<T> {
    const res = await pending;
    return res.data as T;
}

/** 列表查询条件（字段名就是后端入参名；客户 / 款式 / 类型 / 尺码旧站没放进查询条，但接口支持） */
export type SewProcessQuery = {
    CreateStartDate?: string;
    CreateEndDate?: string;
    StyleCode?: string;
    Customer?: string;
    ProductName?: string;
    ProductType?: string;
};

/** 列表分页参数 */
export type SewProcessPaging = {
    page: number;
    pageSize: number;
};

/** 工序（工艺路线）列表查询条件 */
export type SewProcessWorkQuery = {
    CreateStartDate?: string;
    CreateEndDate?: string;
    StyleCode?: string;
    WorkName?: string;
    SewProcessWorkName?: string;
    Customer?: string;
    ProductName?: string;
    ProductType?: string;
};

/** 响应类型直接复用 schema 生成的名字，不做二次别名 */
export type {
    SewProcess,
    SewProcessMaterial,
    SewProcessWork,
    SewProcessWorkStep,
} from '../../schemas/plm/sewProcess';

/** 列表响应（旧站：res.data + res.page.total/page/rows） */
export type SewProcessListResult = {
    data: SewProcess[];
    page: {total: number; page: number; rows: number};
};

export const sewProcessApi = {
    /** 列表：body=查询条件，query=分页 */
    list: async (query: SewProcessQuery, paging: SewProcessPaging): Promise<SewProcessListResult> => {
        const res = await http.postSchema(
            '/plm/design/sewProcess/list',
            SewProcessSchema.array(),
            query,
            {params: paging},
        );
        return {
            data: res.data ?? [],
            page: res.page ?? {total: res.data?.length ?? 0, page: paging.page, rows: paging.pageSize},
        };
    },

    /** 详情 */
    info: async (processID: string) => {
        const res = await http.getSchema(
            '/plm/design/sewProcess/info',
            SewProcessSchema,
            {processID},
        );
        return res.data ?? {};
    },

    /** 保存（编辑；新单由打样单那边 build 出来，这里不新建） */
    save: (payload: SewProcess) =>
        unwrapData(http.post<unknown>('/plm/design/sewProcess/save', payload)),

    /** 删除整张缝制工艺 */
    del: (processID: string) =>
        unwrapData(http.delete<unknown>('/plm/design/sewProcess/del', {processID})),

    /** 删除单条 BOM 明细（有主键才调，本地新增行直接删） */
    delMaterial: (materialID: string) =>
        unwrapData(http.delete<unknown>('/plm/design/sewProcess/material/del', {materialID})),

    /** 删除单道工序（同上） */
    delWorkStep: (workStepID: string) =>
        unwrapData(http.delete<unknown>('/plm/design/sewProcess/workStep/del', {workStepID})),

    /** 工艺路线列表（缝制工序列表 / 详情里「工艺路线」下拉共用） */
    workList: async (
        query: SewProcessWorkQuery,
        paging: SewProcessPaging = {page: 1, pageSize: 100},
    ) => {
        const res = await http.postSchema(
            '/plm/design/sewProcess/work/list',
            SewProcessWorkSchema.array(),
            query,
            {params: paging},
        );
        return (res.data ?? []) as SewProcessWork[];
    },

    /** 工序列表（带分页信息；缝制工序列表页用） */
    workPage: async (
        query: SewProcessWorkQuery,
        paging: SewProcessPaging,
    ): Promise<{data: SewProcessWork[]; page: {total: number; page: number; rows: number}}> => {
        const res = await http.postSchema(
            '/plm/design/sewProcess/work/list',
            SewProcessWorkSchema.array(),
            query,
            {params: paging},
        );
        return {
            data: (res.data ?? []) as SewProcessWork[],
            page: res.page ?? {total: res.data?.length ?? 0, page: paging.page, rows: paging.pageSize},
        };
    },

    /** 工序（工艺路线）详情 */
    workInfo: async (processID: string) => {
        const res = await http.getSchema(
            '/plm/design/sewProcess/work/info',
            SewProcessWorkSchema,
            {processID},
        );
        return (res.data ?? {}) as SewProcessWork;
    },

    /** 工序保存（编辑 / 复制后新建共用，主键为空就是新建） */
    workSave: (payload: SewProcessWork) =>
        unwrapData(http.post<unknown>('/plm/design/sewProcess/work/save', payload)),

    /** 删除整条工序 */
    workDel: (processID: string) =>
        unwrapData(http.delete<unknown>('/plm/design/sewProcess/work/del', {processID})),

    /** 完成报价：把行内改过的工时 / 工价一起提交 */
    completeCost: (processID: string, gs: string, gj: string) =>
        unwrapData(http.post<unknown>('/plm/design/sewProcess/work/cost/complete', undefined, {
            params: {processID, gs, gj},
        })),

    /** 取消完成报价 */
    uncompleteCost: (processID: string) =>
        unwrapData(http.post<unknown>('/plm/design/sewProcess/work/cost/unComplete', undefined, {
            params: {processID},
        })),

    /** 工序完成 */
    completeStep: (processID: string) =>
        unwrapData(http.post<unknown>('/plm/design/sewProcess/work/step/complete', undefined, {
            params: {processID},
        })),
};
