// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.285 (Swagger 2.0)
// 生成时间: 2026-11-26T08:25:24.634Z
//
// 覆盖的接口:
//   GET /produce/dy/order/info — 打样单详情
//   POST /produce/dy/order/list — 打样单列表
//   POST /produce/dy/simpleType/query — 研发打样类型列表
//   POST /produce/dy/diffculty/query — 研发打样难度列表
//   POST /produce/dy/mlType/query — 打样面料类型列表
//   GET /produce/dy/order/produceWork — 打样单工序信息
//   GET /produce/dy/order/checkData — 打样单核版信息
//   GET /produce/dy/order/errData/list — 打样单异常记录
//   GET /produce/dy/order/td/query — 打样TD报告查询
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

// 打样难度
export const DyDiffcultySchema = z.object({
    CreateEmployee: z.string().nullish(), // 创建人
    CreateTime: z.string().nullish(), // 创建时间
    DifficultyDes: z.string().nullish(), // 难度描述
    DifficultyLevel: z.string().nullish(), // 难度等级
    ID: z.string().nullish(), // 唯一ID
    UpdateEmployee: z.string().nullish(), // 更新人
    UpdateTime: z.string().nullish(), // 更新时间
}).loose();
export type DyDiffculty = z.output<typeof DyDiffcultySchema>;

// 面料类型
export const DyMLTypeSchema = z.object({
    CreateEmployee: z.string().nullish(), // 创建人
    CreateTime: z.string().nullish(), // 创建时间
    DyePrice: z.number().nullish(), // 染色费用
    MLName: z.string().nullish(), // 面料名称
    TypeID: z.string().nullish(), // 唯一ID
    UpdateEmployee: z.string().nullish(), // 更新人
    UpdateTime: z.string().nullish(), // 更新时间
}).loose();
export type DyMLType = z.output<typeof DyMLTypeSchema>;

// 打样单核版信息
export const DyOrderCheckDataSchema = z.object({
    CheckMemo: z.string().nullish(), // 核版描述
    CheckStatus: z.number().int().nullish(), // 核版状态(1=未通过,2=通过)
    DyOrderID: z.string().nullish(), // 打样单ID
    ExtendVal1: z.string().nullish(), // 扩展字段1
    ExtendVal2: z.string().nullish(), // 扩展字段2
    ExtendVal3: z.string().nullish(), // 扩展字段3
    IsLast: z.boolean().nullish(), // 是否最新
    UpdateTime: z.string().nullish(), // 更新时间
    UpdateUser: z.string().nullish(), // 更新人
    UpdateUserNo: z.string().nullish(), // 更新人工号
}).loose();
export type DyOrderCheckData = z.output<typeof DyOrderCheckDataSchema>;

// 客户要求记录
export const DyOrderCustomerMemoLogSchema = z.object({
    CreateTime: z.string().nullish(), // 创建时间
    CreateUser: z.string().nullish(), // 创建人
    CustomerMemo: z.string().nullish(), // 客户要求
}).loose();
export type DyOrderCustomerMemoLog = z.output<typeof DyOrderCustomerMemoLogSchema>;

// 打样染色师傅意见
export const DyOrderDyeCheckDataSchema = z.object({
    DyOrderDyeCheckDataID: z.string().nullish(), // ID
    DyOrderID: z.string().nullish(), // 打样单ID
    IsSucc: z.number().int().nullish(), // 是否正确(0=否，1=是)
    LevelMemo: z.string().nullish(), // 等级描述
    Question: z.string().nullish(), // 问题
    SortNo: z.number().int().nullish(), // 序号
    UpdateTime: z.string().nullish(), // 更新时间
    UpdateUser: z.string().nullish(), // 更新人
    UpdateUserNo: z.string().nullish(), // 更新工号
}).loose();
export type DyOrderDyeCheckData = z.output<typeof DyOrderDyeCheckDataSchema>;

