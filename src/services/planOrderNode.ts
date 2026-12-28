import {sqlApi} from '@/api';
import type {PlanOrderNode} from '@/api/schemas/plan/planOrderNode';
import {ORG_NAME} from '@/store/orgs';
import {
    DATE_FORMAT,
    formatDate,
    formatDateTime,
    isBlank,
    pickByEnv,
    toDayjs,
    toNumberOrZero,
    toStringOrEmpty,
} from '@/utils';

/**
 * 订单计划节点（旧客户端 `Views/V0253/V0311.cs`、`Views/V0253/V0325.cs` 与
 * `Views/Dialog/V0311/PlanOrderNodeChangeLogForm.cs`）。
 *
 * 旧客户端这些窗体都直接查 transitDB 的 PlanOrderNode / PlanOrderNodeBatch /
 * PlanOrderNodeLog，没有对应的 HTTP 列表接口；这里把 SQL、行转换与派生列计算集中到
 * service，页面和界面桥只拿业务行。
 */

/** 缝制产线分组候选（旧客户端 `PlanConfig.SewGroups`） */
export const SEW_GROUPS: string[] = [
    '拷边款',
    '缝杯文胸款',
    '文胸/背心款',
    '带刀款',
    '拉皮双针款',
    '四针六线款',
    '拉链款',
    '粘合款',
];

/** 旧客户端 `Common.config.Env`：debug 查 DEV、release 查 PRO */
const ENV = pickByEnv({debug: 'DEV', release: 'PRO'});

/**
 * 计划结束日期被锁定后不能再改的日期列（旧客户端 `dateLockColumns`）。
 * 注意 `EndDate` 与另外 6 个节点日期同在这张表里。
 */
export const DATE_LOCK_COLUMNS: string[] = [
    'EndDate',
    'KnitStartDate',
    'KnitEndDate',
    'DyeStartDate',
    'DyeEndDate',
    'SewStartDate',
    'SewEndDate',
];

/**
 * 保存接口会重算、并在返回的节点上带回来的 12 个字段。
 * 旧客户端 `dataView1_RowUpdated` 在保存成功后把它们回填到当前行。
 */
const SAVE_RECOMPUTED_DATE_FIELDS = [
    'KnitStartDate',
    'KnitEndDate',
    'DyeStartDate',
    'DyeEndDate',
    'SewStartDate',
    'SewEndDate',
] as const;

const SAVE_RECOMPUTED_NUMBER_FIELDS = [
    'KnitRate',
    'KnitDays',
    'DyeRate',
    'DyeDays',
    'SewRate',
    'SewDays',
] as const;

export type PlanOrderNodeRow = Record<string, unknown> & {
    PlanOrderNodeID: string;
    OrderCode: string;
    OrderStatus: number;
    /** 派生：OrderStatus=2 为「下单」，其余「预排」（旧客户端 OrderStatusName） */
    OrderStatusName: string;
    StyleCode: string;
    ProductCode: string;
    ProductName: string;
    StartDate: string;
    EndDate: string;
    SrcEndDate: string;
    Qty: number;
    KnitWt: number;
    DyeWg: number;
    SewWt: number;
    KnitStartDate: string;
    KnitEndDate: string;
    KnitRate: number;
    KnitDays: number;
    DyeStartDate: string;
    DyeEndDate: string;
    DyeRate: number;
    DyeDays: number;
    SewStartDate: string;
    SewEndDate: string;
    SewRate: number;
    SewDays: number;
    SewMainWork: string;
    SewGroup: string;
    OrgID: string;
    KnitOrgID: string;
    IsErr: number;
    /** 派生：IsErr=1 */
    ErrChecked: boolean;
    ErrMsg: string;
    UpdateTime: string;
    /** 修改日志行上的更新人（主表行通常为空串） */
    UpdateUser: string;
    /** 派生：组织 ID → 组织名 */
    OrgName: string;
    /** 派生：KnitOrgID 为空时取 OrgName */
    KnitOrgName: string;
    /** 派生：EndDate - StartDate（天）；修改日志里的同类字段多算一天 */
    OrderDays: number;
    /** 派生：min(KnitDays,7) + min(DyeDays,10) + SewDays */
    NodeDays: number;
    DaysLock: number;
    /** 派生：DaysLock=1 */
    IsLockDate: boolean;
    QRDate: string;
    CompleteDate: string;
    YLDate: string;
    FLDate: string;
    BZFLDate: string;
    YLZLDate: string;
    YLDHDate: string;
    IsNew: number;
    CreateUser: string;
    /** 派生（旧客户端 UnboundExpression `AddDays([SewStartDate], -3)`）：辅料到仓期 */
    colFLDCDate: string;
    /** 派生（旧客户端 UnboundExpression `AddDays([EndDate], -1)`）：包装入库期 */
    colBZRKDate: string;
    /** 派生（旧客户端 UnboundExpression `[KnitWt] * [Qty] / 3600`）：织造总工时(h) */
    colZZZTime: number;
    /** 派生（旧客户端 UnboundExpression `[DyeWg] * [Qty] / 1000`）：染色总重量(KG) */
    colRSZWeight: number;
    /** 派生（旧客户端 UnboundExpression `[SewWt] * [Qty] / 3600`）：缝制总工时(h) */
    colFZZTime: number;
    /** 修改日志弹窗表格的行标识（主表行 main / 日志行 log-n） */
    _rowKey?: string;
};

