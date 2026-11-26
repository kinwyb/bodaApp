/**
 * 打样单（PLM 打样管理 > 打样单）业务类型。
 *
 * 字段名与后端 `/produce/dy/**` 的响应一一对应：列表行来自 `/order/list`，
 * 详情来自 `/order/info`。两者是同一张表的不同投影，共用 `DyOrderRow` 的公共段。
 *
 * ⚠️ 这批接口目前**没有 zod schema**：静态逆向只能确认字段名，确认不了类型
 * （后端可能把数量和布尔位返回成字符串/0-1）。等拿到可登录账号实测一次响应后，
 * 再按实测结果补 `src/api/schemas/produce/`，不要凭字段名猜 schema ——
 * 猜错会让 `fetchParsed` 直接抛「响应格式不符合约定」，整页不可用。
 */

/** 颜色 × 尺码 × 数量（详情里的只读矩阵、表单里的可编辑矩阵共用） */
export type DyOrderColorSize = {
    Color?: string | null;
    Size?: string | null;
    Qty?: number | null;
};

/** 缝制辅料一行：类别 / 颜色 / 指定供应商 / 备注 */
export type DyOrderSewItem = {
    ItemType?: string | null;
    ItemColor?: string | null;
    ItemVendor?: string | null;
    /** 后端把「备注」放在这个通用扩展列里 */
    ExtendVal1?: string | null;
};

/** 染色师傅意见一行（光照色牢度、水洗色牢度两条） */
export type DyOrderDyeCheck = {
    DyOrderDyeCheckDataID?: string | null;
    DyOrderID?: string | null;
    /** 问题项，如「光照色牢度是否能达客要求」 */
    Question?: string | null;
    /** 0 = 否，1 = 是，-1 = 未选 */
    IsSucc?: number | null;
    /** 判为「否」时填的等级评估说明 */
    LevelMemo?: string | null;
};

/** 流程图节点 */
export type DyOrderProduceWork = {
    WorkName?: string | null;
    Employee?: string | null;
    ScanTime?: string | null;
    icon?: string | null;
    color?: string | null;
    size?: string | null;
};

/**
 * 列表行。
 *
 * 36 个业务列 + 命令守卫需要的 `DyOrderID` / `SimpleTypeID` / `YwyNo`。
 * `Status` 0=未发布 1=已发布；`Is*` 系列后端给的是布尔位（0/1 或 true/false，
 * 逆向无法区分，界面上统一按「真值即已发生」判断）。
 */
export type DyOrderRow = {
    DyOrderID: string;
    DyBillCode?: string | null;
    StyleCode?: string | null;
    ProductName?: string | null;
    /** 0=未发布，1=已发布 */
    Status?: number | null;
    WorkPlace?: string | null;
    ScanProcess?: string | null;
    /** 1=常规款，2=精品款（列表按数字渲染，不是文本） */
    YPLevel?: string | number | null;
    SimpleTypeName?: string | null;
    /** 样品类别 ID：难度系数与特殊设置的守卫要按它判白名单 */
    SimpleTypeID?: string | null;
    Customer?: string | null;
    /** 是否加急：空串=不加急，有值就是加急标记（旧表格直接显示这个文本） */
    JJ?: string | null;
    /** 款式难度（A/B/C 分类） */
    StyleLevel?: string | null;
    ProductType?: string | null;
    IsAudit?: boolean | null;
    IsSign?: boolean | null;
    IsDispatch?: boolean | null;
    /** 是否维护过工价 */
    HasPrice?: boolean | null;
    /** 核板是否合格：1=不合格，2=合格 */
    CheckStatus?: string | number | null;
    TDCheckStatus?: string | number | null;
    CustomCheckStatus?: string | number | null;
    EndDate?: string | null;
    PlanEndDate?: string | null;
    DiffcultyName?: string | null;
    DyUser?: string | null;
    Qty?: number | null;
    CreateUser?: string | null;
    CreateTime?: string | null;
    SubmitTime?: string | null;
    Ywy?: string | null;
    /** 业务员工号：发通知时用 */
    YwyNo?: string | null;
    YwyDepartment?: string | null;
    AuditUser?: string | null;
    AuditTime?: string | null;
    SignUser?: string | null;
    SignTime?: string | null;
    TDUser?: string | null;
    UpdateUser?: string | null;
    UpdateTime?: string | null;
    OrderCode?: string | null;
    /** 旧表格的 row-key，可能重复，不要拿它当主键 */
    RowNo?: number | null;
};

