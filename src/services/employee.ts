import {employeeApi} from '@/api';
import type {EmployeeRecord} from '@/api';

/**
 * 员工数据的业务获取层（走 `GET /employee`）。
 *
 * 为什么单独一个模块而不是放进某个页面的 service：
 * 「哪些人算打样师、哪些人算 TD」是全公司口径，不是打样单独有的；而且
 * `/employee?isWork=1` 一次返回两万条量级，谁调谁拉一遍全表就是灾难。
 * 所以缓存和岗位过滤都放在这里，页面与控件只调用，不自己 filter。
 *
 * ⚠️ 与 `V0120/V0122` 的排产员工目录**不是同一套**：那边走
 * `misScheduleApi.employees(group)`（MIS 按岗位分组返回），数据源不同，不要混用。
 */

/**
 * 员工下拉选项：只保留下拉与选择后要用到的字段。
 *
 * 部门也带上 —— 两万人的公司里同名同姓不罕见，光有姓名两个人分不出来；
 * 有些页面选完人还要回填部门（预订单的 `DepartmentID`）。
 */
export type EmployeeOption = {
    employee: string;
    employeeNo: string;
    /** 部门名，用于下拉里区分同名的人 */
    department: string;
    /** 部门 ID，选完人要回填部门的场景用 */
    departmentId: string;
};

/** 岗位代码：D = 打样师，TD = TD，QA = 品质 */
export type EmployeeRole = 'D' | 'TD' | 'QA';

/** 岗位代码归一化：容忍大小写与前后空格（历史上出现过 `d` / ` D ` 这种脏数据） */
export function employeeSocialNo(record: Record<string, unknown>): string {
    return String(record.SocialNo ?? '').trim().toUpperCase();
}

/**
 * 在职员工全集，**进程内缓存一次**。
 *
 * `/employee?isWork=1` 一次返回两万条（见 api/modules/employee.ts 的警告），
 * 而员工选择在多个页面、多个弹窗里都会用到 —— 不缓存就是每开一个弹窗拉一遍全表。
 * 员工岗位在会话期内基本不变，缓存是安全的。
 */
let employeesPromise: Promise<EmployeeRecord[]> | null = null;

export function fetchAllEmployees(): Promise<EmployeeRecord[]> {
    if (!employeesPromise) {
        employeesPromise = employeeApi
            .list({isWork: 1})
            .then((res) => res.data ?? [])
            .catch((error) => {
                // 失败不缓存：下次调用重新试，别把一次网络抖动钉成永久空列表
                employeesPromise = null;
                throw error;
            });
    }
    return employeesPromise;
}

/**
 * 清空员工缓存。
 *
 * 目前是**会话级缓存**。将来如果出现「不重新登录就切换组织」的入口，
 * 切换后必须调它，否则拿到的还是上一个组织的名单。
 */
export function resetEmployeeCache(): void {
    employeesPromise = null;
}

const toOption = (record: EmployeeRecord): EmployeeOption => ({
    employee: String(record.Employee ?? ''),
    employeeNo: String(record.EmployeeNo ?? ''),
    department: String(record.Department ?? ''),
    departmentId: String(record.DepartmentID ?? ''),
});

/**
 * 按岗位取员工候选 —— **页面要人员只调这个，不要自己 filter**。
 *
 * 旧系统按 `SocialNo` 三分：`D` = 打样师、`TD` = TD、`QA` = 品质。
 * **TD 不是「所有非打样师」**：那样会把全厂几千号人塞进下拉里。
 */
export async function fetchEmployeesByRole(role: EmployeeRole): Promise<EmployeeOption[]> {
    const all = await fetchAllEmployees();
    return all
        .filter((record) => employeeSocialNo(record) === role)
        .map(toOption)
        .filter((item) => item.employee || item.employeeNo);
}

/**
 * 一次拿全三类岗位（查询条这类「同时要展示多种角色」的场景用）。
 *
 * ⚠️ 两套取值口径：打样师按**姓名**传参、TD 按**工号**传参，
 * 这是旧系统的既有约定，不是笔误 —— 混用会查不到数据。
 */
export async function fetchEmployeeGroups(): Promise<Record<EmployeeRole, EmployeeOption[]>> {
    const all = await fetchAllEmployees();
    const groups: Record<EmployeeRole, EmployeeOption[]> = {D: [], TD: [], QA: []};
    all.forEach((record) => {
        const role = employeeSocialNo(record);
        if (role !== 'D' && role !== 'TD' && role !== 'QA') return;
        const option = toOption(record);
        if (option.employee || option.employeeNo) groups[role].push(option);
    });
    return groups;
}

/**
 * 按姓名精确定位员工（返回整条记录，调用方可能要拿工号 / 部门 / 部门 ID）。
 *
 * 注意 `/employee` 的 `employee` 参数是模糊匹配，可能一次返回多人 ——
 * 这里只认**姓名完全相等**的那一条，避免「张三」匹配到「张三丰」。
 */
export async function findEmployeeByName(name: string): Promise<EmployeeRecord | null> {
    const keyword = name.trim();
    if (!keyword) return null;
    const all = await fetchAllEmployees();
    return all.find((item) => String(item.Employee ?? '') === keyword) ?? null;
}

/** 姓名转工号；查不到返回 null，提示语由调用方给（各页面话术不一样） */
export async function findEmployeeNoByName(name: string): Promise<string | null> {
    const hit = await findEmployeeByName(name);
    const employeeNo = String(hit?.EmployeeNo ?? '');
    return employeeNo || null;
}