export type PlanOrderNodeDerivedOptions = {
    /**
     * 订单周期是否 +1。
     *
     * 旧客户端主页面 `OrderDays = EndDate.SubDays(StartDate)`（不加），
     * 修改日志窗体写成了 `EndDate.SubDays(StartDate) + 1` —— 两个窗体本来就不一致，按原样还原。
     */
    inclusiveOrderDays?: boolean;
};

/**
 * 按当前字段重算派生列（旧客户端的属性 getter + UnboundExpression）。
 *
 * 行内改完单元格 / 保存后后端回填了新的节点日期，都要再过一次 ——
 * 不放任派生列停在上一次的值上。
 */
export function applyPlanOrderNodeDerived(
    row: PlanOrderNodeRow,
    options: PlanOrderNodeDerivedOptions = {},
): PlanOrderNodeRow {
    const start = toDayjs(row.StartDate);
    const end = toDayjs(row.EndDate);
    const sewStart = toDayjs(row.SewStartDate);
    const days = start && end ? end.startOf('day').diff(start.startOf('day'), 'day') : 0;
    const qty = row.Qty;
    return {
        ...row,
        OrderDays: days + (options.inclusiveOrderDays ? 1 : 0),
        NodeDays: Math.min(row.KnitDays, 7) + Math.min(row.DyeDays, 10) + row.SewDays,
        colZZZTime: row.KnitWt * qty / 3600,
        colRSZWeight: row.DyeWg * qty / 1000,
        colFZZTime: row.SewWt * qty / 3600,
        colFLDCDate: sewStart ? sewStart.subtract(3, 'day').format(DATE_FORMAT) : '',
        colBZRKDate: end ? end.subtract(1, 'day').format(DATE_FORMAT) : '',
    };
}

