// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.289 (Swagger 2.0)
// 生成时间: 2026-12-07T02:51:51.348Z
//
// 覆盖的接口:
//   GET /plm/base/parts — 部件/部位列表
//   POST /plm/base/part/save — 部件/部位信息保存
//   DELETE /plm/base/part/del — 部件/部位信息删除
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export const PartSchema = z.object({
    BPMaterialClass: z.string().nullish(), // 白坯物料分类
    BPMaterialClassName: z.string().nullish(), // 白坯物料分类名称
    Code: z.string().nullish(), // 编码
    CreateTime: z.string().nullish(), // 创建时间
    CreateUser: z.string().nullish(), // 创建人
    CreateUserNo: z.string().nullish(), // 创建人工号
    MPMaterialClass: z.string().nullish(), // 毛坯物料分类
    MPMaterialClassName: z.string().nullish(), // 毛坯物料分类名称
    Name: z.string().nullish(), // 部件名称
    PartType: z.number().int().nullish(), // 类型(1=部件，2=部位)
    SortNo: z.number().int().nullish(), // 序号
    UpdateTime: z.string().nullish(), // 更新时间
    UpdateUser: z.string().nullish(), // 更新人
    UpdateUserNo: z.string().nullish(), // 创建人工号
}).loose();
export type Part = z.output<typeof PartSchema>;
