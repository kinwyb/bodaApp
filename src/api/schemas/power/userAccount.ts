// 手写：/power/userAccount 在 Swagger 规范里查不到（内网文档拉不到），按旧客户端
// Boda.Models.UserAccount（Models/Power.cs）反推。别让 gen-api-schemas 覆盖本文件。
import {z} from 'zod';

/** 用户账户（旧客户端 `Models/Power.cs` 的 `UserAccount`，字段名一模一样） */
export const UserAccountSchema = z.object({
    UserID: z.string().nullish(), // 用户ID
    UserNo: z.string().nullish(), // 员工号（登录账户）
    Username: z.string().nullish(), // 员工姓名
    Password: z.string().nullish(), // 密码（新增时默认 Abc123）
    PasswordChagneTime: z.string().nullish(), // 密码修改时间（后端字段名拼写就是 Chagne，别改）
    PasswordCycle: z.number().int().nullish(), // 密码周期(天)
    DepartmentID: z.string().nullish(), // 所属部门ID
    DepartmentNo: z.string().nullish(), // 所属部门编码
    Department: z.string().nullish(), // 所属部门名称
    PasswordMinLen: z.number().int().nullish(), // 密码最小长度
    LastLoginTime: z.string().nullish(), // 最后登入时间
    PasswordAllErrCount: z.number().int().nullish(), // 密码允许错误次数
    StopSign: z.boolean().nullish(), // 禁止登入
    AfterLoginChangePassword: z.boolean().nullish(), // 登入后修改密码
}).loose();
export type UserAccount = z.output<typeof UserAccountSchema>;