/** SQL 行（全部是字符串）→ 业务行 + 派生列 */
function toPlanOrderNodeRow(
    raw: Record<string, unknown>,
    options: PlanOrderNodeDerivedOptions = {},
): PlanOrderNodeRow {
    const orderStatus = toNumberOrZero(raw.OrderStatus);
    const isErr = toNumberOrZero(raw.IsErr);
    const daysLock = toNumberOrZero(raw.DaysLock);
    const orgId = toStringOrEmpty(raw.OrgID);
    const knitOrgId = toStringOrEmpty(raw.KnitOrgID);
    const orgName = ORG_NAME(orgId);
    const row: PlanOrderNodeRow = {
        PlanOrderNodeID: toStringOrEmpty(raw.PlanOrderNodeID),
        OrderCode: toStringOrEmpty(raw.OrderCode),
        OrderStatus: orderStatus,
        OrderStatusName: orderStatus === 2 ? '下单' : '预排',
        StyleCode: toStringOrEmpty(raw.StyleCode),
        ProductCode: toStringOrEmpty(raw.ProductCode),
        ProductName: toStringOrEmpty(raw.ProductName),
        StartDate: formatDate(raw.StartDate),
        EndDate: formatDate(raw.EndDate),
        SrcEndDate: formatDate(raw.SrcEndDate),
        Qty: toNumberOrZero(raw.Qty),
        KnitWt: toNumberOrZero(raw.KnitWt),
        DyeWg: toNumberOrZero(raw.DyeWg),
        SewWt: toNumberOrZero(raw.SewWt),
        KnitStartDate: formatDate(raw.KnitStartDate),
        KnitEndDate: formatDate(raw.KnitEndDate),
        KnitRate: toNumberOrZero(raw.KnitRate),
        KnitDays: toNumberOrZero(raw.KnitDays),
        DyeStartDate: formatDate(raw.DyeStartDate),
        DyeEndDate: formatDate(raw.DyeEndDate),
        DyeRate: toNumberOrZero(raw.DyeRate),
        DyeDays: toNumberOrZero(raw.DyeDays),
        SewStartDate: formatDate(raw.SewStartDate),
        SewEndDate: formatDate(raw.SewEndDate),
        SewRate: toNumberOrZero(raw.SewRate),
        SewDays: toNumberOrZero(raw.SewDays),
        SewMainWork: toStringOrEmpty(raw.SewMainWork),
        SewGroup: toStringOrEmpty(raw.SewGroup),
        OrgID: orgId,
        KnitOrgID: knitOrgId,
        IsErr: isErr,
        ErrChecked: isErr === 1,
        ErrMsg: toStringOrEmpty(raw.ErrMsg),
        UpdateTime: formatDateTime(raw.UpdateTime),
        UpdateUser: toStringOrEmpty(raw.UpdateUser),
        OrgName: orgName,
        KnitOrgName: isBlank(knitOrgId) ? orgName : ORG_NAME(knitOrgId),
        OrderDays: 0,
        NodeDays: 0,
        DaysLock: daysLock,
        IsLockDate: daysLock === 1,
        QRDate: formatDate(raw.QRDate),
        CompleteDate: formatDate(raw.CompleteDate),
        YLDate: formatDate(raw.YLDate),
        FLDate: formatDate(raw.FLDate),
        BZFLDate: formatDate(raw.BZFLDate),
        YLZLDate: formatDate(raw.YLZLDate),
        YLDHDate: formatDate(raw.YLDHDate),
        IsNew: toNumberOrZero(raw.IsNew),
        CreateUser: toStringOrEmpty(raw.CreateUser),
        colFLDCDate: '',
        colBZRKDate: '',
        colZZZTime: 0,
        colRSZWeight: 0,
        colFZZTime: 0,
    };
    return applyPlanOrderNodeDerived(row, options);
}

/**
 * 把保存接口返回的节点回填到当前行（旧客户端 `dataView1_RowUpdated`）。
 *
 * `current` 与 `sent` 是同一行在两份时刻的值：保存期间用户又改过的字段
 * 不拿服务器的旧结果覆盖；其余按返回节点回填 12 个重算字段。
 * 没有变化时返回 null（调用方不必 setRows）。
 */
export function applySavedPlanOrderNode(
    current: PlanOrderNodeRow,
    sent: PlanOrderNodeRow,
    saved: PlanOrderNode | null | undefined,
): PlanOrderNodeRow | null {
    if (!saved || isBlank(saved.PlanOrderNodeID)) return null;
    const next: PlanOrderNodeRow = {...current};
    let changed = false;
    SAVE_RECOMPUTED_DATE_FIELDS.forEach((field) => {
        if (toStringOrEmpty(current[field]) !== toStringOrEmpty(sent[field])) return;
        const value = formatDate(saved[field]);
        if (value !== next[field]) {
            next[field] = value;
            changed = true;
        }
    });
    SAVE_RECOMPUTED_NUMBER_FIELDS.forEach((field) => {
        if (toStringOrEmpty(current[field]) !== toStringOrEmpty(sent[field])) return;
        const value = toNumberOrZero(saved[field]);
        if (value !== next[field]) {
            next[field] = value;
            changed = true;
        }
    });
    return changed ? applyPlanOrderNodeDerived(next) : null;
}

