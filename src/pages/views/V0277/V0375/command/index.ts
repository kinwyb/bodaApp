import {useMemo} from 'react';
import type {CommandItem} from '@/components/CommandBar';
import {useCommandGroups} from '@/components/commands';
import {editCommand} from './edit';
import {publishCommand} from './publish';
import type {ProcessPackBomCommandContext, ProcessPackBomCommandFactory} from './types';

export type {
    ProcessPackBomCommandContext,
    ProcessPackBomCommandDeps,
    ProcessPackBomCommandFactory,
} from './types';

/**
 * 命令条从左到右的顺序。
 *
 * C# bar1 原有：编辑 | 发布 | 删除 | 刷新 | 款号 | 查询。落到 React：
 * - 款号 / 查询 → 顶部查询条（Form.page-search），不进命令条；
 * - 刷新 → 有查询入口，不迁（查询按钮即重查）；
 * - 删除 → C# deleteBtn_ItemClick 整个函数体被注释掉（无任何行为），不迁；
 * - 编辑 / 发布 → 真正的业务动作，留在命令条。
 */
const COMMAND_ORDER = ['edit', 'publish'] as const;

const processPackBomCommandFactories: ProcessPackBomCommandFactory[] = [
    editCommand,
    publishCommand,
];

/** 组装本页命令条（groups 必须 useMemo，useCommandGroups 按它缓存） */
export function useProcessPackBomCommands(context: ProcessPackBomCommandContext): CommandItem[] {
    const groups = useMemo(() => [{context, factories: processPackBomCommandFactories}], [context]);
    return useCommandGroups(groups, {order: COMMAND_ORDER});
}
