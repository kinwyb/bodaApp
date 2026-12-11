// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.292 (Swagger 2.0)
// 生成时间: 2026-12-11T07:57:00.264Z
//
// 覆盖的接口:
//   POST /plm/cost/sale/list — 销售报价列表
//   GET /plm/cost/sale/info — 销售报价详情
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export const DesignCostDyeSchema = z.object({
  Color: z.string().nullish(), // 颜色
  Cost: z.string().nullish(), // 染色成本
  CostValueID: z.string().nullish(), // 成本值ID
  DyeName: z.string().nullish(), // 染色名称
  Memo: z.string().nullish(), // 备注
  Price: z.string().nullish(), // 单价
  Sunhao: z.string().nullish(), // 损耗
  Weight: z.string().nullish(), // 重量
}).loose();
export type DesignCostDye = z.output<typeof DesignCostDyeSchema>;

export const DesignCostKnitMaterialSchema = z.object({
  BatchNo: z.string().nullish(), // 批次号
  Cost: z.number().nullish(), // 成本
  CostMaterialID: z.string().nullish(), // 成本物料ID
  MaterialCode: z.string().nullish(), // 物料编码
  MaterialName: z.string().nullish(), // 物料名称
  MaterialVID: z.string().nullish(), // 物料ID
  Memo: z.string().nullish(), // 备注
  NX: z.string().nullish(), // 捻向
  Price: z.number().nullish(), // 价格
  Productor: z.string().nullish(), // 供应商
  Qty: z.number().nullish(), // 克重
  Rate: z.number().nullish(), // 比例
  SortNo: z.number().int().nullish(), // 排序
  SrcSunhao: z.number().nullish(), // 原始损耗
  Sunhao: z.number().nullish(), // 损耗
  Unit: z.string().nullish(), // 单位
}).loose();
export type DesignCostKnitMaterial = z.output<typeof DesignCostKnitMaterialSchema>;

export const DesignCostListSchema = z.object({
  AuditTime: z.string().nullish(), // 审核时间
  AuditUser: z.string().nullish(), // 审核人
  AuditUserNo: z.string().nullish(), // 审核人工号
  BaseCost: z.string().nullish(), // 生产成本合计
  CheckTime: z.string().nullish(), // 确认时间
  CheckUser: z.string().nullish(), // 确认人
  CheckUserNo: z.string().nullish(), // 确认人工号
  Color: z.string().nullish(), // 颜色
  CostID: z.string().nullish(), // 研发报价单ID
  CostNo: z.string().nullish(), // 报价单号
  CostType: z.number().int().nullish(), // 成本类型
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  Customer: z.string().nullish(), // 客户
  Department: z.string().nullish(), // 业务部门
  DepartmentID: z.string().nullish(), // 业务部门ID
  DesignStyleID: z.string().nullish(), // 打样单号
  DesignTypeName: z.string().nullish(), // 样品类别
  Gs: z.number().nullish(), // 下机工时
  Image: z.string().nullish(), // 图片
  IsAudit: z.boolean().nullish(), // 是否审核
  IsCheck: z.boolean().nullish(), // 是否确认
  OrderCode: z.string().nullish(), // 订单号
  OrderCompleteDate: z.string().nullish(), // 订单下单期
  OrgID: z.string().nullish(), // 组织ID
  ProductName: z.string().nullish(), // 款式名称
  ProductType: z.string().nullish(), // 产品类型
  Size: z.string().nullish(), // 报价尺码
  StyleCode: z.string().nullish(), // 款号
  TotalCost: z.string().nullish(), // 总报价金额
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
  Weight: z.number().nullish(), // 下机克重
  WorkPlace: z.string().nullish(), // 生产基地
  Ywy: z.string().nullish(), // 业务员
  YwyNo: z.string().nullish(), // 业务员编号
}).loose();
export type DesignCostList = z.output<typeof DesignCostListSchema>;

export const DesignCostOtherSchema = z.object({
  Cost: z.string().nullish(), // 成本
  CostName: z.string().nullish(), // 费用名称
  CostValueID: z.string().nullish(), // 成本值ID
  Memo: z.string().nullish(), // 备注
}).loose();
export type DesignCostOther = z.output<typeof DesignCostOtherSchema>;

export const DesignCostSewMaterialSchema = z.object({
  Color: z.string().nullish(), // 颜色
  Cost: z.number().nullish(), // 成本
  CostMaterialID: z.string().nullish(), // 成本物料ID
  MaterialCode: z.string().nullish(), // 物料编码
  MaterialName: z.string().nullish(), // 物料名称
  MaterialVID: z.string().nullish(), // 物料ID
  Memo: z.string().nullish(), // 备注
  Price: z.number().nullish(), // 价格
  Qty: z.string().nullish(), // 用量
  Size: z.string().nullish(), // 尺码
  SortNo: z.number().int().nullish(), // 排序
  SrcSunhao: z.number().nullish(), // 原始损耗
  Sunhao: z.number().nullish(), // 损耗
  Unit: z.string().nullish(), // 单位
}).loose();
export type DesignCostSewMaterial = z.output<typeof DesignCostSewMaterialSchema>;