/** 订单计划节点列表（旧客户端 V0311.loadData 的 SQL） */
export async function loadPlanOrderNodeRows(): Promise<PlanOrderNodeRow[]> {
    const sql = `
SELECT a.*,b.QRDate,b.CompleteDate,b.YLDate,b.FLDate,b.KnitOrgID FROM [transitDB].dbo.PlanOrderNode a
LEFT JOIN (SELECT OrderCode,StyleCode,MIN(QRDate) as QRDate,Env,MIN(CompleteDate) as CompleteDate,MIN(YLDate) as YLDate,MIN(FLDate) as FLDate,KnitOrgID
           FROM [transitDB].dbo.YupaiOrder WHERE IsDel = 0 GROUP BY OrderCode,StyleCode,Env,KnitOrgID) b ON a.OrderCode = b.OrderCode AND a.StyleCode = b.StyleCode AND a.Env = b.Env
WHERE a.IsDel = 0 AND a.Env = ? ORDER BY IsErr DESC,OrderStatus,a.OrderCode,a.StyleCode
`;
    const result = await sqlApi.query({SQL: sql, Args: [ENV]});
    return (result.data?.DataVals ?? []).map((raw) => toPlanOrderNodeRow(raw));
}

/**
 * 修改日志（旧客户端 `PlanOrderNodeChangeLogForm`）：第一行是当前节点本身，
 * 后面按 `LogTime DESC` 追加历史行 —— 旧窗体把两段合进同一张表。
 */
export async function loadPlanOrderNodeChangeLogRows(
    planOrderNodeID: string,
): Promise<PlanOrderNodeRow[]> {
    const mainSql = `
SELECT a.*,b.QRDate,b.CompleteDate,b.YLDate,b.FLDate FROM [transitDB].dbo.PlanOrderNode a 
LEFT JOIN [transitDB].dbo.YupaiOrder b ON a.OrderCode = b.OrderCode AND a.StyleCode = b.StyleCode AND a.Env = b.Env AND b.IsDel = 0
WHERE a.IsDel = 0 AND a.Env = ? AND PlanOrderNodeID = ?
`;
    const mainResult = await sqlApi.query({SQL: mainSql, Args: [ENV, planOrderNodeID]});
    const mainRaw = (mainResult.data?.DataVals ?? [])[0];
    if (!mainRaw) throw new Error('主数据获取失败');

    const logSql = `
SELECT a.*,b.QRDate,b.CompleteDate,b.YLDate,b.FLDate FROM [transitDB].dbo.PlanOrderNodeLog a 
LEFT JOIN [transitDB].dbo.YupaiOrder b ON a.OrderCode = b.OrderCode AND a.StyleCode = b.StyleCode AND a.Env = b.Env AND b.IsDel = 0
WHERE a.PlanOrderNodeID = ? ORDER BY A.LogTime DESC
`;
    const logResult = await sqlApi.query({SQL: logSql, Args: [planOrderNodeID]});
    const logRaws = logResult.data?.DataVals ?? [];

    return [
        {...toPlanOrderNodeRow(mainRaw, {inclusiveOrderDays: true}), _rowKey: 'main'},
        ...logRaws.map((raw, index) => ({
            ...toPlanOrderNodeRow(raw, {inclusiveOrderDays: true}),
            _rowKey: `log-${index}`,
        })),
    ];
}

/* ────────────────────────── 订单计划节点(分批) V0325 ────────────────────────── */

/** 旧客户端 `filterErrMsg`：加载后把这条异常消息的行直接滤掉 */
const PLAN_ORDER_NODE_BATCH_FILTER_ERR_MSG = '计划订单节点数据不存在';

/**
 * V0325 可编辑的计划日期列。
 *
 * 旧客户端构造函数里把所有列的 `AllowEdit` 设成 `FieldName.Contains("Real")`，
 * 也就是只有下面 6 个来自 `PlanOrderNodeSet` 的计划日期可以改。
 */
export const PLAN_ORDER_NODE_BATCH_REAL_DATE_FIELDS = [
    'RealKnitStartDate',
    'RealKnitEndDate',
    'RealDyeStartDate',
    'RealDyeEndDate',
    'RealSewStartDate',
    'RealSewEndDate',
] as const;

