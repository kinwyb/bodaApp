// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.297 (Swagger 2.0)
// 生成时间: 2026-12-28T05:19:58.757Z
//
// 覆盖的接口:
//   POST /plan/planOrderNode/save — 计划订单节点保存
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export const PlanOrderNodeSchema = z.object({
  BZFLDate: z.string().nullish(), // 包装辅料计划期
  DyeDays: z.number().int().nullish(), // 染色周期
  DyeEndDate: z.string().nullish(), // 染色结束
  DyeRate: z.number().nullish(), // 染色效率
  DyeStartDate: z.string().nullish(), // 染色开始
  DyeWg: z.number().nullish(), // 染色克重
  EndDate: z.string().nullish(), // 结束日期
  FLDate: z.string().nullish(), // 缝制辅料计划期
  KnitDays: z.number().int().nullish(), // 织造周期
  KnitEndDate: z.string().nullish(), // 织造结束时间
  KnitRate: z.number().nullish(), // 织造效率
  KnitStartDate: z.string().nullish(), // 织造开始时间
  KnitWt: z.number().nullish(), // 织造工时
  OrderCode: z.string().nullish(), // 订单号
  OrderQty: z.number().int().nullish(), // 订单数量
  OrderStatus: z.number().int().nullish(), // 订单状态
  OrgID: z.string().nullish(), // 组织ID
  PlanOrderNodeID: z.string().nullish(), // ID
  ProductCode: z.string().nullish(), // 物料编码
  ProductName: z.string().nullish(), // 物料名称
  Qty: z.number().int().nullish(), // 数量
  SewDays: z.number().int().nullish(), // 缝制周期
  SewEndDate: z.string().nullish(), // 缝制结束
  SewGroup: z.string().nullish(), // 缝制生产分组
  SewMainWork: z.string().nullish(), // 缝制主工序
  SewRate: z.number().nullish(), // 缝制效率
  SewStartDate: z.string().nullish(), // 缝制开始
  SewWt: z.number().nullish(), // 缝制工时
  StartDate: z.string().nullish(), // 开始日期
  StyleCode: z.string().nullish(), // 款号
  YLDHDate: z.string().nullish(), // 原料计划到货期
  YLDate: z.string().nullish(), // 原料计划日期
  YLZLDate: z.string().nullish(), // 原料资料提供期
}).loose();
export type PlanOrderNode = z.output<typeof PlanOrderNodeSchema>;
