import {useMemo} from 'react';
import type {CommandItem} from '@/components/CommandBar';
import {useCommandGroups} from '@/components/commands';
import {cancelEditCommand} from './cancelEdit';
import {changeLogCommand} from './changeLog';
import {deleteCommand} from './delete';
import {editCommand} from './edit';
import {lockDateCommand} from './lockDate';
import {refreshCommand} from './refresh';
import {refreshNodeDataCommand} from './refreshNodeData';
import {unlockDateCommand} from './unlockDate';
import type {PlanOrderNodeCommandContext, PlanOrderNodeCommandFactory} from './types';

export type {
    PlanOrderNodeCommandContext,
    PlanOrderNodeCommandDeps,
} from './types';

/**
 * 命令条顺序与分隔线还原旧客户端 `bar1.LinksPersistInfo`：
 * 编辑 / 取消编辑 / 删除 | 刷新 | 锁定日期 / 解锁日期 | 重新计算节点 | 修改日志。
 *
 * 导出（`exportBtn`）不建命令 —— 交给 `FilterTable` 的 `exportName`。
 */
const COMMAND_ORDER = [
    'edit',
    'cancelEdit',
    'delete',
    'refresh',
    'lockDate',
    'unlockDate',
    'refreshNodeData',
    'changeLog',
] as const;

/** 模块级常量：保住引用稳定，命令条才只在 context 变化时重建 */
const commandFactories: PlanOrderNodeCommandFactory[] = [
    editCommand,
    cancelEditCommand,
    deleteCommand,
    refreshCommand,
    lockDateCommand,
    unlockDateCommand,
    refreshNodeDataCommand,
    changeLogCommand,
];

export function usePlanOrderNodeCommands(context: PlanOrderNodeCommandContext): CommandItem[] {
    const groups = useMemo(() => [{context, factories: commandFactories}], [context]);
    return useCommandGroups(groups, {order: COMMAND_ORDER});
}
