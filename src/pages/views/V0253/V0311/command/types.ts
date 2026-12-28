import type {CommandContext, CommandFactory} from '@/components/commands';
import type {PlanOrderNodeRow} from '@/services/planOrderNode';

/** 本页业务依赖：按钮需要、通用 CommandContext 不认识的字段 */
export type PlanOrderNodeCommandDeps = {
    /** 当前激活行（鼠标最后点选的那一行）；没有则为 null */
    activeRow: PlanOrderNodeRow | null;
    /** 是否处于编辑态（点「编辑」进入，点「取消编辑」退出） */
    editing: boolean;
    /** 进入编辑态（旧客户端 `OptionsBehavior.ReadOnly = false`） */
    startEdit: () => void;
    /** 退出编辑态并关闭正在编辑的单元格 */
    cancelEdit: () => void;
    /** 按当前条件重新加载列表 */
    reload: () => Promise<void>;
    /** 把补丁写回某一行并保持选中（锁定 / 解锁日期后用） */
    applyRowPatch: (id: string, patch: Partial<PlanOrderNodeRow>) => void;
    /** 删除成功后把这一行从列表移除 */
    removeRow: (id: string) => void;
    /** 打开修改日志弹窗 */
    openChangeLog: (row: PlanOrderNodeRow) => void;
};

/** 本页命令上下文 = 通用层的框架能力（message / modal / tableRef）+ 上面的业务依赖 */
export type PlanOrderNodeCommandContext = CommandContext<PlanOrderNodeCommandDeps>;

/** 本页命令工厂 */
export type PlanOrderNodeCommandFactory = CommandFactory<PlanOrderNodeCommandContext>;
