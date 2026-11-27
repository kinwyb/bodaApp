import type {CommandContext, CommandFactory} from '@/components/commands';
import type {DyOrderListCommandDeps} from './types';

/**
 * 详情页签的命令上下文 = 列表那套依赖 + 详情自己的两个能力。
 *
 * 为什么能直接复用列表的命令工厂：它们读的都是 `activeRow` / `openForm` / `openDialog` /
 * `reload` 这些**与视图无关**的东西 —— 列表传「选中行」，详情传「当前这张单」即可。
 *
 * 不能复用的是「按勾选批量」和「按表格导出」这类依赖列表控件的能力：
 * - 指派 TD（`assignTD`）只读 `getSelectedRows()`，详情返回单元素数组 → 语义变成「给这一单指派」，
 *   与旧界面「勾选后指派」不冲突，保留；
 * - 导出的入口在表格控件上（`FilterTable` 的 exportName），详情没有那个控件，命令集里不放。
 */
export type DyOrderDetailCommandDeps = DyOrderListCommandDeps & {
    /** 返回列表页签（切页签，不关详情） */
    back: () => void;
    /** 打印当前单据 */
    print: () => void;
};

export type DyOrderDetailCommandContext = CommandContext<DyOrderDetailCommandDeps>;
export type DyOrderDetailCommandFactory = CommandFactory<DyOrderDetailCommandContext>;
