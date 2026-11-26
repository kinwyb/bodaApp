import type {CommandItem} from '@/components/CommandBar';
import {useCommands} from '@/components/commands';
import {auxCommand} from './aux/aux';
import {addCommand} from './crud/add';
import {copyCommand} from './crud/copy';
import {deleteCommand} from './crud/delete';
import {editCommand} from './crud/edit';
import {publishCommand} from './crud/publish';
import {auditCommand} from './flow/audit';
import {dispatchCommand} from './flow/dispatch';
import {revokeDispatchCommand} from './flow/revokeDispatch';
import {signCommand} from './flow/sign';
import {urgentCommand} from './flow/urgent';
import {authCommand} from './misc/auth';
import {exportDataCommand} from './misc/exportData';
import {refreshCommand} from './misc/refresh';
import {assignTdCommand} from './schedule/assignTD';
import {planDateCommand} from './schedule/planDate';
import type {DayangCommandContext, DayangCommandFactory} from './types';

export type {DayangCommandContext} from './types';

/**
 * 命令条顺序。
 *
 * 与旧界面的按钮排布一致：新增 / 发布 / 编辑 / 复制 / 删除 / 派工 / 权限设置 /
 * 审核 / 签字 / 辅助功能 / 研发计划交期 / 指派TD / 打样加急，刷新与导出放最后。
 * 数组即顺序，追加新命令只改这里。
 */
export const COMMAND_ORDER = [
    'add',
    'publish',
    'edit',
    'copy',
    'delete',
    'dispatch',
    'auth',
    'audit',
    'sign',
    'aux',
    'planDate',
    'assignTD',
    'urgent',
    'refresh',
    'exportData',
];

const DAYANG_COMMANDS: DayangCommandFactory[] = [
    addCommand,
    publishCommand,
    editCommand,
    copyCommand,
    deleteCommand,
    dispatchCommand,
    revokeDispatchCommand,
    // 仅超管可见
    authCommand,
    auditCommand,
    signCommand,
    auxCommand,
    // 角色 125 / 124 之外的人拿不到下面两条（工厂内部返回空数组）
    planDateCommand,
    assignTdCommand,
    // 角色 125 之外拿不到
    urgentCommand,
    refreshCommand,
    exportDataCommand,
];

export function useDayangCommands(context: DayangCommandContext): CommandItem[] {
    return useCommands(context, DAYANG_COMMANDS);
}
