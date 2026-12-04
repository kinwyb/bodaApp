// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.289 (Swagger 2.0)
// 生成时间: 2026-12-04T03:20:49.706Z
//
// 覆盖的接口:
//   POST /plm/design/sewProcess/list — 缝制工艺单列表
//   GET /plm/design/sewProcess/info — 缝制工艺详情
//   POST /plm/design/sewProcess/work/list — 缝制工艺路线列表
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export const SewProcessSchema = z.object({
  Color: z.string().nullish(), // 颜色
  ColorID: z.string().nullish(), // 颜色ID
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  Customer: z.string().nullish(), // 客户
  FJStep: z.array(z.lazy(() => SewProcessWorkStepSchema)).nullish(), // 分检工艺
  JYStep: z.array(z.lazy(() => SewProcessWorkStepSchema)).nullish(), // 检验工艺
  Materials: z.array(z.lazy(() => SewProcessMaterialSchema)).nullish(), // 物料信息
  OrderCode: z.string().nullish(), // 订单号
  OrgID: z.string().nullish(), // 组织ID
  ProductName: z.string().nullish(), // 款式名称
  ProductType: z.string().nullish(), // 产品类型
  SewImage: z.string().nullish(), // 缝制图片
  SewMemo: z.string().nullish(), // 缝制要求
  SewProcessID: z.string().nullish(), // 缝制工艺单ID
  SewProcessName: z.string().nullish(), // 缝制工艺单名称
  SewProcessWorkID: z.string().nullish(), // 工艺路线ID
  SewProcessWorkName: z.string().nullish(), // 工艺路线名称
  SewStep: z.array(z.lazy(() => SewProcessWorkStepSchema)).nullish(), // 缝制工艺
  Size: z.string().nullish(), // 尺码
  SizeID: z.string().nullish(), // 尺码ID
  StyleCode: z.string().nullish(), // 款号
  TotalGj: z.number().nullish(), // 总工价
  TotalGs: z.number().nullish(), // 总工时
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
  Version: z.string().nullish(), // 版本号
  XJStep: z.array(z.lazy(() => SewProcessWorkStepSchema)).nullish(), // 修剪工艺
}).loose();
export type SewProcess = z.output<typeof SewProcessSchema>;

export const SewProcessMaterialSchema = z.object({
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  Loss: z.string().nullish(), // 损耗
  MaterialCode: z.string().nullish(), // 物料编码
  MaterialName: z.string().nullish(), // 物料名称
  MaterialSpec: z.string().nullish(), // 物料规格
  MaterialType: z.string().nullish(), // 物料型号
  MaterialVID: z.string().nullish(), // 物料ID
  Memo: z.string().nullish(), // 备注
  Num: z.string().nullish(), // 单位用量
  Productor: z.string().nullish(), // 供应商
  ProductorID: z.string().nullish(), // 供应商ID
  SewProcessID: z.string().nullish(), // 缝制工艺ID
  SewProcessMaterialID: z.string().nullish(), // 唯一ID(空代表新增)
  SortNo: z.number().int().nullish(), // 序号
  Unit: z.string().nullish(), // 单位
  UnitID: z.string().nullish(), // 单位ID
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
  VFree1: z.string().nullish(), // 辅助属性1
  VFree1Name: z.string().nullish(), // 辅助属性1
  VFree4: z.string().nullish(), // 辅助属性4
  VFree4Name: z.string().nullish(), // 辅助属性4
  VFree5: z.string().nullish(), // 辅助属性5
  VFree5Name: z.string().nullish(), // 辅助属性5
  VFree6: z.string().nullish(), // 颜色ID
  VFree6Name: z.string().nullish(), // 颜色
  VFree7: z.string().nullish(), // 尺码ID
  VFree7Name: z.string().nullish(), // 尺码
  VFree8: z.string().nullish(), // 辅助属性8
  VFree8Name: z.string().nullish(), // 辅助属性8
  VFree9: z.string().nullish(), // 辅助属性9
  VFree9Name: z.string().nullish(), // 辅助属性9
}).loose();
export type SewProcessMaterial = z.output<typeof SewProcessMaterialSchema>;

export const SewProcessWorkSchema = z.object({
  CostComplete: z.boolean().nullish(), // 报价是否完成
  CostTime: z.string().nullish(), // 报价时间
  CostUser: z.string().nullish(), // 报价人
  CostUserNo: z.string().nullish(), // 报价人工号
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  FJStep: z.array(z.lazy(() => SewProcessWorkStepSchema)).nullish(), // 分检工艺
  JYStep: z.array(z.lazy(() => SewProcessWorkStepSchema)).nullish(), // 检验工艺
  OrderCode: z.string().nullish(), // 订单号
  OrgID: z.string().nullish(), // 组织ID
  ProductName: z.string().nullish(), // 款式名称
  SewImage: z.string().nullish(), // 缝制图片
  SewMemo: z.string().nullish(), // 缝制要求
  SewProcessWorkID: z.string().nullish(), // 缝制工艺路线ID
  SewProcessWorkName: z.string().nullish(), // 缝制工艺路线名称
  SewStep: z.array(z.lazy(() => SewProcessWorkStepSchema)).nullish(), // 缝制工艺
  StyleCode: z.string().nullish(), // 款号
  TotalGj: z.number().nullish(), // 总工价
  TotalGs: z.number().nullish(), // 总工时
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
  WorkComplete: z.boolean().nullish(), // 工序是否完成
  WorkTime: z.string().nullish(), // 工序完成时间
  WorkUser: z.string().nullish(), // 工序完成人
  WorkUserNo: z.string().nullish(), // 工序完成人工号
  XJStep: z.array(z.lazy(() => SewProcessWorkStepSchema)).nullish(), // 修剪工艺
}).loose();
export type SewProcessWork = z.output<typeof SewProcessWorkSchema>;

export const SewProcessWorkStepSchema = z.object({
  BM: z.number().nullish(), // BM时间
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  GJ: z.number().nullish(), // 工价
  GS: z.number().nullish(), // 标准工时
  Images: z.array(z.string().nullish()).nullish(), // 图片
  Memo: z.string().nullish(), // 操作要求
  ND: z.string().nullish(), // 难度
  PinSpec: z.string().nullish(), // 用针型号
  PinWidth: z.string().nullish(), // 针距
  RowNo: z.number().int().nullish(), // 序号
  SewProcessWorkID: z.string().nullish(), // 缝制工艺ID
  SewProcessWorkStepID: z.string().nullish(), // 缝制工艺工序ID
  TestVal: z.string().nullish(), // 测试
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
  WorkDesc: z.string().nullish(), // 工艺描述
  WorkGroup: z.string().nullish(), // 车种
  WorkName: z.string().nullish(), // 工序名称
  WorkQty: z.string().nullish(), // 产量
}).loose();
export type SewProcessWorkStep = z.output<typeof SewProcessWorkStepSchema>;
