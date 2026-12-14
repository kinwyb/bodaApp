// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.292 (Swagger 2.0)
// 生成时间: 2026-12-14T06:16:54.104Z
//
// 覆盖的接口:
//   POST /plm/base/style/list — 款式列表
//   GET /plm/base/style/info — 款式详情,请求参数中的款式ID或者款号至少传一个 CLI
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export const StyleSchema = z.object({
  Colors: z.array(z.lazy(() => StyleInfoSchema)).nullish(), // 颜色
  CostPrice: z.number().nullish(), // 参考成本价
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  CustMinPrice: z.number().nullish(), // 客户底价
  Customer: z.string().nullish(), // 客户
  Department: z.string().nullish(), // 部门名称
  DepartmentID: z.string().nullish(), // 部门ID
  ExtendFiles: z.array(z.lazy(() => StyleExtendFileSchema)).nullish(), // 客户资料附件
  Image: z.string().nullish(), // 图片
  MaterialClass: z.string().nullish(), // 物料分类
  MaterialClassName: z.string().nullish(), // 物料分类名称
  MaterialCode: z.string().nullish(), // NC物料编码
  Measdoc: z.string().nullish(), // 单位
  MeasdocID: z.string().nullish(), // 单位ID
  Orders: z.array(z.lazy(() => StyleInfoSchema)).nullish(), // 订单
  Sizes: z.array(z.lazy(() => StyleInfoSchema)).nullish(), // 尺寸
  StyleCode: z.string().nullish(), // 款式编码
  StyleID: z.string().nullish(), // 款式ID
  StyleName: z.string().nullish(), // 款式名称
  StyleTag: z.string().nullish(), // 款式标签
  StyleType: z.string().nullish(), // 款式类型(OEM,ODM)
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 创建人工号
  Ywy: z.string().nullish(), // 业务员
  YwyNo: z.string().nullish(), // 业务员工号
}).loose();
export type Style = z.output<typeof StyleSchema>;

export const StyleExtendFileSchema = z.object({
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  FileID: z.string().nullish(), // 附件ID
  FileName: z.string().nullish(), // 附件名称
  StyleInfoID: z.string().nullish(), // 款式信息ID
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
}).loose();
export type StyleExtendFile = z.output<typeof StyleExtendFileSchema>;

export const StyleInfoSchema = z.object({
  Code: z.string().nullish(), // 编码
  CodeID: z.string().nullish(), // 编码ID
  CreateTime: z.string().nullish(), // 创建时间
  CreateUser: z.string().nullish(), // 创建人
  CreateUserNo: z.string().nullish(), // 创建人工号
  Enable: z.boolean().nullish(), // 是否启用
  NCID: z.string().nullish(), // NCID
  NCName: z.string().nullish(), // NC名称
  Name: z.string().nullish(), // 名称
  StyleID: z.string().nullish(), // 款式ID
  StyleInfoID: z.string().nullish(), // 款式信息ID
  UpdateTime: z.string().nullish(), // 更新时间
  UpdateUser: z.string().nullish(), // 更新人
  UpdateUserNo: z.string().nullish(), // 更新人工号
}).loose();
export type StyleInfo = z.output<typeof StyleInfoSchema>;
