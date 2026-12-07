import {http} from '../../request';
import type {ApiResponse, PageQuery} from '../../types';
import {type Part, PartSchema} from '../../schemas/plm/part.ts';
import {type MaterialClassTree, MaterialClassTreeSchema} from '../../schemas/plm/materialClass.ts';

/**
 * 部位档案（PLM 基础档案）。
 *
 * 对应旧站 `#/bangjiePLM/partWarehouse`（部位档案）用的三个接口 ——
 * 部件档案（`componentWarehouse`）与本页同源，只是 `partType` 不同：
 * `PartType=1` 部件、`PartType=2` 部位（见 schema 里 PartType 的注释，旧站也这么传）。
 *
 * 接口路径与后端 Swagger 声明一致：GET /plm/base/parts、POST /plm/base/part/save、
 * DELETE /plm/base/part/del。
 */

/** 部位类型：1=部件、2=部位 */
export const PART_TYPE_COMPONENT = 1;
export const PART_TYPE_PART = 2;

export type PartListReq = {
    /** 部位/部件类型，本页固定 2 */
    partType: number;
    /** 部位名称，空串/不传 = 不过滤 */
    partName?: string;
};

/**
 * 部位列表。
 *
 * 分页参数走标准 `PageQuery`（page / pageSize），响应里的 `page.total` 是总数 ——
 * 旧站也是按 `partListBuilder` 的 `page` 字段算总数，不是前端切片。
 */
export const partApi = {
    /** GET /plm/base/parts?partType=&partName=&page=&pageSize= */
    list: (params: PartListReq, page?: PageQuery): Promise<ApiResponse<Part[]>> =>
        http.getSchema('/plm/base/parts', PartSchema.array(), {...params, ...page}),

    /** POST /plm/base/part/save —— 按 Code 新增或更新（Code 是主键，空则新增） */
    save: (part: Part): Promise<ApiResponse<unknown>> =>
        http.post('/plm/base/part/save', part),

    /** DELETE /plm/base/part/del?code=xxx */
    del: (code: string): Promise<ApiResponse<unknown>> =>
        http.delete('/plm/base/part/del', {code}),
};

/**
 * 物料分类树（`/plm/base/materialclass/tree`）。
 *
 * 部件档案的「白坯 / 毛坯物料分类」从这棵树里选：节点带 `Code`（分类编码）与 `Name`（名称），
 * 保存到 Part 上分别是 `BPMaterialClass` / `BPMaterialClassName`（毛坯同理）。
 *
 * `filter` 是「按逗号分隔的分类编码过滤」，不传就是整棵树 —— 部件档案旧站没有过滤条件。
 */
export const materialClassApi = {
    /** GET /plm/base/materialclass/tree?filter= */
    tree: (filter?: string): Promise<ApiResponse<MaterialClassTree[]>> =>
        http.getSchema('/plm/base/materialclass/tree', MaterialClassTreeSchema.array(),
            filter ? {filter} : undefined),
};
