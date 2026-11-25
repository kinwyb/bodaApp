// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.285 (Swagger 2.0)
// 生成时间: 2026-11-25T06:08:12.290Z
//
// 覆盖的接口:
//   GET /plan/autoPlan/status — 自动排产状态
//   GET /plan/autoPlan/groups — 计划组别查询
//   GET /plan/autoPlan/groups/workline — 计划分组产线信息
//   POST /plan/autoPlan/start — 自动排产开始
//   DELETE /plan/autoPlan/stop — 自动排产停止
//   POST /plan/autoPlan/calcScore — 自动排产分数计算
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export const AutoPlanCalcScoreResultSchema = z.object({
  score: z.string().nullish(),
  scoreAnalysis: z.string().nullish(),
}).loose();
export type AutoPlanCalcScoreResult = z.output<typeof AutoPlanCalcScoreResultSchema>;

export const AutoPlanItemSchema = z.object({
  AllQty: z.number().int().nullish(), // 原始总数量
  EndDate: z.string().nullish(), // 结束时间
  HasStore: z.number().int().nullish(), // 是否有库存
  ID: z.string().nullish(), // 计划数据ID
  IsAdd: z.number().int().nullish(), // 手工新增
  JobIDs: z.array(z.string().nullish()).nullish(), // 任务ID集合
  PlanEndDate: z.string().nullish(), // 计划最晚结束日期
  PlanID: z.string().nullish(), // 原始计划ID
  ProductCode: z.string().nullish(), // 物料号
  ProductName: z.string().nullish(), // 物料名称
  ProjectCode: z.string().nullish(), // 项目号
  Qty: z.number().int().nullish(), // 计划数量
  StartDate: z.string().nullish(), // 开始时间
  StoreQty: z.number().int().nullish(), // 库存数
  StyleCode: z.string().nullish(), // 款号
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  WorkLineID: z.string().nullish(), // 产线
}).loose();
export type AutoPlanItem = z.output<typeof AutoPlanItemSchema>;

export const AutoPlanListSchema = z.object({
  Items: z.array(z.lazy(() => AutoPlanItemSchema)).nullish(), // 计划数据
  PlanID: z.number().int().nullish(), // 计划ID
  WorkLines: z.array(z.lazy(() => PlanSecondLoadWorkLineSchema)).nullish(), // 产线信息
  score: z.string().nullish(), // 评分
  status: z.string().nullish(), // 状态
}).loose();
export type AutoPlanList = z.output<typeof AutoPlanListSchema>;

export const PlanSecondLoadWorkLineSchema = z.object({
  ID: z.string().nullish(), // ID
  Item: z.number().nullish(), // 工作时间
  ItemCount: z.number().nullish(), // 数量
  Name: z.string().nullish(), // 名称
  ParentGroup: z.string().nullish(), // 所属分组
  PlanType: z.number().int().nullish(), // 产线类型
  Rate: z.number().nullish(), // 效率
  WorkStationID: z.string().nullish(), // 生产组别ID
}).loose();
export type PlanSecondLoadWorkLine = z.output<typeof PlanSecondLoadWorkLineSchema>;
