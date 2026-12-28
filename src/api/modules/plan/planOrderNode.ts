/**
 * 订单计划节点（旧客户端 `Views/V0253/V0311.cs`）的写接口。
 *
 * 列表不是 HTTP 接口：旧客户端直接查 transitDB 的 PlanOrderNode（见 `@/services/planOrderNode`）。
 * 这里只收旧客户端调过的 5 个写接口，路径去掉 `Common.BasePath` 后原样保留。
 *
 * `save` 的响应 schema 由 `scripts/gen-api-schemas.mjs` 从 Swagger 生成
 * （`src/api/schemas/plan/planOrderNode.ts`，勿手改）；其余四个接口只关心 code/errmsg，
 * 响应体走未校验版本。
 */
import {http} from '../../request';
import type {ApiResponse} from '../../types';
import {type PlanOrderNode, PlanOrderNodeSchema} from '../../schemas/plan/planOrderNode';

export const planOrderNodeApi = {
    /** 保存节点（行内改完单元格后立即调用；返回后端重算的节点） */
    save: (node: PlanOrderNode): Promise<ApiResponse<PlanOrderNode>> =>
        http.postSchema('/plan/planOrderNode/save', PlanOrderNodeSchema, node),

    /** 锁定日期（body 是整个节点） */
    lockDate: (node: PlanOrderNode): Promise<ApiResponse<string>> =>
        http.post<string>('/plan/planOrderNode/lockDate', node),

    /** 解锁日期 */
    unlockDate: (planOrderNodeID: string): Promise<ApiResponse<string>> =>
        http.post<string>('/plan/planOrderNode/unlockDate', undefined, {params: {planOrderNodeID}}),

    /** 按订单号重新计算节点 */
    refresh: (projectCode: string): Promise<ApiResponse<string>> =>
        http.post<string>('/plan/planOrderNode/refresh', undefined, {params: {projectCode}}),

    /** 删除节点 */
    del: (planOrderNodeID: string): Promise<ApiResponse<string>> =>
        http.delete<string>('/plan/planOrderNode/del', {planOrderNodeID}),
};
