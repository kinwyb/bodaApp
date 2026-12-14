import { http } from '../request';
import type { PageQuery } from '../types';

export interface EmployeeQuery extends PageQuery {
  /** 工号 / 姓名 / 部门关键字 */
  keyword?: string;
  /** 部门 id */
  departmentId?: string;
  /** 只查在职：1 = 在职（旧站款式库传 1） */
  isWork?: 0 | 1;
  /** 1 = 不过滤在职状态，与 isWork 一起传时后端按「全部员工」返回 */
  isAll?: 0 | 1;
  /**
   * 姓名精确/模糊查询（后端参数名是 `employee`，与返回字段同名）。
   * 旧站业务员输入框失焦时用它反查工号。
   */
  employee?: string;
}

/** 员工记录，字段与后端 `/employee` 返回一致（2026-10-12 实测） */
export interface EmployeeRecord {
  /** 工号 */
  EmployeeNo: string;
  /** 姓名。⚠️ 是 `Employee` 不是 `EmployeeName` */
  Employee: string;
  /** 部门名称。⚠️ 是 `Department` 不是 `DepartmentName` */
  Department: string;
  /** 部门 id */
  DepartmentID?: string;
  /** 其余字段按原样保留（PrDepartment / DepartmentNo / WorkNo / Sex / Born / EmployeeStatus …） */
  [key: string]: unknown;
}

/**
 * 某员工已分派的部门（打样单「分配权限」弹窗的右侧列表）。
 *
 * 与 `configApi.departments` 不同：那个是全公司部门树，这个是**某个员工**名下的。
 * 节点形状沿用部门树的 `{ID, Name, ParentID}`，但实测是**平铺**的一层，没有 Children。
 */
export type EmployeeDepartment = {
  ID: string;
  Name: string;
  ParentID?: string;
  [key: string]: unknown;
};

export const employeeApi = {
  /**
   * 员工列表。
   * ⚠️ 实测后端忽略 page / pageSize，一次返回全量（2 万条量级），别在高频路径上直接调。
   */
  list: (query: EmployeeQuery = {}) => http.get<EmployeeRecord[]>('/employee', query),

  /** 查某员工已分派的部门。旧站 `s["s"]({employeeNo})`，POST + query */
  departs: (employeeNo: string) =>
    http.post<EmployeeDepartment[]>('/applyEmployee/departs', undefined, {params: {employeeNo}}),

  /**
   * 给某员工分派 / 取消一个部门。旧站 `s["t"]({departmentID, isUse, employeeNo})`。
   * 旧站是逐条提交（一个部门一个请求），最后一条成功才提示并关窗。
   */
  changeDepartment: (departmentID: string, isUse: 1 | 0, employeeNo: string) =>
    http.post<unknown>('/employee/departmentChange', undefined, {
      params: {departmentID, isUse, employeeNo},
    }),
};
