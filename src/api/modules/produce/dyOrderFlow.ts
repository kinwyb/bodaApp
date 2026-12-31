import {http} from '../../request';
import {
    DyDiffcultySchema,
    DyMLTypeSchema,
    DyOrderCheckDataSchema,
    type DyOrderDyeCheckData,
    DyOrderErrDataSchema,
    type DyOrderProduceWork,
    DyOrderProduceWorkSchema,
    type DyOrderTD,
    DyOrderTDSchema,
    DySimpleTypeSchema
} from "@/api/schemas/plm/dyOrder.ts";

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
        http.post<string>('/produce/dy/order/audit', undefined, {params: {dyOrderID, isAudit: isAudit ? 1 : 0}}),

    /** 签字 / 取消签字 */
    sign: (dyOrderID: string, isSign: boolean) =>
        http.post<string>('/produce/dy/order/sign', undefined, {params: {dyOrderID, isSign: isSign ? 1 : 0}}),

    /** 派工 */
    dispatch: (dyOrderID: string) =>
        http.post<string>('/produce/dy/order/dispatch', undefined, {params: {dyOrderID}}),

    /** 收回派工 */
    revokeDispatch: (dyOrderID: string) =>
        http.delete<string>('/produce/dy/order/dispatch/cancel', {dyOrderID}),

    /** 加急 / 取消加急 */
    urgent: (dyOrderID: string, isJJ: boolean) =>
        http.post<string>('/produce/dy/order/jj', undefined, {params: {dyOrderID, isJJ: isJJ ? 1 : 0}}),

    /** 研发计划交期 */
    setPlanDate: (dyOrderID: string, planDate: string) =>
        http.post<string>('/produce/dy/order/setPlanDate', undefined, {params: {dyOrderID, planDate}}),

    /** 指派 TD（工号） */
    setTD: (dyOrderID: string, td: string) =>
        http.post<string>('/produce/dy/order/setTD', undefined, {params: {dyOrderID, td}}),

    /** 设置分类（A / B / C） */
    saveStyleLevel: (dyOrderID: string, level: string) =>
        http.post<string>('/produce/dy/order/styleLevel/save', undefined, {params: {dyOrderID, level}}),

    /** 难度系数 + 打样师（派工前置） */
    saveDifficulty: (dyOrderID: string, diffcultyID: string, dyUser: string) =>
        http.post<string>('/produce/dy/order/diffculty/save', undefined, {
            params: {dyOrderID, diffcultyID, dyUser},
        }),

    /** 面料设置 */
    saveMlType: (dyOrderID: string, mlTypeID: string) =>
        http.post<string>('/produce/dy/order/mlsave', undefined, {params: {dyOrderID, mlTypeID}}),

    /** 品质确认写入（1=打样核板，2=TD 确认，3=客户确认） */
    saveCheck: (payload: {
        dyOrderID: string;
        checkType: number;
        isPass: number;
        memo: string;
        extend2?: string;
        extend3?: string;
    }) =>
        http.post<string>('/produce/dy/order/check', undefined, {params: payload}),

    /** 品质确认记录查询（checkType 同上） */
    checkData: (dyOrderID: string, checkType: number) =>
        http.getSchema('/produce/dy/order/checkData', DyOrderCheckDataSchema.array(), {
            dyOrderID,
            checkType
        }),

    /** 染色师傅意见保存（整表提交，旧系统同样按数组 POST body） */
    saveDyeCheck: (rows: DyOrderDyeCheckData[]) =>
        http.post<string>('/produce/dy/order/dyeCheck', rows),

    /** 核板 / 制版问题记录写入 */
    saveErrData: (dyOrderID: string, memo: string) =>
        http.post<string>('/produce/dy/order/errData', undefined, {params: {dyOrderID, memo}}),

    /** 问题记录查询 */
    errDataList: (dyOrderID: string) =>
        http.getSchema('/produce/dy/order/errData/list', DyOrderErrDataSchema.array(), {dyOrderID}),

    /** TD 确认品质保存（整表提交，body） */
    saveTdReport: (rows: DyOrderTD[]) =>
        http.post<string>('/produce/dy/order/td/save', rows),

    /** TD 报告记录查询（按 tdid） */
    tdReport: (tdid: string) =>
        http.getSchema('/produce/dy/order/td/query', DyOrderTDSchema.array(), {tdid}),

    /**
     * 打样单权限：查询某员工可访问的部门。
     *
     * 返回**部门 ID 列表**（不是工号，也不是部门对象），调用方要和部门树按 ID 对齐。
     * employeeNo 为空时后端查当前登录人。
     */
    powerQuery: (employeeNo: string) =>
        http.post<string[]>('/produce/dy/order/power/query', undefined, {params: {employeeNo}}),

    /**
     * 打样单权限：给某员工授权 / 取消一个部门。
     *
     * 三个参数都在 query 上：`departmentID` + `isUse`（1=授权，0=取消）+ `employeeNo`。
     * 一次只处理一个部门；同一目标状态重复提交后端会直接放过。
     */
    powerSave: (departmentID: string, isUse: 1 | 0, employeeNo: string) =>
        http.post<string>('/produce/dy/order/power/save', undefined, {
            params: {departmentID, isUse, employeeNo},
        }),
};

