import {http} from '../../request';
import type {ApiResponse, PageQuery} from '../../types';
import {type Style, StyleSchema} from '../../schemas/plm/style.ts';

/**
 * 款式库（PLM 基础档案）。
 *
 * 对应旧站 `#/bangjiePLM/styleLibrary`（列表）与 `styleLibrary/styledetail/:StyleID/:type`（详情），
 * 接口路径与后端 Swagger 一致：
 * - 列表：POST /plm/base/style/list（body = 查询条件，query = page / pageSize）
 * - 详情：GET  /plm/base/style/info（styleID 与 styleCode 至少传一个）
 * - 保存：POST /plm/base/style/save（StyleID 为空即新增，响应 data 是保存后的 StyleID）
 * - 删除：DELETE /plm/base/style/del?styleID=
 *
 * 保存是「整单覆盖」：基本信息 + 颜色 + 尺码 + 附件一起提交，没有单独的明细增删接口。
 */

/** 列表查询条件（字段名就是后端入参名） */
export type StyleListQuery = {
    /** 款号，空串 = 不过滤 */
    StyleCode?: string;
    /** 款式名称 */
    StyleName?: string;
    /** 产品类型：OEM / ODM / OBM */
    StyleType?: string;
    /** 季节：春季 / 夏季 / 秋季 / 冬季 */
    StyleTag?: string;
    /** 客户简称 */
    Customer?: string;
    /** 创建开始日期（YYYY-MM-DD） */
    StartDate?: string;
    /** 创建结束日期（YYYY-MM-DD） */
    EndDate?: string;
};

export type StyleInfoParams = {
    /** 款式 ID */
    styleID?: string;
    /** 款号（与 styleID 至少传一个） */
    styleCode?: string;
};

export const styleApi = {
    /** POST /plm/base/style/list */
    list: (body: StyleListQuery, page: PageQuery): Promise<ApiResponse<Style[]>> =>
        http.postSchema('/plm/base/style/list', StyleSchema.array(), body, {params: page}),

    /** GET /plm/base/style/info */
    info: (params: StyleInfoParams): Promise<ApiResponse<Style>> =>
        http.getSchema('/plm/base/style/info', StyleSchema, params),

    /** POST /plm/base/style/save —— data 是保存后的 StyleID */
    save: (style: Style): Promise<ApiResponse<string>> =>
        http.post('/plm/base/style/save', style),

    /** DELETE /plm/base/style/del?styleID= */
    del: (styleID: string): Promise<ApiResponse<unknown>> =>
        http.delete('/plm/base/style/del', {styleID}),
};

export type {Style, StyleExtendFile, StyleInfo} from '../../schemas/plm/style.ts';
