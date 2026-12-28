import {useMemo} from 'react';
import type {CommandItem} from '@/components/CommandBar';
import {useCommandGroups} from '@/components/commands';
import {editCommand} from './edit';
import {refreshCommand} from './refresh';
import type {
    PlanOrderNodeBatchCommandContext,
    PlanOrderNodeBatchCommandFactory,
} from './types';

export type {
    PlanOrderNodeBatchCommandContext,
    PlanOrderNodeBatchCommandDeps,
} from './types';

/**
 * 命令条顺序与旧客户端 `bar1.LinksPersistInfo` 对齐：
 * 编辑（点后变取消编辑）| 导出（走 FilterTable 的 exportName）| 刷新 | 组织下拉（页面单独渲染）。
 */
const COMMAND_ORDER = ['edit', 'refresh'] as const;

const commandFactories: PlanOrderNodeBatchCommandFactory[] = [
    editCommand,
    refreshCommand,
];

export function usePlanOrderNodeBatchCommands(
    context: PlanOrderNodeBatchCommandContext,
): CommandItem[] {
    const groups = useMemo(() => [{context, factories: commandFactories}], [context]);
    return useCommandGroups(groups, {order: COMMAND_ORDER});
}
