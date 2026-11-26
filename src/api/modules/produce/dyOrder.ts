import {http} from '../../request';
import type {DyOrderQuery, DyOrderSavePayload} from './types';
import {DyOrderInfoSchema, DyOrderListSchema} from "@/api/schemas/plm/dyOrder.ts";

/**
 * 打样单主数据接口（增删改查 + 发布）。
 *
 * 注意请求方式：`list` / `save` 的参数在 **body** 里；`info` 在 query；
 * `del` 是 DELETE + query；`submit` 的路径**带尾斜杠**（后端路由就是这么注册的，
 * 去掉会 404，别顺手规范掉）。
 */
export const dyOrderApi = {
    /** 列表：一次返回全量，不分页 */
    list: (query: DyOrderQuery) =>
        http.postSchema('/produce/dy/order/list', DyOrderListSchema.array(), query),

    /** 单据详情 */
    info: (dyOrderID: string) =>
        http.getSchema('/produce/dy/order/info', DyOrderInfoSchema, {dyOrderID}),

    /** 新增 / 编辑保存（有 DyOrderID 就是编辑） */
    save: (payload: DyOrderSavePayload) =>
        http.post<DyOrderSavePayload>('/produce/dy/order/save', payload),

    /** 删除 */
    del: (dyOrderID: string) =>
        http.delete<string>('/produce/dy/order/del', {dyOrderID}),

    /** 发布：Status 0 → 1 */
    submit: (dyOrderID: string) =>
        http.post<string>('/produce/dy/order/submit', undefined, {params: {dyOrderID}}),
};
