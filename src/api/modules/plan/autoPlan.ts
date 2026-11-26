import {http} from '../../request';
import type {ApiResponse} from '../../types';
import {
    type AutoPlanCalcScoreResult,
    AutoPlanCalcScoreResultSchema,
    type AutoPlanList,
    AutoPlanListSchema,
} from '../../schemas/plan/autoPlan.ts';

/**
 * 自动排产启动参数（旧客户端 `AutoPlanStartReq`）。
 *
 * `ScoresWeight` 的键是 0~5 六个评分项，值依次是「高 / 中 / 低」三档权重。
 */
export type AutoPlanStartReq = {
    PlanID: number;
    OrgID: string;
    PlanGroup: string;
    PlanSize: number;
    PlanServer: string;
    PlanType: number;
    BatchInit: boolean;
    MergeResult: boolean;
    ScoresWeight: Record<number, number[]>;
    MaxMachineCount: number;
    OrderMaxOutDay: number;
    SkipSunday: boolean;
    BeginDate: string;
    UseMaxMachines: number;
};

/** 自动排产接口。字段与旧客户端 `PlanLoadAPI` 同名。 */
export const autoPlanApi = {
    /**
     * 自动排产状态。
     *
     * `id=0` 是页面首次进入时的基础查询；计算中传任务 ID 取最新进度。
     */
    status: (id: number): Promise<ApiResponse<AutoPlanList>> =>
        http.getSchema('/plan/autoPlan/status', AutoPlanListSchema, {id}),

    /** 自动排产机型列表 */
    groups: (planType: number): Promise<ApiResponse<string[]>> =>
        http.get<string[]>('/plan/autoPlan/groups', {planType}),

    /** 按机型查询产线与计划 */
    groupsWorkLine: (planType: number, group: string, mergeResult: boolean): Promise<ApiResponse<AutoPlanList>> =>
        http.getSchema('/plan/autoPlan/groups/workline', AutoPlanListSchema, {planType, group, mergeResult}),

    /** 启动自动排产，返回任务 ID */
    start: (req: AutoPlanStartReq): Promise<ApiResponse<number>> =>
        http.post<number>('/plan/autoPlan/start', req),

    /** 停止自动排产，返回停止后的完整结果 */
    stop: (id: number): Promise<ApiResponse<AutoPlanList>> =>
        http.deleteSchema('/plan/autoPlan/stop', AutoPlanListSchema, {id}),

    /** 重新计算当前排产结果得分 */
    calcScore: (id: number, req: AutoPlanList): Promise<ApiResponse<AutoPlanCalcScoreResult>> =>
        http.postSchema('/plan/autoPlan/calcScore', AutoPlanCalcScoreResultSchema, req, {params: {id}}),

    /** 删除一条自动排产计划 */
    deletePlan: (planRowID: string): Promise<ApiResponse<string>> =>
        http.delete<string>('/plan/secondLoad/del', {planSecondRowID: planRowID}),
};
