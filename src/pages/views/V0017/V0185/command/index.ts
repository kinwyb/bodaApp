import {useMemo} from 'react';
import type {CommandItem} from '@/components/CommandBar';
import {useCommandGroups} from '@/components/commands';
import {addCommand} from './add';
import {deleteCommand} from './delete';
import {downCommand} from './down';
import {editCommand} from './edit';
import {refreshCommand} from './refresh';
import {saveCommand} from './save';
import {upCommand} from './up';
import type {MenuCommandContext, MenuCommandFactory} from './types';

export type {
    MenuActionResult,
    MenuCommandContext,
    MenuCommandDeps,
    MenuCommandFactory,
} from './types';

/** 命令条顺序 = 旧客户端 bar1 的 LinksPersistInfo：新增 → 编辑 → 保存 → 删除 → 上移 → 下移 → 刷新（无分隔线） */
const COMMAND_ORDER = ['add', 'edit', 'save', 'delete', 'up', 'down', 'refresh'] as const;

const menuCommandFactories: MenuCommandFactory[] = [
    addCommand,
    editCommand,
    saveCommand,
    deleteCommand,
    upCommand,
    downCommand,
    refreshCommand,
];

/**
 * 组装本页命令条。
 *
 * 这 7 条命令**都不声明 permission**：旧客户端没有按钮级权限位（只有整页的 CheckPower 超管准入），
 * 菜单里 V0017_V0185 也没有配 action 子节点；声明一个不存在的权限名会让 CommandBar 把按钮藏掉。
 */
export function useMenuCommands(context: MenuCommandContext): CommandItem[] {
    const groups = useMemo(() => [{context, factories: menuCommandFactories}], [context]);
    return useCommandGroups(groups, {order: COMMAND_ORDER});
}
