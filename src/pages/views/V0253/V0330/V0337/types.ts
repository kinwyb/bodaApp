import type {AutoPlanItem, PlanSecondLoadWorkLine} from '@/api/schemas/plan/autoPlan';

/** 扩展产线字段：`StartTime` 是旧客户端服务端实际返回、Swagger 未声明的字段。 */
export type AutoPlanWorkLine = PlanSecondLoadWorkLine & {
    /** 产线每日开工小时数，旧客户端用它计算计划起止时间 */
    StartTime?: number | null;
    /** 显示用的「产线名（分组）」 */
    NameDesc?: string | null;
};

/**
 * 页面使用的排产计划行。
 *
 * `Status` / `Description` / `WorkLineName` 是旧客户端 `PlanSecondItem` 的派生属性；
 * 新接口不返回，页面按同一套规则算出来。
 */
export type AutoPlanRow = AutoPlanItem & {
    WorkLineName?: string | null;
    Status?: number | null;
    Description?: string | null;
    RowNo?: number | null;
};

/** 旧客户端 `AutoPlanList` 的页面形态 */
export type AutoPlanResult = {
    PlanID: number;
    WorkLines: AutoPlanWorkLine[];
    Items: AutoPlanRow[];
    score: string;
    status: string;
};

/** 机型切换 / 查询条件的等待结果 */
export type AutoPlanLoadResult = {
    ok: boolean;
    rows: number;
    lines: number;
    taskID: number;
};

/** 右侧「机器模式」三个取值 */
export type MachineMode = 0 | -1 | 1;

/** 权重设置弹窗（旧客户端 `AutoPlanStartReq` 中可编辑的那部分） */
export type AutoPlanWeightDraft = {
    ScoresWeight: Record<number, number[]>;
    OrderMaxOutDay: number;
    MaxMachineCount: number;
    SkipSunday: boolean;
    UseMaxMachines: MachineMode;
};