// 打样单异常记录
export const DyOrderErrDataSchema = z.object({
    CreateTime: z.string().nullish(), // 创建时间
    CreateUser: z.string().nullish(), // 创建人
    CreateUserNo: z.string().nullish(), // 创建人工号
    DyOrderErrDataID: z.string().nullish(), // ID
    DyOrderID: z.string().nullish(), // 打样单ID
    Memo: z.string().nullish(), // 异常描述
}).loose();
export type DyOrderErrData = z.output<typeof DyOrderErrDataSchema>;

// 打样单详情
export const DyOrderInfoSchema = z.object({
    AuditTime: z.string().nullish(), // 审核时间
    AuditUser: z.string().nullish(), // 审核人
    BillDate: z.string().nullish(), // 单据日期
    ColorSize: z.array(z.lazy(() => DyOrderColorSizeSchema)).nullish(), // 颜色尺码
    CreateTime: z.string().nullish(), // 创建时间
    CreateUser: z.string().nullish(), // 创建人
    Customer: z.string().nullish(), // 客户
    CustomerMemo: z.string().nullish(), // 客户要求
    CustomerMemoLogs: z.array(z.lazy(() => DyOrderCustomerMemoLogSchema)).nullish(), // 客户要求记录
    DiffcultyID: z.string().nullish(), // 难度系数ID
    DiffcultyName: z.string().nullish(), // 难度系数名称
    DyBillCode: z.string().nullish(), // 打样单据号
    DyOrderID: z.string().nullish(), // 打样单ID
    DyUser: z.string().nullish(), // 打样师傅
    DyeCheckData: z.array(z.lazy(() => DyOrderDyeCheckDataSchema)).nullish(), // 染色师傅意见
    DyeMemo: z.string().nullish(), // 染色要求
    EndDate: z.string().nullish(), // 样品交期(2001-01-01)
    ExtendFile: z.string().nullish(), // 附件
    ExtendFileName: z.string().nullish(), // 附件名称
    ExtendFileTime: z.string().nullish(), // 附件时间
    Image: z.string().nullish(), // 图片
    IsAudit: z.boolean().nullish(), // 是否审核
    IsDispatch: z.boolean().nullish(), // 是否派工
    IsLast: z.string().nullish(), // 是否最新
    IsSign: z.boolean().nullish(), // 是否签名
    MLID: z.string().nullish(), // 面料ID
    MLName: z.string().nullish(), // 面料类型
    Memo: z.string().nullish(), // 备注
    OrderCode: z.string().nullish(), // 订单号
    ProducePacks: z.array(z.lazy(() => DyOrderProducePackSchema)).nullish(), // 小包信息
    ProduceWork: z.array(z.lazy(() => DyOrderProduceWorkSchema)).nullish(), // 工序列表
    ProductName: z.string().nullish(), // 款式名称
    ProductType: z.string().nullish(), // 款式类型
    Qty: z.number().int().nullish(), // 数量
    ScanProcess: z.string().nullish(), // 最后扫描工序
    SewItems: z.array(z.lazy(() => DyOrderSewItemSchema)).nullish(), // 缝制辅料
    SewMemo: z.string().nullish(), // 缝制工艺
    SignTime: z.string().nullish(), // 签名时间
    SignUser: z.string().nullish(), // 签名人
    SimpleTypeID: z.string().nullish(), // 样品类别ID
    SimpleTypeName: z.string().nullish(), // 打样类别名称
    StyleCode: z.string().nullish(), // 款号(打样单号)
    SubmitTime: z.string().nullish(), // 发布时间
    UpdateTime: z.string().nullish(), // 更新时间
    UpdateUser: z.string().nullish(), // 更新人
    WorkPlace: z.string().nullish(), // 生产基地
    YPLevel: z.number().int().nullish(), // 样品等级
    Ywy: z.string().nullish(), // 业务员
    YwyDepartment: z.string().nullish(), // 业务员部门
    YwyNo: z.string().nullish(), // 业务员编号
}).loose();
export type DyOrderInfo = z.output<typeof DyOrderInfoSchema>;