/** 打样单用到的字典接口 */
export const dyDictApi = {
    /** 样品类别 */
    simpleType: () => http.postSchema('/produce/dy/simpleType/query', DySimpleTypeSchema.array(), undefined),
    /** 难度系数 */
    difficulty: () => http.postSchema('/produce/dy/diffculty/query', DyDiffcultySchema.array(), undefined),
    /** 面料类型 */
    mlType: () => http.postSchema('/produce/dy/mlType/query', DyMLTypeSchema.array(), undefined),
};

/** 工价与附件（这几个是 body 提交，与上面相反） */
export const dyOrderAuxApi = {
    /** 工序工价列表 */
    produceWork: (dyOrderID: string) =>
        http.getSchema('/produce/dy/order/produceWork', DyOrderProduceWorkSchema.array(), {dyOrderID}),

    /** 工序工价保存 */
    saveProduceWork: (rows: DyOrderProduceWork[]) =>
        http.post<string>('/produce/dy/order/produceWork/save', rows),

    /**
     * 打样单附件保存。
     *
     * ⚠️ 旧前端这里写了 `data: query`，而 `query` 在该作用域里根本不存在，
     * 调用必抛 ReferenceError —— 也就是说**线上这个按钮是坏的**，没有可参考的请求体。
     * 这里按「文件名 + 文件地址」的最保守形状写，拿到后端 DTO 后必须改。
     */
    saveExtendFile: (payload: { dyOrderID: string; extendFile: string; extendFileName: string }) =>
        http.post<string>('/produce/dy/order/extendFile', payload),

    /** 辅料更新记录（返回行结构后端未给 DTO，按宽松数组处理） */
    sewItemChangeList: (dyOrderID: string) =>
        http.post<Array<Record<string, unknown>>>('/produce/dy/order/sewItem/change/list', {dyOrderID}),

    /** 更新辅料（整表提交） */
    saveSewItems: (dyOrderID: string, sewItems: unknown[]) =>
        http.post<string>('/produce/dy/order/sewItem/change', {DyOrderID: dyOrderID, sewItems}),
};

/**
 * 报价任务的织造 / 缝制完成情况（check 接口的返回行）。
 *
 * 字段由旧系统的表格列反推，后端 DTO 未实测；用 loose 结构承载，
 * 避免为了几个展示字段写死 schema 导致 `fetchParsed` 把整页挡掉。
 */
export type DyQuotationTask = {
    KnitComplete?: boolean | null;
    SewComplete?: boolean | null;
    KnitMaster?: string | null;
    KnitCompleteTime?: string | null;
    SewMaster?: string | null;
    SewCompleteTime?: string | null;
    Color?: string | null;
    Size?: string | null;
};

/**
 * 报价申请。
 *
 * 与其它接口不同源：报价单在 PLM 的成本域（`/plm/cost/sale/**`），
 * 打样单只是它的来源单据。
 */
export const dyQuotationApi = {
    /** 发起报价：按打样单 + 颜色 + 尺码生成报价申请单 */
    create: (params: { dyOrder: string; color: string; size: string }) =>
        http.post<string>('/plm/cost/sale/createFormDyOrder', undefined, {params}),

    /**
     * 发起前的任务完成情况查询。
     *
     * 旧系统拿它填「织造/缝制任务完成」那张表，并在全部缝制完成时
     * 才显示「通知」按钮。返回数组，未见过的字段保留不丢。
     */
    check: (params: { dyOrder: string }) =>
        http.post<DyQuotationTask[]>('/plm/cost/sale/createFormDyOrder/check', undefined, {params}),
};

/**
 * 站内消息通知。
 *
 * 打样单里三处会发：辅料更新、报价创建失败后通知补工艺、以及旧系统的
 * 交期通知。这是全局端点（不在 produce 域下），参数走 query。
 */
export const notifyApi = {
    send: (params: { msg: string; employeeNo: string }) =>
        http.post<string>('/notifyMessage/qywx', undefined, {params}),
};
