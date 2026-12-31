import type {Department} from '@/api/schemas/config/department';
import {isBlank, toStringOrEmpty} from '@/utils';

/** 超级管理员工号（旧客户端 `Common.SuperUserNo`）：工号 000000 的账户不能分配组织 */
export const SUPER_USER_NO = '000000';

/** 「重置密码」弹窗的默认新密码（旧客户端 ChangePassword 构造函数里写死） */
export const DEFAULT_PASSWORD = 'Abc123';

/** 用户新增 / 编辑弹窗的模式 */
export type UserFormMode = 'add' | 'edit';

/** 命令条能打开的弹窗：改用户 / 重置密码 / 分配角色 / 分配组织 */
export type UserDialogKind = 'edit' | 'changePassword' | 'roleSet' | 'orgSet';

/** 所属部门下拉项（部门树摊平后） */
export type DepartmentOption = {
    ID: string;
    No: string;
    Name: string;
};

/**
 * 部门树 → 下拉项（先父后子，顺序与旧客户端 `buildDepartmentItems` 一致）。
 *
 * 旧客户端把接口返回的树递归摊平后塞进同一个 LookUpEdit，这里保持同样的平坦列表：
 * 只认有 ID 的节点（虚拟根不是接口数据，不在这里造）。
 */
export function flattenDepartmentOptions(nodes: Department[] | null | undefined): DepartmentOption[] {
    const result: DepartmentOption[] = [];
    const walk = (list: Department[]) => {
        list.forEach((node) => {
            const id = toStringOrEmpty(node.ID).trim();
            if (!isBlank(id)) {
                result.push({
                    ID: id,
                    No: toStringOrEmpty(node.No).trim(),
                    Name: toStringOrEmpty(node.Name).trim(),
                });
            }
            if (node.Children?.length) walk(node.Children);
        });
    };
    walk(nodes ?? []);
    return result;
}

/** 在部门选项里按 ID → 名称 → 编码的顺序找一项（界面桥写 Department 时用） */
export function findDepartmentOption(
    departments: DepartmentOption[],
    key: string,
): DepartmentOption | undefined {
    const target = key.trim();
    if (isBlank(target)) return undefined;
    return departments.find((item) => item.ID === target)
        ?? departments.find((item) => item.Name === target)
        ?? departments.find((item) => item.No === target);
}

/** 是不是超级管理员工号（旧客户端 `focusedUser.UserNo == Common.SuperUserNo`） */
export function isSuperUserNo(userNo: unknown): boolean {
    return toStringOrEmpty(userNo).trim() === SUPER_USER_NO;
}