// 打样单列表
export const DyOrderListSchema = z.object({
    AuditTime: z.string().nullish(), // 审核时间
    AuditUser: z.string().nullish(), // 审核人
    BillDate: z.string().nullish(), // 单据日期
    CheckMemo: z.string().nullish(), // 核版描述
    CheckStatus: z.number().int().nullish(), // 核版状态(0=未核版,1=未通过,2=通过)
    CreateTime: z.string().nullish(), // 创建时间
    CreateUser: z.string().nullish(), // 创建人
    CustomCheckStatus: z.number().int().nullish(), // 客户确认(0=未核版,1=未通过,2=通过)
    Customer: z.string().nullish(), // 客户
    CustomerMemo: z.string().nullish(), // 客户要求
    DiffcultyID: z.string().nullish(), // 难度系数ID
    DiffcultyName: z.string().nullish(), // 难度系数名称
    DyBillCode: z.string().nullish(), // 打样单据号
    DyOrderID: z.string(), // 打样单ID
    DyUser: z.string().nullish(), // 打样师傅
    DyeMemo: z.string().nullish(), // 染色要求
    EndDate: z.string().nullish(), // 样品交期(2001-01-01)
    ExtendFile: z.string().nullish(), // 附件
    ExtendFileName: z.string().nullish(), // 附件名称
    ExtendFileTime: z.string().nullish(), // 附件时间
    HasPrice: z.boolean().nullish(), // 是否已报价
    Image: z.string().nullish(), // 图片
    IsAudit: z.boolean().nullish(), // 是否审核
    IsDispatch: z.boolean().nullish(), // 是否派工
    IsLast: z.string().nullish(), // 是否最新
    IsSign: z.boolean().nullish(), // 是否签名
    JJ: z.string().nullish(), // 是否紧急
    MLName: z.string().nullish(), // 面料类型
    OrderCode: z.string().nullish(), // 订单号
    PlanEndDate: z.string().nullish(), // 研发计划交期
    ProductName: z.string().nullish(), // 款式名称
    ProductType: z.string().nullish(), // 产品类型
    Qty: z.number().int().nullish(), // 数量
    RowNo: z.number().int().nullish(), // 数据ID
    ScanProcess: z.string().nullish(), // 最后扫描工序
    SignTime: z.string().nullish(), // 签名时间
    SignUser: z.string().nullish(), // 签名人
    SimpleTypeID: z.string().nullish(), // 样品类别ID
    SimpleTypeName: z.string().nullish(), // 打样类别名称
    Status: z.number().int().nullish(), // 状态(0=草稿,1=已发布)
    StyleCode: z.string().nullish(), // 款号(打样单号)
    StyleLevel: z.string().nullish(), // 款式难度
    SubmitTime: z.string().nullish(), // 发布时间
    TDCheckStatus: z.number().int().nullish(), // TD确认(0=未核版,1=未通过,2=通过)
    TDUser: z.string().nullish(), // TD名称
    UpdateTime: z.string().nullish(), // 更新时间
    UpdateUser: z.string().nullish(), // 更新人
    WorkPlace: z.string().nullish(), // 产地
    YPLevel: z.number().int().nullish(), // 样品等级
    Ywy: z.string().nullish(), // 业务员
    YwyDepartment: z.string().nullish(), // 业务员部门
    YwyDepartmentID: z.string().nullish(), // 业务员部门ID
    YwyNo: z.string().nullish(), // 业务员编号
    get Children() {
        return z.array(DyOrderListSchema).nullish();
    },
}).loose();
export type DyOrderList = z.output<typeof DyOrderListSchema>;

// 打样小包信息
export const DyOrderProducePackSchema = z.object({
    Color: z.string().nullish(), // 颜色
    DispatchMasterID: z.string().nullish(), // 派工单ID
    DispatchNo: z.string().nullish(), // 派工单号
    PackQrCode: z.string().nullish(), // 小包号
    ProduceMasterID: z.string().nullish(), // 流程生产单ID
}).loose();
export type DyOrderProducePack = z.output<typeof DyOrderProducePackSchema>;

