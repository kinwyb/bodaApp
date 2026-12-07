// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.289 (Swagger 2.0)
// 生成时间: 2026-12-07T03:06:32.892Z
//
// 覆盖的接口:
//   GET /plm/base/materialclass/tree — 物料分类
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export const MaterialClassTreeSchema = z.object({
    Code: z.string().nullish(), // 分类编码
    ID: z.string().nullish(), // 物料基本分类PK
    Name: z.string().nullish(), // 分类名称
    get Children() {
        return z.array(MaterialClassTreeSchema).nullish();
    },
}).loose();


export type MaterialClassTree = z.output<typeof MaterialClassTreeSchema>;