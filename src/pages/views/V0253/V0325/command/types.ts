import type {CommandContext, CommandFactory} from '@/components/commands';

/** 本页业务依赖：按钮需要、通用 CommandContext 不认识的字段 */
export type PlanOrderNodeBatchCommandDeps = {
    /** 是否处于编辑态（点「编辑」进入，点「取消编辑」退出） */
    editing: boolean;
    /** 在编辑 / 取消编辑之间切换 */
    toggleEdit: () => void;
    /** 按当前组织重新加载列表 */
    reload: () => Promise<void>;
};

export type PlanOrderNodeBatchCommandContext = CommandContext<PlanOrderNodeBatchCommandDeps>;

export type PlanOrderNodeBatchCommandFactory =
    CommandFactory<PlanOrderNodeBatchCommandContext>;