export type PlanOrderNodeBatchRow = Record<string, unknown> & {
    PlanOrderNodeBatchID: string;
    ProjectCode: string;
    OrderCode: string;
    ProjectType: number;
    /** 派生：1 正式单，2 预排，其余 下单(无计划单) */
    ProjectTypeName: string;
    StyleCode: string;
    ProductCode: string;
    ProductName: string;
    Color: string;
    Size: string;
    StartDate: string;
    EndDate: string;
    Qty: number;
    KnitWt: number;
    DyeWg: number;
    SewWt: number;
    /** 派生：SewWt / SewRate * Qty / 3600（旧客户端 UnboundExpression） */
    colFZTotalHour: number;
    KnitStartDate: string;
    RealKnitStartDate: string;
    KnitEndDate: string;
    RealKnitEndDate: string;
    KnitRate: number;
    KnitDays: number;
    DyeStartDate: string;
    RealDyeStartDate: string;
    DyeEndDate: string;
    RealDyeEndDate: string;
    DyeRate: number;
    DyeDays: number;
    SewStartDate: string;
    RealSewStartDate: string;
    SewEndDate: string;
    RealSewEndDate: string;
    SewRate: number;
    SewDays: number;
    SewGroup: string;
    OrgID: string;
    IsErr: number;
    /** 派生：IsErr=1 */
    ErrChecked: boolean;
    ErrMsg: string;
    /** 旧客户端 Designer 的 FieldName 是 UpdateTime；表里没有时退回 CreateTime */
    UpdateTime: string;
    /** 派生：组织 ID → 组织名 */
    OrgName: string;
    /** 派生：EndDate - StartDate + 1（天，旧客户端 V0325 的口径） */
    OrderDays: number;
};

/** 按当前字段重算 V0325 的派生列（旧客户端的属性 getter + UnboundExpression） */
export function applyPlanOrderNodeBatchDerived(
    row: PlanOrderNodeBatchRow,
): PlanOrderNodeBatchRow {
    const start = toDayjs(row.StartDate);
    const end = toDayjs(row.EndDate);
    const days = start && end ? end.startOf('day').diff(start.startOf('day'), 'day') : 0;
    const sewRate = toNumberOrZero(row.SewRate);
    return {
        ...row,
        OrderDays: days + 1,
        colFZTotalHour: sewRate > 0 ? row.SewWt / sewRate * row.Qty / 3600 : 0,
    };
}

/** SQL 行 → V0325 业务行 + 派生列 */
function toPlanOrderNodeBatchRow(raw: Record<string, unknown>): PlanOrderNodeBatchRow {
    const projectType = toNumberOrZero(raw.ProjectType);
    const isErr = toNumberOrZero(raw.IsErr);
    const orgId = toStringOrEmpty(raw.OrgID);
    const row: PlanOrderNodeBatchRow = {
        PlanOrderNodeBatchID: toStringOrEmpty(raw.PlanOrderNodeBatchID),
        ProjectCode: toStringOrEmpty(raw.ProjectCode),
        OrderCode: toStringOrEmpty(raw.OrderCode),
        ProjectType: projectType,
        ProjectTypeName: projectType === 1
            ? '正式单'
            : projectType === 2
                ? '预排'
                : '下单(无计划单)',
        StyleCode: toStringOrEmpty(raw.StyleCode),
        ProductCode: toStringOrEmpty(raw.ProductCode),
        ProductName: toStringOrEmpty(raw.ProductName),
        Color: toStringOrEmpty(raw.Color),
        Size: toStringOrEmpty(raw.Size),
        StartDate: formatDate(raw.StartDate),
        EndDate: formatDate(raw.EndDate),
        Qty: toNumberOrZero(raw.Qty),
        KnitWt: toNumberOrZero(raw.KnitWt),
        DyeWg: toNumberOrZero(raw.DyeWg),
        SewWt: toNumberOrZero(raw.SewWt),
        colFZTotalHour: 0,
        KnitStartDate: formatDate(raw.KnitStartDate),
        RealKnitStartDate: formatDate(raw.RealKnitStartDate),
        KnitEndDate: formatDate(raw.KnitEndDate),
        RealKnitEndDate: formatDate(raw.RealKnitEndDate),
        KnitRate: toNumberOrZero(raw.KnitRate),
        KnitDays: toNumberOrZero(raw.KnitDays),
        DyeStartDate: formatDate(raw.DyeStartDate),
        RealDyeStartDate: formatDate(raw.RealDyeStartDate),
        DyeEndDate: formatDate(raw.DyeEndDate),
        RealDyeEndDate: formatDate(raw.RealDyeEndDate),
        DyeRate: toNumberOrZero(raw.DyeRate),
        DyeDays: toNumberOrZero(raw.DyeDays),
        SewStartDate: formatDate(raw.SewStartDate),
        RealSewStartDate: formatDate(raw.RealSewStartDate),
        SewEndDate: formatDate(raw.SewEndDate),
        RealSewEndDate: formatDate(raw.RealSewEndDate),
        SewRate: toNumberOrZero(raw.SewRate),
        SewDays: toNumberOrZero(raw.SewDays),
        SewGroup: toStringOrEmpty(raw.SewGroup),
        OrgID: orgId,
        IsErr: isErr,
        ErrChecked: isErr === 1,
        ErrMsg: toStringOrEmpty(raw.ErrMsg),
        UpdateTime: formatDateTime(raw.UpdateTime) || formatDateTime(raw.CreateTime),
        OrgName: ORG_NAME(orgId),
        OrderDays: 0,
    };
    return applyPlanOrderNodeBatchDerived(row);
}

