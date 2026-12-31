import type {CommandItem} from '@/components/CommandBar';
import {useCommands} from '@/components/commands';
import {addCommand} from './add';
import {deleteCommand} from './delete';
import {editCommand} from './edit';
import {orgSetCommand} from './orgSet';
import {refreshCommand} from './refresh';
import {resetPasswordCommand} from './resetPassword';
import {roleSetCommand} from './roleSet';
import type {UserCommandContext, UserCommandFactory} from './types';

export type {UserCommandContext, UserCommandDeps, UserCommandFactory} from './types';

/**
 * 命令条顺序 = 旧客户端 `bar1.LinksPersistInfo`：
 * 新增用户 → 编辑 → 删除 → 重置密码 → 分配组织 → 分配角色 → 刷新。
 * 分隔线按职责分组：维护用户（新增 / 编辑 / 删除）｜重置密码｜分配（组织 / 角色）｜刷新。
 */
const USER_COMMAND_FACTORIES: UserCommandFactory[] = [
    addCommand,
    editCommand,
    deleteCommand,
    resetPasswordCommand,
    orgSetCommand,
    roleSetCommand,
    refreshCommand,
];

/**
 * 用户管理的命令条。
 *
 * 7 条命令**都不声明 permission**：旧客户端没有按钮级权限位（只有整页的 `CheckPower` 超管准入，
 * 新系统由菜单权限决定可见性），菜单里 V0017_V0037 也没有配 action 子节点；
 * 声明一个不存在的权限名会让 CommandBar 把按钮藏掉。
 *
 * 刷新必须留：本页没有查询条，它是唯一重新取数的入口。
 */
export function useUserCommands(context: UserCommandContext): CommandItem[] {
    return useCommands(context, USER_COMMAND_FACTORIES);
}
