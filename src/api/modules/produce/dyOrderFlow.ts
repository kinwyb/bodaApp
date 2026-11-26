import {http} from '../../request';
import type {
    DyOrderCheckRecord,
    DyOrderDifficulty,
    DyOrderErrRecord,
    DyOrderMlType,
    DyOrderProduceWorkRow,
    DyOrderSimpleType,
} from './types';

/**
 * 打样单的流程动作与配置项。
 *
 * **这一类全部走 query 参数**（旧前端用 axios 的 `params`），不是 body ——
 * 换成 body 后端读不到，表现为「接口 200 但什么都没发生」。
 * `http.post(path, undefined, {params})` 就是「POST + query」，别写成 `http.post(path, obj)`。
 */
export const dyOrderFlowApi = {
    /** 审核 / 取消审核 */
    audit: (dyOrderID: string, isAudit: boolean) =>
        http.post<unknown>('/produce/dy/order/audit', undefined, {params: {dyOrderID, isAudit}}),

    /** 签字 / 取消签字 */
    sign: (dyOrderID: string, isSign: boolean) =>
        http.post<unknown>('/produce/dy/order/sign', undefined, {params: {dyOrderID, isSign}}),

    /** 派工 */
    dispatch: (dyOrderID: string) =>
        http.post<unknown>('/produce/dy/order/dispatch', undefined, {params: {dyOrderID}}),

    /** 收回派工 */
    revokeDispatch: (dyOrderID: string) =>
        http.delete<unknown>('/produce/dy/order/dispatch/cancel', {dyOrderID}),

    /** 加急 / 取消加急 */
    urgent: (dyOrderID: string, isJJ: boolean) =>
        http.post<unknown>('/produce/dy/order/jj', undefined, {params: {dyOrderID, isJJ}}),

    /** 研发计划交期 */
    setPlanDate: (dyOrderID: string, planDate: string) =>
        http.post<unknown>('/produce/dy/order/setPlanDate', undefined, {params: {dyOrderID, planDate}}),

    /** 指派 TD（工号） */
    setTD: (dyOrderID: string, td: string) =>
        http.post<unknown>('/produce/dy/order/setTD', undefined, {params: {dyOrderID, td}}),

    /** 设置分类（A / B / C） */
    saveStyleLevel: (dyOrderID: string, level: string) =>
        http.post<unknown>('/produce/dy/order/styleLevel/save', undefined, {params: {dyOrderID, level}}),

    /** 难度系数 + 打样师（派工前置） */
    saveDifficulty: (dyOrderID: string, diffcultyID: string, dyUser: string) =>
        http.post<unknown>('/produce/dy/order/diffculty/save', undefined, {
            params: {dyOrderID, diffcultyID, dyUser},
        }),

    /** 面料设置 */
    saveMlType: (dyOrderID: string, mlTypeID: string) =>
        http.post<unknown>('/produce/dy/order/mlsave', undefined, {params: {dyOrderID, mlTypeID}}),

    /** 品质确认写入（1=打样核板，2=TD 确认，3=客户确认） */
    saveCheck: (payload: {
        dyOrderID: string;
        checkType: number;
        isPass: number;
        memo: string;
        extend2?: string;
        extend3?: string;
    }) =>
        http.post<unknown>('/produce/dy/order/check', undefined, {params: payload}),

    /** 品质确认记录查询（checkType 同上） */
    checkData: (dyOrderID: string, checkType: number) =>
        http.get<DyOrderCheckRecord[]>('/produce/dy/order/checkData', {dyOrderID, checkType}),

    /** 核板 / 制版问题记录写入 */
    saveErrData: (dyOrderID: string, memo: string) =>
        http.post<unknown>('/produce/dy/order/errData', undefined, {params: {dyOrderID, memo}}),

    /** 问题记录查询 */
    errDataList: (dyOrderID: string) =>
        http.get<DyOrderErrRecord[]>('/produce/dy/order/errData/list', {dyOrderID}),

    /** TD 确认品质保存（整表提交，body） */
    saveTdReport: (rows: DyOrderErrRecord[]) =>
        http.post<unknown>('/produce/dy/order/td/save', rows),

    /** TD 报告记录查询（按 tdid） */
    tdReport: (tdid: string) =>
        http.get<DyOrderErrRecord[]>('/produce/dy/order/td/query', {tdid}),

    /** 权限分配：已授权工号 */
    powerQuery: (dyOrderID: string) =>
        http.post<unknown>('/produce/dy/order/power/query', undefined, {params: {dyOrderID}}),

    /** 权限分配：保存（整表覆盖） */
    powerSave: (payload: {dyOrderID: string; employeeNos: string[]}) =>
        http.post<unknown>('/produce/dy/order/power/save', payload),
};

/** 打样单用到的字典接口 */export const dyDictApi = {
    /** 样品类别 */
    simpleType: () => http.post<DyOrderSimpleType[]>('/produce/dy/simpleType/query', undefined),
    /** 难度系数 */
    difficulty: () => http.post<DyOrderDifficulty[]>('/produce/dy/diffculty/query', undefined),
    /** 面料类型 */
    mlType: () => http.post<DyOrderMlType[]>('/produce/dy/mlType/query', undefined),
};

/** 工价与附件（这几个是 body 提交，与上面相反） */
export const dyOrderAuxApi = {
    /** 工序工价列表 */
    produceWork: (dyOrderID: string) =>
        http.get<DyOrderProduceWorkRow[]>('/produce/dy/order/produceWork', {dyOrderID}),

    /** 工序工价保存 */
    saveProduceWork: (rows: DyOrderProduceWorkRow[]) =>
        http.post<unknown>('/produce/dy/order/produceWork/save', rows),

    /**
     * 打样单附件保存。
     *
     * ⚠️ 旧前端这里写了 `data: query`，而 `query` 在该作用域里根本不存在，
     * 调用必抛 ReferenceError —— 也就是说**线上这个按钮是坏的**，没有可参考的请求体。
     * 这里按「文件名 + 文件地址」的最保守形状写，拿到后端 DTO 后必须改。
     */
    saveExtendFile: (payload: {dyOrderID: string; extendFile: string; extendFileName: string}) =>
        http.post<unknown>('/produce/dy/order/extendFile', payload),

    /** 辅料更新记录 */
    sewItemChangeList: (dyOrderID: string) =>
        http.post<unknown>('/produce/dy/order/sewItem/change/list', {dyOrderID}),

    /** 更新辅料（整表提交） */
    saveSewItems: (dyOrderID: string, sewItems: unknown[]) =>
        http.post<unknown>('/produce/dy/order/sewItem/change', {DyOrderID: dyOrderID, sewItems}),
};

/**
 * 报价申请。
 *
 * 与其它接口不同源：报价单在 PLM 的成本域（`/plm/cost/sale/**`），
 * 打样单只是它的来源单据。
 */
export const dyQuotationApi = {
    /** 发起报价：按打样单 + 颜色 + 尺码生成报价申请单 */
    create: (params: {dyOrder: string; color: string; size: string}) =>
        http.post<unknown>('/plm/cost/sale/createFormDyOrder', undefined, {params}),

    /** 发起前的可行性校验（缺工艺信息会被拒） */
    check: (params: {dyOrder: string}) =>
        http.post<unknown>('/plm/cost/sale/createFormDyOrder/check', undefined, {params}),
};
