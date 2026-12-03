/**
 * 织造工艺（PLM 打样管理 > 织造工艺）接口。
 *
 * 旧站路由 `#/bangjiePLM/PLMdayang/weavingProcess`，webpack 模块 86da（列表）/ 85ca（详情），
 * 接口集中在旧站模块 1987。注意这批接口在 `/plm/design/**` 下，
 * 不要和 `/produce/knitProcess/**`（生产任务里的织造工艺单）混用。
 *
 * 请求形状（照旧站原样）：
 * - 列表：POST + body（查询条件）+ query（page / pageSize）
 * - 详情：GET + query（processID）
 * - 保存：POST + body（整个 formKnitProcess）
 * - 删除 / 启停：DELETE / POST + query
 * - 同步工艺：POST + body（工艺 ID 数组）
 *
 * 读接口（list / info）用项目自带的 `scripts/gen-api-schemas.mjs` 从 Swagger 生成 zod schema
 * 校验，生成物在 `src/api/schemas/plm/knitProcess.ts`（不要手改）。写接口只关心 code/errmsg，
 * 响应体没有业务 data，仍走未校验版本，避免拿 SwaggerApiResponseStruct 去校验空 data。
 */

import {http} from '../../request';
import type {ApiResponse} from '../../types';
import {
    KnitProcessSchema,
    type KnitProcess,
    type KnitProcessMaterial,
    type KnitProcessSizeSpec,
} from '../../schemas/plm/knitProcess';

/** http.* 返回 ApiResponse<T>，页面侧只需要 data（code 非 0 时 request 已经抛错） */
async function unwrapData<T>(pending: Promise<ApiResponse<T>>): Promise<T> {
    const res = await pending;
    return res.data as T;
}

/** 列表查询条件（字段名就是后端入参名） */
export type KnitProcessQuery = {
    StyleCode?: string;
    ProgramName?: string;
    ProductName?: string;
    /** 打样师姓名 */
    CreateUser?: string;
    /** 1=在用（默认），-1=含停用 */
    Enable?: number;
};

/** 列表分页参数 */
export type KnitProcessPaging = {
    page: number;
    pageSize: number;
};

/** 响应类型直接复用 schema 生成的名字，不做二次别名 */
export type {KnitProcess, KnitProcessMaterial, KnitProcessSizeSpec};

/** 列表响应（旧站：res.data + res.page.total/page/rows） */
export type KnitProcessListResult = {
    data: KnitProcess[];
    page: {total: number; page: number; rows: number};
};

export const knitProcessApi = {
    /** 列表：body=查询条件，query=分页；分页信息在响应头的 page 段 */
    list: async (query: KnitProcessQuery, paging: KnitProcessPaging): Promise<KnitProcessListResult> => {
        const res = await http.postSchema(
            '/plm/design/knitProcess/list',
            KnitProcessSchema.array(),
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
            '/plm/design/knitProcess/info',
            KnitProcessSchema,
            {processID},
        );
        return res.data ?? {};
    },

    /** 保存（新增 / 编辑共用，有 KnitProcessID 就是编辑） */
    save: (payload: KnitProcess) =>
        unwrapData(http.post<unknown>('/plm/design/knitProcess/save', payload)),

    /** 删除 */
    del: (processID: string) =>
        unwrapData(http.delete<unknown>('/plm/design/knitProcess/del', {processID})),

    /** 启用 / 停用 */
    enableChange: (processID: string, isEnable: 0 | 1) =>
        unwrapData(http.post<unknown>('/plm/design/knitProcess/enableChange', undefined, {
            params: {processID, isEnable},
        })),

    /** 同步工艺到生产（旧站「同步工艺」，body 是 ID 数组） */
    syncToProduce: (processIDs: string[]) =>
        unwrapData(http.post<unknown>('/plm/design/knitProcess/toProduce', processIDs)),

    /** 新建工艺（旧站 build，供后续新增入口使用） */
    build: (payload: Record<string, unknown>) =>
        unwrapData(http.post<unknown>('/plm/design/knitProcess/build', payload)),

    /** 删除单条 BOM 明细（有主键才调，本地新增行直接删） */
    delMaterial: (materialID: string) =>
        unwrapData(http.delete<unknown>('/plm/design/knitProcess/material/del', {materialID})),

    /** 删除单条尺寸规格（同上） */
    delSizeSpec: (sizeSpecID: string) =>
        unwrapData(http.delete<unknown>('/plm/design/knitProcess/sizeSpec/del', {sizeSpecID})),
};