// 打样工序信息
export const DyOrderProduceWorkSchema = z.object({
    DyOrderID: z.string().nullish(), // 打样单号
    DyOrderProduceWorkID: z.string().nullish(), // 打样单工序ID
    Employee: z.string().nullish(), // 扫描人
    Rate: z.number().nullish(), // 倍率
    ScanTime: z.string().nullish(), // 扫描时间
    UpdateTime: z.string().nullish(), // 最后更新时间
    UpdateUser: z.string().nullish(), // 更新人
    WorkCode: z.string().nullish(), // 工序号
    WorkMmy: z.number().nullish(), // 工价
    WorkName: z.string().nullish(), // 工序名称
    WorkSerial: z.string().nullish(), // 工序序号
    WorkTime: z.number().nullish(), // 工时
}).loose();
export type DyOrderProduceWork = z.output<typeof DyOrderProduceWorkSchema>;

// 缝制辅料
export const DyOrderSewItemSchema = z.object({
    DyOrderID: z.string().nullish(), // 打样单ID
    ExtendVal1: z.string().nullish(), // 扩展字段1
    ExtendVal2: z.string().nullish(), // 扩展字段2
    ExtendVal3: z.string().nullish(), // 扩展字段3
    ExtendVal4: z.string().nullish(), // 扩展字段4
    ExtendVal5: z.string().nullish(), // 扩展字段5
    ItemColor: z.string().nullish(), // 辅料颜色
    ItemType: z.string().nullish(), // 辅料类型
    ItemVendor: z.string().nullish(), // 辅料供应商
}).loose();
export type DyOrderSewItem = z.output<typeof DyOrderSewItemSchema>;

// 打样颜色尺码
export const DyOrderColorSizeSchema = z.object({
    Color: z.string().nullish(), // 颜色
    ColorID: z.string().nullish(), // 颜色ID
    DyOrderColorSizeID: z.string().nullish(), // 颜色尺码ID
    DyOrderID: z.string().nullish(), // 打样单ID
    KnitColor: z.string().nullish(), // 提字色
    KnitColorID: z.string().nullish(), // 提字色ID
    Qty: z.number().int().nullish(), // 数量
    Size: z.string().nullish(), // 尺码
    SizeID: z.string().nullish(), // 尺码ID
    SortNo: z.number().int().nullish(), // 排序
}).loose();
export type DyOrderColorSize = z.output<typeof DyOrderColorSizeSchema>;

// 打样TD报告
export const DyOrderTDSchema = z.object({
    CreateTime: z.string().nullish(),
    CreateUser: z.string().nullish(),
    DyOrderID: z.string().nullish(), // 打样单号
    Pass: z.string().nullish(), // 是否合格(合格，不合格)
    TDMemo: z.string().nullish(), // 问题描述
    TDPart: z.string().nullish(), // 检验项
    TDType: z.string().nullish(), // 问题类型
}).loose();
export type DyOrderTD = z.output<typeof DyOrderTDSchema>;

// 研发打样类型
export const DySimpleTypeSchema = z.object({
    CreateEmployee: z.string().nullish(), // 创建人
    CreateTime: z.string().nullish(), // 创建时间
    DyePrice: z.number().nullish(), // 染色费用
    HasDyeQuest: z.boolean().nullish(), // 染色任务
    HasKnitQuest: z.boolean().nullish(), // 织造任务
    HasSewQuest: z.boolean().nullish(), // 缝制任务
    ProcessRoute: z.string().nullish(), // 打样工艺路线名称
    ProcessRouteID: z.string().nullish(), // 打样工艺路线ID
    SampleType: z.string().nullish(), // 打样类型名称
    SampleTypeDes: z.string().nullish(), // 打样类型描述
    TypeID: z.string().nullish(), // 唯一ID
    UpdateEmployee: z.string().nullish(), // 更新人
    UpdateTime: z.string().nullish(), // 更新时间
}).loose();
export type DySimpleType = z.output<typeof DySimpleTypeSchema>;
