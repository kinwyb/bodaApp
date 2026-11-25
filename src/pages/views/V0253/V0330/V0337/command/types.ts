import type {CommandContext, CommandFactory} from '@/components/commands';
import type {AutoPlanRow} from '../types';

export type AutoPlanCommandDeps = {
    /** 当前选中的计划条 */
    activePlan: AutoPlanRow | null;
    /** 当前选中的产线（左侧资源行） */
    selectedLineID: string;
    /** 自动排产计算中：旧客户端会禁用除「停止计算」外的所有命令 */
    calculating: boolean;
    /** 按最新状态重查 */
    reload: () => Promise<void>;
    /** 打开计划列表 */
    openPlanList: (workLineID: string) => void;
    /** 打开更换产线 */
    openChangeWorkLine: (plan: AutoPlanRow) => void;
    /** 打开权重设置 */
    openWeight: () => void;
    /** 打开计算得分 */
    openScore: () => void;
    /** 重排：清空当前计算结果 */
    reset: () => void;
};

export type AutoPlanCommandContext = CommandContext<AutoPlanCommandDeps>;
export type AutoPlanCommandFactory = CommandFactory<AutoPlanCommandContext>;
