// 手写：PlanLoad / 织造产能相关接口在 Swagger 里没有完整定义，按旧客户端
// Boda.Models.PlanLoad.cs 与 V0309 实际调用反推。别让 gen-api-schemas 覆盖本文件。
import {z} from 'zod';

/** GET /plan/planGroup/change/detail */
export const PlanLoadGroupChangeSchema = z.object({
    ParentGroup: z.string().nullish(),
    Item: z.number().nullish(),
    ItemCount: z.number().int().nullish(),
    Rate: z.number().nullish(),
    WeekYear: z.number().int().nullish(),
    WeekNum: z.number().int().nullish(),
}).loose();
export type PlanLoadGroupChangeDto = z.output<typeof PlanLoadGroupChangeSchema>;

/** POST /plan/planGroup/load：group -> "年_周" -> 标准产能（小时） */
export const PlanLoadStandardCapacitySchema = z.record(
    z.string(),
    z.record(z.string(), z.number()),
);
export type PlanLoadStandardCapacityDto = z.output<typeof PlanLoadStandardCapacitySchema>;

/** GET /plan/planLoad/extraComplete/info */
export const PlanLoadExtraCompleteSchema = z.object({
    PlanLoadExtraCompleteID: z.string().nullish(),
    ProjectCode: z.string().nullish(),
    ProductCode: z.string().nullish(),
    ProductName: z.string().nullish(),
    Color: z.string().nullish(),
    Size: z.string().nullish(),
    PlanType: z.number().int().nullish(),
    OrgID: z.string().nullish(),
    PlanQty: z.number().int().nullish(),
    Qty: z.number().int().nullish(),
    UpdateTime: z.string().nullish(),
    UpdateUser: z.string().nullish(),
    UpdateUserNo: z.string().nullish(),
}).loose();
export type PlanLoadExtraCompleteDto = z.output<typeof PlanLoadExtraCompleteSchema>;

/** GET /plan/planLoad/orderDelivery/list */
export const PlanLoadKnitOrderDeliverySchema = z.object({
    PlanType: z.number().int().nullish(),
    ProjectType: z.number().int().nullish(),
    ProjectCode: z.string().nullish(),
    OrderCode: z.string().nullish(),
    StyleCode: z.string().nullish(),
    ProductCode: z.string().nullish(),
    ProductName: z.string().nullish(),
    Color: z.string().nullish(),
    Size: z.string().nullish(),
    OrgID: z.string().nullish(),
    Qty: z.number().int().nullish(),
    CompleteQty: z.number().int().nullish(),
    OrderDate: z.string().nullish(),
    DeliveryDate: z.string().nullish(),
    StartDate: z.string().nullish(),
    EndDate: z.string().nullish(),
    Gs: z.number().nullish(),
    Weight: z.number().nullish(),
    PlanGroup: z.string().nullish(),
}).loose();
export type PlanLoadKnitOrderDeliveryDto = z.output<typeof PlanLoadKnitOrderDeliverySchema>;

/** 写接口统一返回 string（空数据时 fetchParsed 会跳过校验） */
export const PlanLoadActionResultSchema = z.string().nullish();
