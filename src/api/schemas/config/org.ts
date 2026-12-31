// 手写：/orgs 在 Swagger 规范里查不到，按旧客户端 Boda.Models.Org（Models/Config.cs）反推。
// 后端 JSON 里的键就是 OrgID / OrgName（C# 用 JsonProperty 改过名）。
import {z} from 'zod';

/** 组织（旧客户端 `Models/Config.cs` 的 `Org`） */
export const OrgSchema = z.object({
    OrgID: z.string().nullish(), // 组织ID
    OrgName: z.string().nullish(), // 组织名称
    orgLabel: z.string().nullish(), // 组织标签（旧客户端 ToString 用它）
    ApiHost: z.string().nullish(), // 接口地址
    ApiDomain: z.string().nullish(), // 接口域名
}).loose();
export type Org = z.output<typeof OrgSchema>;
