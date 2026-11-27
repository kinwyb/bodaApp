import {useCommands} from '@/components/commands';
import {auxCommand} from './aux/aux';
import {copyCommand} from './crud/copy';
import {deleteCommand} from './crud/delete';
import {editCommand} from './crud/edit';
import {publishCommand} from './crud/publish';
import type {DyOrderDetailCommandContext, DyOrderDetailCommandFactory} from './detailTypes';
import {dyeCheckCommand} from './detail/dyeCheck';
import {quotationCommand} from './detail/quotation';
import {updateSewItemsCommand} from './detail/updateSewItems';
import {auditCommand} from './flow/audit';
import {dispatchCommand} from './flow/dispatch';
import {revokeDispatchCommand} from './flow/revokeDispatch';
import {signCommand} from './flow/sign';
import {urgentCommand} from './flow/urgent';
import {backCommand} from './nav/back';
import {printCommand} from './nav/print';
import {refreshCommand} from './nav/refresh';
import {assignTdCommand} from './schedule/assignTD';
import {planDateCommand} from './schedule/planDate';

/**
 * 详情页签的命令条。
 *
 * = 列表页那套业务命令（**去掉「新增」「权限设置」**）+ 详情自己的三条（打印 / 刷新 / 返回）。
 *
 * 为什么能直接复用：那些命令读的是 `activeRow` / `openForm` / `openDialog` / `reload`，
 * 与「这批行从哪来」无关 —— 列表页传选中行，详情页传当前这张单。
 * 唯一语义收窄的是「指派 TD」：它只读 `getSelectedRows()`，详情页返回单元素数组，
 * 于是从「勾选若干单指派」变成「给这一单指派」，功能仍然成立。
 *
 * 不放的两条：
 * - `add`（新增不属于任何一张单）；
 * - `auth`（权限设置，本次按需求排除）。
 * 另外列表页的「导出」挂在表格控件上（`FilterTable` 的 exportName），详情没有那个控件，
 * 所以这里也没有导出命令。
 */
const DETAIL_COMMANDS: DyOrderDetailCommandFactory[] = [
    backCommand,
    editCommand,
    copyCommand,
    deleteCommand,
    publishCommand,
    dyeCheckCommand,
    updateSewItemsCommand,
    quotationCommand,
    dispatchCommand,
    revokeDispatchCommand,
    auditCommand,
    signCommand,
    auxCommand,
    planDateCommand,
    assignTdCommand,
    urgentCommand,
    refreshCommand,
    printCommand,
];

export function useDyOrderDetailCommands(context: DyOrderDetailCommandContext) {
    return useCommands(context, DETAIL_COMMANDS);
}
