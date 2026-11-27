import type {DyOrderQuery} from '@/api';
import type {UserInfo} from '@/api/modules/login';
import {formatDate, isDebugEnv, now} from '@/utils';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

/**
 * 打样单的纯业务逻辑（不发请求、不碰 UI）。
 *
 * 放这里的判据：换个页面也想用，或者需要单独测。与后端无关的默认值、
 * 角色判定、行数据派生都在这一层，页面和命令只调用。
 */

/** 旧系统用的角色码。新系统 `UserInfo.RoleIDs` 结构一致，先沿用。 */
export const ROLE_ID = {
    /** 列表里不显示「未审核」勾选框 */
    HIDE_UNAUDITED_FILTER: '71',
    /** 研发文员：特殊设置、辅料染色样新增 */
    RND_CLERK: '116',
    /** 指派 TD */
    ASSIGN_TD: '124',
    /** 研发经理：研发计划交期、打样加急 */
    RND_MANAGER: '125',
} as const;

/** 超级管理员工号（旧系统用 `EmpID === '000000'` 判超管，字段同名同义） */
export const SUPER_ADMIN_EMP_ID = '000000';

/** 是否超级管理员 */
export function isSuperAdmin(userInfo: UserInfo | null | undefined): boolean {
    return (userInfo?.EmpID ?? '') === SUPER_ADMIN_EMP_ID;
}

/**
 * 是否具备某个角色。
 *
 * 旧代码写的是 `RoleIDs.indexOf(role) > 0` —— 角色恰好排在数组第一位时会判假。
 * 这里用 `includes`，不复刻那个越界判断。
 */
export function hasRole(userInfo: UserInfo | null | undefined, role: string): boolean {
    return (userInfo?.RoleIDs ?? []).includes(role);
}

/** 超管或具备某角色 */
export function isSuperAdminOrHasRole(userInfo: UserInfo | null | undefined, role: string): boolean {
    return isSuperAdmin(userInfo) || hasRole(userInfo, role);
}

/**
 * 默认查询条件。
 *
 * 日期区间沿用旧系统：**七天前 ~ 明天**（不是「今天」—— 打样单的交期常跨天，
 * 当天新单可能在明天才落到列表里）。区间取宽一点比漏单好。
 */
export function buildDefaultQuery(_userInfo: UserInfo | null | undefined): DyOrderQuery {
    return {
        StartDate: isDebugEnv ? formatDate("2026-03-01") : formatDate(now().add(-7, 'day')),
        EndDate: isDebugEnv ? formatDate("2026-03-31") : formatDate(now().add(1, 'day')),
        StyleCode: '',
        Ywy: '',
        DyUser: '',
        TD: '',
        SimpleTypeID: '',
        OrderCode: '',
        /*
         * 统一按「全部」查（0）。
         *
         * 旧代码里角色 71 的用户会隐式传 2，但 2 的语义从代码里确认不了
         * （界面上只有一个「未审核」勾选框，勾了才传 1）。与其猜，不如统一查全部，
         * 由用户自己勾「未审核」—— 结果只会更全，不会漏单。
         */
        AuditStatus: 0,
    };
}

/** 员工下拉拆分：`SocialNo === 'D'` 的是打样师，其余是 TD 候选 */
export type EmployeeSplit = {
    /** 打样师：查询按**姓名**传，不是工号 */
    dyUsers: Array<{ employee: string; employeeNo: string }>;
    /** TD 候选：查询按**工号**传 */
    tdCandidates: Array<{ employee: string; employeeNo: string }>;
};

/**
 * 拆分员工列表。
 *
 * ⚠️ 注意两套取值口径：打样师筛选传的是**姓名**（`DyUser`），TD 筛选传的是**工号**（`TD`）。
 * 这是旧系统的既有约定，不是笔误 —— 混用会查不到数据。
 */
export function splitEmployees(records: Array<Record<string, unknown>>): EmployeeSplit {
    const dyUsers: EmployeeSplit['dyUsers'] = [];
    const tdCandidates: EmployeeSplit['tdCandidates'] = [];
    records.forEach((record) => {
        const employeeNo = String(record.EmployeeNo ?? '');
        const employee = String(record.Employee ?? '');
        if (!employeeNo && !employee) return;
        const item = {employee, employeeNo};
        if (record.SocialNo === 'D') dyUsers.push(item);
        else tdCandidates.push(item);
    });
    return {dyUsers, tdCandidates};
}

/** 汇总行：只统计数量，其余列留空（旧表格的「总计」行） */
export function sumQty(records: Array<Record<string, unknown>>): number {
    return records.reduce((total, row) => total + (Number((row as DyOrderList).Qty) || 0), 0);
}
