import type {CommandItem} from '@/components/CommandBar';
import {useCommands} from '@/components/commands';
import {createCommand} from './create';
import {refreshCommand} from './refresh';
import type {StyleListCommandContext, StyleListCommandFactory} from './types';

export type {StyleListCommandContext, StyleListCommandFactory} from './types';

/** 命令条从左到右的顺序 */
const COMMANDS: StyleListCommandFactory[] = [
    createCommand,
    refreshCommand,
];

/**
 * 款式库列表的命令条：创建款式 / 刷新。
 *
 * 编辑、删除是每张卡片上的按钮（DOM 卡片，不是 VTable，可以放行内按钮 —— 与旧站一致；
 * 表格页面才需要把行操作收进命令条）。没有「导出」：旧站也没有，且卡片列表没有表格工具栏。
 */
export function useStyleListCommands(context: StyleListCommandContext): CommandItem[] {
    return useCommands(context, COMMANDS);
}

export {useStyleDetailCommands} from './detail';
export type {StyleDetailCommandContext, StyleDetailCommandFactory} from './types';
