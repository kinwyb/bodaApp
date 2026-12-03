// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.289 (Swagger 2.0)
// 生成时间: 2026-12-03T07:54:37.243Z
//
// 覆盖的接口:
//   POST /plm/design/knitProcess/list — 织造工艺单列表
//   GET /plm/design/knitProcess/info — 织造工艺单明细
//   POST /plm/design/knitProcess/save — 织造工艺单保存
//   DELETE /plm/design/knitProcess/del — 织造工艺单删除
//   POST /plm/design/knitProcess/enableChange — 织造工艺单启用停用
//   POST /plm/design/knitProcess/toProduce — 将PLM织造工艺单复制到生产工艺单
//   POST /plm/design/knitProcess/build — 织造工艺单创建
//   DELETE /plm/design/knitProcess/material/del — 织造工艺单原料删除
//   DELETE /plm/design/knitProcess/sizeSpec/del — 织造工艺单尺码规格删除
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export const SwaggerApiResponseStructSchema = z.object({
  code: z.number().int().nullish(), // 错误编码
  err: z.string().nullish(), // 错误内容
  errmsg: z.string().nullish(), // 错误描述
}).loose();
export type SwaggerApiResponseStruct = z.output<typeof SwaggerApiResponseStructSchema>;

export const KnitProcessSchema = z.object({
  BoreSize: z.string().nullish(), // 生克罩内径
  Colors: z.string().nullish(), // 几种颜色
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  Customer: z.string().nullish(), // 客户
  CustomerProductCode: z.string().nullish(), // 客款号
  DebugProgramName: z.string().nullish(), // 调机程序
  DebugProgramWeight: z.number().nullish(), // 调机程序克重
  Enable: z.boolean().nullish(), // 是否启用
  Humidity: z.string().nullish(), // 湿度
  KnitColor: z.string().nullish(), // 色纱色
  KnitColorID: z.string().nullish(), // 色纱色ID
  KnitImage: z.string().nullish(), // 照片
  KnitProcessID: z.string().nullish(), // 唯一ID(空代表新增)
  KnitProcessName: z.string().nullish(), // 工艺名称
  LRLine: z.string().nullish(), // 热容丝
  MachinePin: z.number().int().nullish(), // 针数
  MachineRunSpeed: z.string().nullish(), // 机器转速
  MachineSize: z.number().int().nullish(), // 筒径
  MachineType: z.string().nullish(), // 机型
  Materials: z.array(z.lazy(() => KnitProcessMaterialSchema)).nullish(), // 原料
  Memo: z.string().nullish(), // 备注
  ND: z.string().nullish(), // 难度系数
  OffMachineTimeVal: z.number().nullish(), // 下机时间
  OrderCode: z.string().nullish(), // 订单号
  OrgID: z.string().nullish(), // 组织ID
  OutMachineWeight: z.number().nullish(), // 布胚下机克重
  PartID: z.string().nullish(), // 部件ID
  PartName: z.string().nullish(), // 部件名称
  PartSize: z.string().nullish(), // 部件尺码
  PartSizeID: z.string().nullish(), // 部件尺码ID
  ProductColor: z.string().nullish(), // 大货颜色
  ProductLoss: z.string().nullish(), // 产品损耗
  ProductName: z.string().nullish(), // 款式名称
  ProductType: z.string().nullish(), // 产品类型
  ProgramName: z.string().nullish(), // 程序名称
  RatioVal: z.string().nullish(), // 比例
  RouteMemo: z.string().nullish(), // 穿线要求
  SBLine: z.string().nullish(), // 锁边线
  SPProcess: z.string().nullish(), // 毛坯工艺
  SizeSpecs: z.array(z.lazy(() => KnitProcessSizeSpecSchema)).nullish(), // 尺寸规格
  SquareWeight: z.string().nullish(), // 平方克重
  StyleCode: z.string().nullish(), // 款号
  Temperature: z.string().nullish(), // 温度
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
  Version: z.string().nullish(), // 版本
  WeightAllowance: z.string().nullish(), // 克重公差值
  WorkMemo: z.string().nullish(), // 生产注意事项
  YLRatio: z.string().nullish(), // 原料配比
  ZKLine: z.string().nullish(), // 扎口线
}).loose();
export type KnitProcess = z.output<typeof KnitProcessSchema>;

export const KnitProcessMaterialSchema = z.object({
  ComponentVal: z.string().nullish(), // 成分比
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  KnitProcessID: z.string().nullish(), // 织造工艺ID
  KnitProcessMaterialID: z.string().nullish(), // 唯一ID(空代表新增)
  Loss: z.string().nullish(), // 损耗
  MaterialCode: z.string().nullish(), // 物料编码
  MaterialName: z.string().nullish(), // 物料名称
  MaterialSpec: z.string().nullish(), // 物料规格
  MaterialType: z.string().nullish(), // 物料型号
  MaterialVID: z.string().nullish(), // 物料ID
  Memo: z.string().nullish(), // 备注
  Productor: z.string().nullish(), // 供应商
  ProductorID: z.string().nullish(), // 供应商
  SortNo: z.number().int().nullish(), // 序号
  Tension: z.string().nullish(), // 张力
  Unit: z.string().nullish(), // 单位
  UnitID: z.string().nullish(), // 单位ID
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
  VFree1: z.string().nullish(), // 辅助属性1
  VFree1Name: z.string().nullish(), // 辅助属性1
  VFree4: z.string().nullish(), // 批次ID
  VFree4Name: z.string().nullish(), // 批次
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
export type KnitProcessMaterial = z.output<typeof KnitProcessMaterialSchema>;

export const KnitProcessSizeSpecSchema = z.object({
  Allowance: z.string().nullish(), // 公差值
  CompSize: z.string().nullish(), // 定型尺寸
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  DyeBackSize: z.string().nullish(), // 回染尺寸
  EndProduct: z.string().nullish(), // 成品
  HotDownSize: z.string().nullish(), // 热下机
  KnitProcessID: z.string().nullish(), // 织造工艺ID
  KnitProcessSizeSpecID: z.string().nullish(), // 唯一ID(空代表新增)
  Memo: z.string().nullish(), // 备注
  SortNo: z.number().int().nullish(), // 序号
  SpecID: z.string().nullish(), // 部位ID
  SpecName: z.string().nullish(), // 部位名称
  Unit: z.string().nullish(), // 单位
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
}).loose();
export type KnitProcessSizeSpec = z.output<typeof KnitProcessSizeSpecSchema>;