export const DesignCostWorkerSchema = z.object({
  Check: z.string().nullish(), // 检验
  Cost: z.string().nullish(), // 成本
  Knit: z.string().nullish(), // 织造
  Loss: z.string().nullish(), // 损耗
  Manage: z.string().nullish(), // 生产管理
  Memo: z.string().nullish(), // 备注
  Pack: z.string().nullish(), // 包装
  Sew: z.string().nullish(), // 缝制
  SewPower: z.string().nullish(), // 缝制倍率
  SrcSew: z.string().nullish(), // 缝制原价
}).loose();
export type DesignCostWorker = z.output<typeof DesignCostWorkerSchema>;

export const SaleCostSchema = z.object({
  AuditTime: z.string().nullish(), // 审核时间
  AuditUser: z.string().nullish(), // 审核人
  AuditUserNo: z.string().nullish(), // 审核人工号
  BaseCost: z.string().nullish(), // 生产成本合计
  CheckTime: z.string().nullish(), // 确认时间
  CheckUser: z.string().nullish(), // 确认人
  CheckUserNo: z.string().nullish(), // 确认人工号
  Color: z.string().nullish(), // 颜色
  CostID: z.string().nullish(), // 研发报价单ID
  CostNo: z.string().nullish(), // 报价单号
  CostType: z.number().int().nullish(), // 成本类型
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  Customer: z.string().nullish(), // 客户
  DepartmentID: z.string().nullish(), // 业务部门ID
  DesignStyleID: z.string().nullish(), // 打样单号
  DesignTypeName: z.string().nullish(), // 样品类别
  DyeCost: z.array(z.lazy(() => DesignCostDyeSchema)).nullish(), // 染料费用
  Gs: z.number().nullish(), // 下机工时
  Image: z.string().nullish(), // 图片
  IsAudit: z.boolean().nullish(), // 是否审核
  IsCheck: z.boolean().nullish(), // 是否确认
  IsJPOrder: z.boolean().nullish(), // 是否精品款
  KnitCost: z.array(z.lazy(() => DesignCostKnitMaterialSchema)).nullish(), // 织造费用
  KnitND: z.string().nullish(), // 织造难度(大身)
  MLMemo: z.string().nullish(), // 原料配比(大身)
  MachineSizes: z.record(z.string(), z.string().nullish()).nullish(), // 织造机型
  ManagerCost: z.array(z.lazy(() => SaleCostManagerSchema)).nullish(), // 管理成本
  OrderCode: z.string().nullish(), // 订单号
  OrderCompleteDate: z.string().nullish(), // 订单下单期
  OrderQty: z.number().int().nullish(), // 订单总数
  OrgID: z.string().nullish(), // 组织ID
  OtherCost: z.array(z.lazy(() => DesignCostOtherSchema)).nullish(), // 其他费用
  PackCost: z.array(z.lazy(() => DesignCostSewMaterialSchema)).nullish(), // 包装费用
  ProductName: z.string().nullish(), // 款式名称
  ProductType: z.string().nullish(), // 产品类型
  RunCost: z.lazy(() => SaleCostRunSchema), // 制造费用
  SewCost: z.array(z.lazy(() => DesignCostSewMaterialSchema)).nullish(), // 缝制费用
  Size: z.string().nullish(), // 报价尺码
  SrcCostID: z.string().nullish(), // 来源报价单
  StyleCode: z.string().nullish(), // 款号
  TotalCost: z.string().nullish(), // 总报价金额
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
  Weight: z.number().nullish(), // 下机克重
  WorkPlace: z.string().nullish(), // 生产基地
  WorkerCost: z.lazy(() => DesignCostWorkerSchema), // 工人费用
  Ywy: z.string().nullish(), // 业务员
  YwyNo: z.string().nullish(), // 业务员编号
}).loose();
export type SaleCost = z.output<typeof SaleCostSchema>;

export const SaleCostManagerSchema = z.object({
  Cost: z.string().nullish(), // 染色成本
  CostValueID: z.string().nullish(), // 成本值ID
  ManagerName: z.string().nullish(), // 类型
  Memo: z.string().nullish(), // 备注
  Value: z.string().nullish(), // 比例值
}).loose();
export type SaleCostManager = z.output<typeof SaleCostManagerSchema>;

export const SaleCostRunSchema = z.object({
  Cost: z.string().nullish(), // 制造成本
  DayNum: z.string().nullish(), // 每天产量
  LYRate: z.string().nullish(), // 利用率
  Machine: z.string().nullish(), // 机台料
  Memo: z.string().nullish(), // 备注
  Sum: z.string().nullish(), // 小计
  WatherPower: z.string().nullish(), // 水电
  ZJ: z.string().nullish(), // 折旧
}).loose();
export type SaleCostRun = z.output<typeof SaleCostRunSchema>;
