// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.292 (Swagger 2.0)
// 生成时间: 2026-12-14T06:18:19.188Z
//
// 覆盖的接口:
//   GET /nc/customer/custClassTree — 客户分类树
//   POST /nc/customer/query — 查询客户列表
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export interface NCCustClassTree {
  children?: Array<NCCustClassTree> | null;
  code?: string | null;
  name?: string | null;
  parentid?: string | null;
  pkCustclass?: string | null;
}

export const NCCustClassTreeSchema: z.ZodType<NCCustClassTree> = z.object({
  children: z.array(z.lazy(() => NCCustClassTreeSchema)).nullish(), // 子分类
  code: z.string().nullish(), // 编码
  name: z.string().nullish(), // 名称
  parentid: z.string().nullish(), // 父级PK
  pkCustclass: z.string().nullish(), // 客户分类PK
}).loose() as unknown as z.ZodType<NCCustClassTree>;

export const NCCustomerSchema = z.object({
  code: z.string().nullish(), // 客户编码
  enablestate: z.number().int().nullish(), // 启用状态
  name: z.string().nullish(), // 客户名称
  name2: z.string().nullish(), // 客户名称2(英文)
  name3: z.string().nullish(), // 客户名称3(越南)
  pk_areacl: z.string().nullish(), // 区域分类PK
  pk_country: z.string().nullish(), // 国家地区
  pk_custclass: z.string().nullish(), // 客户分类PK
  pk_customer: z.string().nullish(), // 客户PK
  pk_format: z.string().nullish(), // 数据格式
  pk_timezone: z.string().nullish(), // 时区
  shortname: z.string().nullish(), // 客户简称
}).loose();
export type NCCustomer = z.output<typeof NCCustomerSchema>;
