import type {CommandItem} from '@/components/CommandBar';
import {useCommands} from '@/components/commands';
import {addCommand} from './add';
import {deleteCommand} from './delete';
import {editCommand} from './edit';
import type {PartCommandContext, PartCommandFactory} from './types';

export type {PartCommandContext, PartCommandFactory} from './types';

/** 命令条从左到右的顺序 */
const COMMANDS: PartCommandFactory[] = [
    addCommand,
    editCommand,
    deleteCommand,
];

/**
 * 部位档案的命令条：新增 / 编辑 / 删除。
 *
 * 没有「刷新」：页面顶部有查询条，查询按钮就是重查入口（按当前条件）；
 * 也没有「导出」：FilterTable 传了 `exportName` 就自带导出按钮，不重复建命令。
 * 打印按本项目约定整块不做。
 */
export function usePartCommands(context: PartCommandContext): CommandItem[] {
    return useCommands(context, COMMANDS);
}