/** 客户要求变更记录 */
export type DyOrderCustomerMemoLog = {
    StyleID?: string | null;
    Memo?: string | null;
    CreateTime?: string | null;
    CreateUser?: string | null;
};

/** 详情：列表行字段全集 + 单据内容 */
export type DyOrderDetail = DyOrderRow & {
    ColorSize?: DyOrderColorSize[] | null;
    ColorList?: string[] | null;
    SizeList?: string[] | null;
    QtyList?: DyOrderColorSize[] | null;
    SewItems?: DyOrderSewItem[] | null;
    SewMemo?: string | null;
    DyeMemo?: string | null;
    Memo?: string | null;
    CustomerMemo?: string | null;
    /** null 表示还没填过染色意见（旧代码按 null 判断新建行） */
    DyeCheckData?: DyOrderDyeCheck[] | null;
    ProduceWork?: DyOrderProduceWork[] | null;
    CustomerMemoLogs?: DyOrderCustomerMemoLog[] | null;
    ProducePacks?: Record<string, unknown>[] | null;
    Image?: string | null;
    ExtendFile?: string | null;
    ExtendFileName?: string | null;
    ExtendFileTime?: string | null;
    CreateTime?: string | null;
};

/** 列表查询条件（字段名就是后端入参名） */
export type DyOrderQuery = {
    StartDate?: string;
    EndDate?: string;
    /** 打样单号 */
    StyleCode?: string;
    /** 业务员 */
    Ywy?: string;
    /** 打样师（姓名，不是工号） */
    DyUser?: string;
    /** TD 工号 */
    TD?: string;
    SimpleTypeID?: string;
    OrderCode?: string;
    /** 0=全部，1=未审核 */
    AuditStatus?: number;
};

/** 新增 / 编辑 / 复制的提交体 */
export type DyOrderSavePayload = {
    DyOrderID?: string;
    StyleCode?: string;
    ProductName?: string;
    SimpleTypeID?: string;
    EndDate?: string;
    Ywy?: string;
    YwyNo?: string;
    DyUser?: string;
    YPLevel?: string;
    WorkPlace?: string;
    ProductType?: string;
    OrderCode?: string;
    Customer?: string;
    CustomerMemo?: string;
    DyeMemo?: string;
    SewMemo?: string;
    Memo?: string;
    Image?: string;
    ExtendFile?: string;
    ExtendFileName?: string;
    ColorSize?: DyOrderColorSize[];
    SewItems?: DyOrderSewItem[];
};

/** 品质确认记录（打样核板 / TD 确认 / 客户确认共用一张表） */
export type DyOrderCheckRecord = {
    DyOrderCheckID?: string | null;
    DyOrderID?: string | null;
    /** 1=打样核板，2=TD 确认，3=客户确认 */
    CheckType?: number | null;
    /** 合格 / 不合格 */
    CheckStatus?: string | null;
    CheckMemo?: string | null;
    UpdateUser?: string | null;
    UpdateTime?: string | null;
    file?: string | null;
};

/** 核板问题记录 */
export type DyOrderErrRecord = {
    ID?: string | null;
    DyOrderID?: string | null;
    /** 问题类别：筒布问题 / 成品问题 */
    TDType?: string | null;
    /** 检验项 */
    TDPart?: string | null;
    /** 检验结果 */
    Pass?: string | null;
    /** 问题描述 */
    TDMemo?: string | null;
    CreateUser?: string | null;
    CreateTime?: string | null;
};

/** 维护工价一行 */
export type DyOrderProduceWorkRow = {
    WorkSerial?: string | null;
    WorkCode?: string | null;
    WorkName?: string | null;
    WorkMmy?: number | string | null;
    Rate?: number | string | null;
    WorkTime?: number | string | null;
    UpdateUser?: string | null;
    UpdateTime?: string | null;
};

/** 字典项：样品类别 */
export type DyOrderSimpleType = {
    TypeID?: string | null;
    SampleType?: string | null;
};

/** 字典项：难度系数 */
export type DyOrderDifficulty = {
    ID?: string | null;
    DifficultyLevel?: string | null;
};

/** 字典项：面料类型 */
export type DyOrderMlType = {
    ID?: string | null;
    MlTypeName?: string | null;
    [key: string]: unknown;
};
