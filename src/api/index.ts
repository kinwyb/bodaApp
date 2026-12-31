/**
 * 接口层：对后端 API 的纯封装（请求 + 响应类型），不含业务逻辑。
 * 业务逻辑（跨接口加工、领域规则）放 @/services。
 */
export * from './types';
export {parseData} from './parse';
export {
    ApiError,
    clearToken,
    getToken,
    http,
    isUnauthorizedError,
    onSessionExpired,
    request,
    requestBlob,
    setToken,
} from './request';
export {
    clearHttpTraces,
    clearSqlTraceCache,
    fetchSqlTrace,
    getActiveView,
    getHttpTraceEnabled,
    getHttpTraceSnapshot,
    isHttpTraceEnabled,
    newTraceId,
    setActiveView,
    setHttpTraceEnabled,
    sqlTraceApiUrl,
    sqlTracePageUrl,
    subscribeHttpTrace,
} from './http-trace';
export type {HttpTraceEntry, HttpTraceSnapshot, SqlTraceItem} from './http-trace';
export {resourceUrl, UPLOAD_URL} from './modules/upload';
export {powerApi} from './modules/power.ts';
export type {DesktopMenu, UserMenu} from './modules/power.ts';
export type {UserAccount} from './schemas/power/userAccount';
export type {Role} from './schemas/power/role';
export type {Org} from './schemas/config/org';
export {viewApi} from './modules/view';
export type {ViewRow, ViewRowQuery, ViewRowStatus} from './modules/view';
export {yupaiApi, YupaiMachineSizeHeader} from './modules/yupai.ts';
export type {
    YupaiOrder,
    YupaiOrderCompleteDateType,
    YupaiOrderCompleteGroup,
    YupaiOrderCompleteGroupDetail,
    YupaiOrderCompleteGroupDto,
    YupaiOrderCompleteGroupDetailDto,
    YupaiOrderCompleteGroupQuery,
    YupaiOrderCompleteListQuery,
    YupaiOrderCompleteDeliverPlanRow,
    YupaiOrderDeliverGroup,
    YupaiOrderDeliverGroupDepartment,
    YupaiOrderDto,
    YupaiOrderGroupDateType,
    YupaiOrderGroupQuery,
} from './modules/yupai.ts';
export {employeeApi} from './modules/employee';
export type {EmployeeDepartment, EmployeeQuery, EmployeeRecord} from './modules/employee';
export {loginApi} from './modules/login';
export type {UserInfo, LoginParams} from './modules/login';
export {sqlApi, S, N, B, OpS, OpN, OpB} from './modules/sql';
export type {SQLResult, SQLProcedure, SQLQuery, SimpleDataTable} from './modules/sql';
export {
    misProductionApi,
    misProductionMonitorApi,
    misMachineApi,
    misReportApi,
    misScheduleApi,
} from './modules/mis';
export {
    configApi
} from './modules/config';
export {biApi} from './modules/bi';
export type {BIList, BIQueryArg, BIData} from './modules/bi';
export type {ProductionWeekData} from './schemas/bi/productionWeekData';
export type {UserOrg} from './schemas/login/userOrgs';
export type {
    MisScheduleEmployee,
    MisAppletsQRCodeData,
    MisProduceDataReq,
    MisProduceDataRow,
    MisProductOutStoreBill,
    MisProductOutStoreBillListReq,
    ProductionMonitorQueryReq,
    ProductionMonitorOrderChangeReq,
    SalaryBonusMachRate,
    SalaryBonusMonth,
    SalaryBonusMonthDetail,
    SalaryDetailReq,
    SalaryPiecesCountGroupReq,
    ScheduleBJ,
    ScheduleUpdateReq,
} from './modules/mis';
export type {SalaryDetail, SalaryPiecesCountGroup} from './schemas/mis/scheduleSalary';
export type {
    ProductMonitorBJLog,
    ProductionMonitorDetail,
    ProductionMonitorQueryRes,
} from './schemas/mis/productionMonitorQuery';
export {dyOrderApi} from './modules/produce/dyOrder';
export {knitProcessApi} from './modules/plm/knitProcess';
export type {
    KnitProcessQuery,
    KnitProcessPaging,
    KnitProcessListResult,
    KnitProcess,
    KnitProcessMaterial,
    KnitProcessSizeSpec,
} from './modules/plm/knitProcess';
export {quotationApi, styleBriefApi} from './modules/plm/costQuotation';
export type {
    QuotationMode,
    QuotationQuery,
    QuotationPaging,
    QuotationListResult,
    QuotationExportFile,
    DesignCostDye,
    DesignCostKnitMaterial,
    DesignCostList,
    DesignCostOther,
    DesignCostSewMaterial,
    DesignCostWorker,
    SaleCost,
    SaleCostManager,
    SaleCostRun,
    StyleBrief,
} from './modules/plm/costQuotation';
export {styleApi} from './modules/plm/style';
export type {Style, StyleExtendFile, StyleInfo, StyleInfoParams, StyleListQuery} from './modules/plm/style';
export {ncCustomerApi} from './modules/nc/customer';
export type {CustomerQuery, NCCustClassTree, NCCustomer} from './modules/nc/customer';
export {defdocApi, DEFDOC_COLOR, DEFDOC_SIZE} from './modules/nc/defdoc';
export type {DefdocPageQuery, NCDefdoc} from './modules/nc/defdoc';
export {materialClassApi, partApi, PART_TYPE_COMPONENT, PART_TYPE_PART} from './modules/plm/part';
export type {PartListReq} from './modules/plm/part';
export type {Part} from './schemas/plm/part';
export type {MaterialClassTree} from './schemas/plm/materialClass';
export {sewProcessApi} from './modules/plm/sewProcess';
export type {
    SewProcess,
    SewProcessQuery,
    SewProcessPaging,
    SewProcessListResult,
    SewProcessMaterial,
    SewProcessWork,
    SewProcessWorkQuery,
    SewProcessWorkStep,
} from './modules/plm/sewProcess';
export {dyDictApi, dyOrderAuxApi, dyOrderFlowApi, dyQuotationApi, notifyApi} from './modules/produce/dyOrderFlow';
export type {DyQuotationTask} from './modules/produce/dyOrderFlow';
export type {
    DyOrderQuery,
    DyOrderSavePayload,
} from './modules/produce/types';
