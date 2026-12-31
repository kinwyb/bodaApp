import { z } from 'zod';
import { http } from '../request';
import { RoleSchema } from '../schemas/power/role';
import { UserAccountSchema } from '../schemas/power/userAccount';
import type { UserAccount } from '../schemas/power/userAccount';

/** 系统整体菜单节点，对应 /menus 返回结构 */
export interface DesktopMenu {
  MenuCode: string;
  ParentMenuCode: string;
  MenuID: number;
  /** 页面路径，按 "_" 分割成层级，例如 V0005_V0010_V0214 */
  View: string;
  ViewID: number;
  MenuName: string;
  Debug: boolean;
  Release: boolean;
  SortIndex: number;
  /** true 表示按钮权限（新增/保存/删除等），不作为导航菜单 */
  IsAction: boolean;
  Children: DesktopMenu[] | null;
  UseOrgs: string;
}

/** 用户权限菜单节点，对应 /user/menus 返回结构 */
export interface UserMenu {
  id: number;
  label: string;
  ParentMenuID: number;
  ParentMenu: string;
  children: UserMenu[] | null;
  RequestAddress?: string;
  RequestMethod?: string;
  EnableLog?: boolean;
  Enable?: boolean;
  IsAction?: boolean;
  Release?: boolean;
}

/** 权限树节点（旧客户端 `Models/Power.cs` 的 Power，/power/tree 的返回项） */
export type PowerMenu = {
  id: number;
  label: string;
  ParentMenuID: number;
  ParentMenu: string;
  children: PowerMenu[] | null;
  RequestAddress?: string;
  RequestMethod?: string;
  EnableLog?: boolean;
  Enable?: boolean;
  IsAction?: boolean;
  Hold?: boolean;
};

/** 桌面菜单保存请求（旧客户端 `DesktopMenuSaveRequest`），字段名与后端一一对应 */
export type DesktopMenuSaveRequest = {
  MenuCode: string;
  ParentMenuCode: string;
  MenuID: number;
  MenuName: string;
  Debug: boolean;
  Release: boolean;
  SortIndex: number;
  IsAction: boolean;
};

/**
 * 权限域的接口封装。菜单树的过滤与权限计算等业务逻辑在 @/services（permission.ts），
 * 这里只负责请求与响应类型。
 */
export const powerApi = {
  /** 获取系统整体菜单树 */
  desktopMenu: () => http.get<DesktopMenu[]>('/power/desktopMenu'),
  /** 获取当前用户的权限菜单 */
  userMenus: () => http.get<UserMenu[]>('/power/user/menu'),
  /** 权限菜单树（含按钮节点），功能管理页的「权限菜单」下拉数据源 */
  powerTree: () => http.get<PowerMenu[]>('/power/tree'),
  /** 桌面菜单新增 / 修改，旧客户端 `PowerAPI.desktopMenuSave` */
  saveDesktopMenu: (request: DesktopMenuSaveRequest) => http.post<string>('/power/desktopMenu', request),
  /** 桌面菜单删除，旧客户端 `PowerAPI.desktopMenuDel` */
  deleteDesktopMenu: (menuCode: string) => http.delete<string>('/power/desktopMenu', {menuCode}),

  // ---- 用户账户（V0017_V0037 用户管理，旧客户端 PowerAPI「用户」region） ----
  /** 用户账户列表，旧客户端 `PowerAPI.userAccountList` */
  userAccounts: () => http.getSchema('/power/userAccount', UserAccountSchema.array()),
  /** 用户账户新增 / 修改（同一个接口，按 UserID 是否为空区分），旧客户端 `PowerAPI.userAccountSave` */
  saveUserAccount: (user: UserAccount) =>
    http.postSchema('/power/userAccount/save', z.string().nullish(), user),
  /** 用户账户删除，旧客户端 `PowerAPI.userAccountDel` */
  deleteUserAccount: (userID: string) =>
    http.deleteSchema('/power/userAccount/del', z.string().nullish(), {userID}),
  /** 用户账户改密码，旧客户端 `PowerAPI.userAccountChangePassword` —— 两个参数走 query，不走 body */
  changeUserAccountPassword: (userID: string, newPassword: string) =>
    http.postSchema('/power/userAccount/changePassword', z.string().nullish(), undefined, {
      params: {userID, newPassword},
    }),
  /** 某个用户已分配的角色，旧客户端 `PowerAPI.userAccountRoles` */
  userAccountRoles: (userID: string) =>
    http.getSchema('/power/user/roles', RoleSchema.array(), {userID}),
  /** 全部角色，旧客户端 `PowerAPI.roleList` */
  userRoleList: () => http.getSchema('/power/role/list', RoleSchema.array()),
  /** 给用户添加角色，旧客户端 `PowerAPI.userRoleAdd` */
  addUserRole: (userID: string, roleID: number) =>
    http.postSchema('/power/user/role', z.string().nullish(), undefined, {
      params: {userID, roleID},
    }),
  /** 给用户移除角色，旧客户端 `PowerAPI.userRoleDel` */
  deleteUserRole: (userID: string, roleID: number) =>
    http.deleteSchema('/power/user/role', z.string().nullish(), {userID, roleID}),
  /** 给用户添加组织，旧客户端 `PowerAPI.userOrgAdd` */
  addUserOrg: (userID: string, orgID: string) =>
    http.postSchema('/power/user/org', z.string().nullish(), undefined, {
      params: {userID, orgID},
    }),
  /** 给用户移除组织，旧客户端 `PowerAPI.userOrgDel` */
  deleteUserOrg: (userID: string, orgID: string) =>
    http.deleteSchema('/power/user/org', z.string().nullish(), {userID, orgID}),
};
