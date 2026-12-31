// 手写：/power/role/list 与 /power/user/roles 在 Swagger 规范里查不到，
// 按旧客户端 Boda.Models.Role（Models/Power.cs）反推。别让 gen-api-schemas 覆盖本文件。
import {z} from 'zod';

/** 角色（旧客户端 `Models/Power.cs` 的 `Role`） */
export const RoleSchema = z.object({
    RoleID: z.number().int().nullish(), // 角色ID
    RoleName: z.string().nullish(), // 角色名称
    RoleDesc: z.string().nullish(), // 角色描述
    Enable: z.boolean().nullish(), // 是否启用
}).loose();
export type Role = z.output<typeof RoleSchema>;