/**
 * 订单计划节点(分批)列表（旧客户端 `V0325.loadData` 的 SQL）。
 *
 * `orgId` 为空表示不按组织过滤（旧客户端组织下拉的「全部」）。
 */
export async function loadPlanOrderNodeBatchRows(
    orgId: string,
): Promise<PlanOrderNodeBatchRow[]> {
    const args = [ENV];
    let sql = `
SELECT a.*,s.KnitStartDate as RealKnitStartDate,s.KnitEndDate as RealKnitEndDate,
       s.DyeStartDate as RealDyeStartDate,s.DyeEndDate as RealDyeEndDate,
       s.SewStartDate as RealSewStartDate,s.SewEndDate as RealSewEndDate
  FROM [transitDB].dbo.PlanOrderNodeBatch a
  LEFT JOIN [transitDB].dbo.PlanOrderNodeSet s
    ON s.OrderCode = a.OrderCode
   AND s.StyleCode = a.StyleCode
   AND s.POEndDate = a.EndDate
   AND s.OrgID = a.OrgID
   AND s.Color = a.Color
   AND s.Size = a.Size
 WHERE a.IsDel = 0 AND a.Env = ?`;
    if (!isBlank(orgId)) {
        sql += ' AND a.OrgID = ?';
        args.push(orgId);
    }
    sql += ' ORDER BY IsErr DESC,ProjectType,a.OrderCode,a.StyleCode';

    const result = await sqlApi.query({SQL: sql, Args: args});
    return (result.data?.DataVals ?? [])
        .filter((raw) => toStringOrEmpty(raw.ErrMsg) !== PLAN_ORDER_NODE_BATCH_FILTER_ERR_MSG)
        .map((raw) => toPlanOrderNodeBatchRow(raw));
}

/**
 * 保存 V0325 的计划日期（旧客户端 `dataView1_RowUpdated` 调存储过程）。
 *
 * 六个 Real* 日期无论这次改了哪一格都整组提交，空值传空串；
 * 存储过程报错时由 `sqlApi.procedure` 抛出。
 */
export async function savePlanOrderNodeBatchPlanDate(
    row: PlanOrderNodeBatchRow,
    user: {EmpID?: string; EmpName?: string} | null,
): Promise<void> {
    await sqlApi.procedure({
        ProcedureName: '[transitDB].dbo.PlanOrderNodeSetPlanDate',
        Args: {
            orderCode: toStringOrEmpty(row.OrderCode),
            styleCode: toStringOrEmpty(row.StyleCode),
            orgID: toStringOrEmpty(row.OrgID),
            poEndDate: formatDate(row.EndDate),
            color: toStringOrEmpty(row.Color),
            size: toStringOrEmpty(row.Size),
            userNo: toStringOrEmpty(user?.EmpID),
            user: toStringOrEmpty(user?.EmpName),
            knitStartDate: formatDate(row.RealKnitStartDate),
            knitEndDate: formatDate(row.RealKnitEndDate),
            dyeStartDate: formatDate(row.RealDyeStartDate),
            dyeEndDate: formatDate(row.RealDyeEndDate),
            sewStartDate: formatDate(row.RealSewStartDate),
            sewEndDate: formatDate(row.RealSewEndDate),
        },
    });
}
