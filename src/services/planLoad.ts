import {http, sqlApi} from '@/api';
import {
    PlanLoadActionResultSchema,
    PlanLoadExtraCompleteSchema,
    PlanLoadKnitOrderDeliverySchema,
} from '@/api/schemas/plan/planLoad';
import {ORG_NAME} from '@/store/orgs';
import {
    isBlank,
    toNumberOrZero,
    toStringOrEmpty,
} from '@/utils';

const PLAN_TYPE = 1;
const WORK_SECONDS_PER_HOUR = 3600;

/**
 * 一级计划 · 织造产能（旧客户端 `Views/V0253/V0308/V0309.cs` 与
 * `Views/Dialog/V0309/*`）。
 *
 * 旧客户端在这组页面里直查 transitDB 的 PlanLoad/PlanLoadState/PlanLoadGroup 等表。
 * 这里把那些 SQL、存储过程和产能汇总规则集中到 service，页面和弹窗只拿业务行。
 */

export type PlanLoadQuery = {
    orgId: string;
    workPlace: string;
    orderCode: string;
};

function weekNameOf(year: number, weekNum: number): string {
    return `${year}第${String(weekNum).padStart(2, '0')}周`;
}

export type PlanLoadOrderSettingRow = Record<string, unknown> & {
    _rowKey: string;
    ProjectCode: string;
    OrderCode: string;
    ProductCode: string;
    ProductName: string;
    OrderDate: string;
    DeliveryDate: string;
    StartDate: string;
    EndDate: string;
    Color: string;
    Size: string;
    Qty: number;
    ProjectType: number;
    ProjectTypeName: string;
    Gs: number;
    WorkHour: number;
    PlanGroup: string;
    SrcPlanGroup: string;
    IsOut: number;
    OutTag: boolean;
    WorkPlace: string;
    OrgID: string;
    OrgName: string;
};

export type PlanLoadWeekDetailRow = Record<string, unknown> & {
    _rowKey: string;
    ProjectCode: string;
    OrderCode: string;
    ProductCode: string;
    ProductName: string;
    OrderDate: string;
    DeliveryDate: string;
    StartDate: string;
    EndDate: string;
    Color: string;
    Size: string;
    ProjectType: number;
    ProjectTypeName: string;
    Year: number;
    WeekNum: number;
    WorkDate: string;
    Qty: number;
    Gs: number;
    WorkHour: number;
    PlanGroup: string;
    SrcPlanGroup: string;
    IsOut: number;
    OutTag: boolean;
    WorkPlace: string;
    OrgID: string;
    OrgName: string;
};

export type PlanLoadOrderDetailRow = Record<string, unknown> & {
    _rowKey: string;
    OrderCode: string;
    ProductCode: string;
    ProductName: string;
    ProjectType: number;
    ProjectTypeName: string;
    Year: number;
    WeekNum: number;
    WeekName: string;
    Qty: number;
    Gs: number;
    WorkHour: number;
    PlanGroup: string;
};

function projectTypeName(value: number, includeNoPlan = false): string {
    if (value === 1) return '正式';
    if (value === 2) return '预排';
    return includeNoPlan ? '下单(无计划单)' : '预排';
}

function rowKeyOf(...values: unknown[]): string {
    return values.map((value) => toStringOrEmpty(value)).join('|');
}

function planLoadOrgName(orgId: unknown): string {
    const id = toStringOrEmpty(orgId);
    if (id === '0001E610000000KO20VW') return '义乌';
    if (id === '0001E610000000KTWQDG') return '山西';
    if (id === '0001E610000000KWHO9D') return '越南';
    return ORG_NAME(id);
}

/** 订单设置弹窗（旧客户端 `PlanLoadOrderSetting.LoadData()`） */
export async function loadPlanLoadOrderSettingRows(
    orgId: string,
): Promise<PlanLoadOrderSettingRow[]> {
    let sql = `
SELECT a.ProjectCode,a.OrderCode,a.ProductCode,a.ProductName,a.OrderDate,a.DeliveryDate,a.StartDate,a.EndDate,a.Color,a.Size,a.Qty,a.ProjectType,ISNULL(a.Gs,0) as Gs,a.PlanGroup as SrcPlanGroup,c.ParentGroup as PlanGroup,ISNULL(b.IsOut,0) as IsOut,b.WorkPlace,a.OrgID
FROM [transitDB].dbo.PlanOrderLoad a
INNER JOIN (SELECT PlanGroup,OrgID,PlanType,ParentGroup FROM [transitDB].dbo.PlanLoadGroup GROUP BY PlanGroup,OrgID,PlanType,ParentGroup) c ON a.PlanGroup = c.PlanGroup AND a.OrgID = c.OrgID and a.PlanType = c.PlanType
LEFT JOIN [transitDB].dbo.PlanOrderState b ON b.PlanType = a.PlanType AND b.ProjectCode = a.ProjectCode AND b.ProductName = a.ProductName AND a.OrgID = b.OrgID AND ((a.ProjectType != 1 AND b.Size = c.ParentGroup) OR b.Size = a.Size) AND b.IsOut IS NOT NULL
WHERE a.PlanType = 1
    AND a.ProjectCode NOT IN (SELECT ProjectCode FROM [transitDB].dbo.PlanOrderState WHERE IsWW = 1)
    AND NOT EXISTS (SELECT 1 FROM [transitDB].dbo.PlanOrderState AS PlanOrderState_1 WHERE PlanType = a.PlanType AND IsEnd = 1 AND OrderCode = a.OrderCode AND ProductCode = a.ProductCode AND Color = a.Color AND Size = a.Size)
    AND a.ProjectCode NOT IN (SELECT ProjectCode FROM [transitDB].dbo.PlanErrProjectCode)
`;
    const args: string[] = [];
    if (!isBlank(orgId)) {
        sql += ' AND a.OrgID = ? ';
        args.push(orgId);
    }
    sql += ' ORDER BY a.ProjectType,a.ProjectCode,a.OrderCode,a.ProductCode,a.ProductName ';
    const result = await sqlApi.query({SQL: sql, Args: args});
    return (result.data?.DataVals ?? []).map((row) => {
        const qty = toNumberOrZero(row.Qty);
        const gs = toNumberOrZero(row.Gs);
        const projectType = toNumberOrZero(row.ProjectType);
        const isOut = toNumberOrZero(row.IsOut);
        return {
            _rowKey: rowKeyOf(row.ProjectCode, row.OrderCode, row.ProductCode, row.Color, row.Size),
            ProjectCode: toStringOrEmpty(row.ProjectCode),
            OrderCode: toStringOrEmpty(row.OrderCode),
            ProductCode: toStringOrEmpty(row.ProductCode),
            ProductName: toStringOrEmpty(row.ProductName),
            OrderDate: toStringOrEmpty(row.OrderDate),
            DeliveryDate: toStringOrEmpty(row.DeliveryDate),
            StartDate: toStringOrEmpty(row.StartDate),
            EndDate: toStringOrEmpty(row.EndDate),
            Color: toStringOrEmpty(row.Color),
            Size: toStringOrEmpty(row.Size),
            Qty: qty,
            ProjectType: projectType,
            ProjectTypeName: projectTypeName(projectType, true),
            Gs: gs,
            WorkHour: (qty * gs) / WORK_SECONDS_PER_HOUR,
            PlanGroup: toStringOrEmpty(row.PlanGroup),
            SrcPlanGroup: toStringOrEmpty(row.SrcPlanGroup),
            IsOut: isOut,
            OutTag: isOut === 1,
            WorkPlace: toStringOrEmpty(row.WorkPlace),
            OrgID: toStringOrEmpty(row.OrgID),
            OrgName: planLoadOrgName(row.OrgID),
        };
    });
}

/** 主表双击 Y/Z/A 单元格打开的周明细（旧客户端 `PlanLoadDetailForm.LoadData()`） */
export type PlanLoadWeekDetailParams = {
    planOrgId: string;
    projectCode: string;
    fieldName: string;
    machineType?: string;
    onlyOut?: boolean;
    year: number;
    weekNum: number;
};

export async function loadPlanLoadWeekDetailRows(
    params: PlanLoadWeekDetailParams,
): Promise<PlanLoadWeekDetailRow[]> {
    let projectType = -1;
    let machineType = '';
    if (params.fieldName.endsWith('Y')) {
        projectType = 2;
        machineType = params.fieldName.slice(0, -1);
    } else if (params.fieldName.endsWith('Z')) {
        projectType = 1;
        machineType = params.fieldName.slice(0, -1);
    } else if (params.fieldName.endsWith('A')) {
        machineType = params.fieldName.slice(0, -1);
    }

    let sql = `
SELECT a.ProjectCode,a.OrderCode,a.ProductCode,a.ProductName,a.OrderDate,a.DeliveryDate,a.StartDate,a.EndDate,a.Color,a.Size,a.Year,a.WeekNum,a.WorkDate,a.Qty,a.ProjectType,ISNULL(a.Gs,0) as Gs,a.PlanGroup,a.SrcPlanGroup,ISNULL(b.IsOut,0) as IsOut,b.WorkPlace,a.OrgID
FROM [transitDB].dbo.PlanLoadState a
LEFT JOIN [transitDB].dbo.PlanOrderState b ON b.PlanType = a.PlanType AND b.ProjectCode = a.ProjectCode AND b.ProductCode = a.ProductCode AND a.OrgID = b.OrgID AND (b.Size = a.PlanGroup OR b.Size = a.Size) AND b.IsOut IS NOT NULL
WHERE a.PlanType = 1 AND a.Year = ? AND a.WeekNum = ?
`;
    const args: string[] = [String(params.year), String(params.weekNum)];
    if (!isBlank(params.planOrgId)) {
        sql += ' AND a.OrgID = ? ';
        args.push(params.planOrgId);
    }

    if (params.fieldName.startsWith('Err')) {
        if (isBlank(params.planOrgId)) {
            sql += " AND (ISNULL(a.PlanGroup,'') = '' OR a.PlanGroup NOT IN (SELECT ParentGroup FROM [transitDB].dbo.PlanLoadGroup WHERE ItemCount > 0 GROUP BY ParentGroup) OR ISNULL(a.Gs,0) = 0) ";
        } else {
            sql += " AND (ISNULL(a.PlanGroup,'') = '' OR a.PlanGroup NOT IN (SELECT ParentGroup FROM [transitDB].dbo.PlanLoadGroup WHERE OrgID = ? AND ItemCount > 0 GROUP BY ParentGroup) OR ISNULL(a.Gs,0) = 0) ";
            args.push(params.planOrgId);
        }
    } else {
        sql += " AND a.PlanGroup = ? AND ISNULL(a.PlanGroup,'') != '' AND ISNULL(a.Gs,0) != 0 ";
        args.push(params.machineType || machineType);
    }
    if (params.onlyOut) {
        sql += ' AND ISNULL(b.IsOut,0) = 1 ';
    }

    if (projectType === 1) {
        sql += ' AND a.ProjectType = 1 ';
    } else if (projectType === 2) {
        sql += ' AND a.ProjectType IN (2,3) ';
    }
    if (!isBlank(params.projectCode)) {
        sql += ' AND a.ProjectCode = ? ';
        args.push(params.projectCode);
    }
    sql += ' ORDER BY a.ProjectType,a.ProjectCode,a.OrderCode,a.ProductCode,a.ProductName ';

    const result = await sqlApi.query({SQL: sql, Args: args});
    return (result.data?.DataVals ?? []).map((row) => {
        const qty = toNumberOrZero(row.Qty);
        const gs = toNumberOrZero(row.Gs);
        const rowProjectType = toNumberOrZero(row.ProjectType);
        const isOut = toNumberOrZero(row.IsOut);
        return {
            _rowKey: rowKeyOf(row.ProjectCode, row.OrderCode, row.ProductCode, row.Color, row.Size, row.WorkDate, row.PlanGroup),
            ProjectCode: toStringOrEmpty(row.ProjectCode),
            OrderCode: toStringOrEmpty(row.OrderCode),
            ProductCode: toStringOrEmpty(row.ProductCode),
            ProductName: toStringOrEmpty(row.ProductName),
            OrderDate: toStringOrEmpty(row.OrderDate),
            DeliveryDate: toStringOrEmpty(row.DeliveryDate),
            StartDate: toStringOrEmpty(row.StartDate),
            EndDate: toStringOrEmpty(row.EndDate),
            Color: toStringOrEmpty(row.Color),
            Size: toStringOrEmpty(row.Size),
            ProjectType: rowProjectType,
            ProjectTypeName: projectTypeName(rowProjectType),
            Year: toNumberOrZero(row.Year),
            WeekNum: toNumberOrZero(row.WeekNum),
            WorkDate: toStringOrEmpty(row.WorkDate),
            Qty: qty,
            Gs: gs,
            WorkHour: (qty * gs) / WORK_SECONDS_PER_HOUR,
            PlanGroup: toStringOrEmpty(row.PlanGroup),
            SrcPlanGroup: toStringOrEmpty(row.SrcPlanGroup),
            IsOut: isOut,
            OutTag: isOut === 1,
            WorkPlace: toStringOrEmpty(row.WorkPlace),
            OrgID: toStringOrEmpty(row.OrgID),
            OrgName: planLoadOrgName(row.OrgID),
        };
    });
}

/** 订单详情（旧客户端 `PlanLoadOrderDetailForm.LoadData()`） */
export async function loadPlanLoadOrderDetailRows(
    projectCode: string,
    orgId: string,
): Promise<PlanLoadOrderDetailRow[]> {
    const sql = `
SELECT TOP (100) PERCENT A.PlanOrderLoadID,A.OrderCode, A.ProductCode, A.ProductName, A.StyleCode, A.StartDate, A.EndDate, A.OrderDate,
                A.Color, A.Size, A.DeliveryDate, SUM(B.Qty) as Qty, B.Year, B.WeekNum, MAX(WorkDate) as WorkDate,
                A.ProjectType, A.OrgID, ISNULL(A.Gs,0) as Gs, A.Weight, A.PlanGroup
FROM [transitDB].dbo.PlanOrderLoad AS A INNER JOIN
     [transitDB].dbo.PlanDateLoad AS B ON A.PlanOrderLoadID = B.PlanOrderLoadID
WHERE A.PlanType = 1 AND A.ProjectCode = ? AND OrgID = ?
GROUP BY A.PlanOrderLoadID,A.OrderCode, A.ProductCode, A.ProductName, A.StyleCode, A.StartDate, A.EndDate, A.OrderDate,
         A.Color, A.Size, A.DeliveryDate,A.ProjectType,A.OrgID, ISNULL(A.Gs,0),B.Year, B.WeekNum, A.Weight, A.PlanGroup
ORDER BY OrderCode,ProductCode,ProductName
`;
    const result = await sqlApi.query({SQL: sql, Args: [projectCode, orgId]});
    return (result.data?.DataVals ?? []).map((row) => {
        const qty = toNumberOrZero(row.Qty);
        const gs = toNumberOrZero(row.Gs);
        const year = toNumberOrZero(row.Year);
        const weekNum = toNumberOrZero(row.WeekNum);
        const rowProjectType = toNumberOrZero(row.ProjectType);
        return {
            _rowKey: rowKeyOf(row.OrderCode, row.ProductCode, row.Color, row.Size, row.WeekNum, row.PlanGroup),
            OrderCode: toStringOrEmpty(row.OrderCode),
            ProductCode: toStringOrEmpty(row.ProductCode),
            ProductName: toStringOrEmpty(row.ProductName),
            OrderDate: toStringOrEmpty(row.OrderDate),
            DeliveryDate: toStringOrEmpty(row.DeliveryDate),
            StartDate: toStringOrEmpty(row.StartDate),
            EndDate: toStringOrEmpty(row.EndDate),
            Color: toStringOrEmpty(row.Color),
            Size: toStringOrEmpty(row.Size),
            ProjectType: rowProjectType,
            ProjectTypeName: projectTypeName(rowProjectType),
            Year: year,
            WeekNum: weekNum,
            WeekName: weekNameOf(year, weekNum),
            WorkDate: toStringOrEmpty(row.WorkDate),
            Qty: qty,
            Gs: gs,
            WorkHour: (qty * gs) / WORK_SECONDS_PER_HOUR,
            PlanGroup: toStringOrEmpty(row.PlanGroup),
        };
    });
}

export type PlanLoadExtraCompleteRow = Record<string, unknown> & {
    PlanLoadExtraCompleteID?: string;
    ProjectCode: string;
    ProductCode: string;
    ProductName: string;
    Color: string;
    Size: string;
    PlanType: number;
    OrgID: string;
    PlanQty: number;
    Qty: number;
    WaitPlanQty: number;
    _rowKey: string;
};

/** 产量抵扣（旧客户端 `PlanLoadAPI.planLoadExtraCompleteGet`） */
export async function loadPlanLoadExtraCompleteRows(
    projectCode: string,
    planType: number,
    orgId: string,
): Promise<PlanLoadExtraCompleteRow[]> {
    const result = await http.getSchema(
        '/plan/planLoad/extraComplete/info',
        PlanLoadExtraCompleteSchema.array(),
        {
            projectCode,
            planType,
            orgID: orgId,
        },
    );
    return (result.data ?? []).map((row, index) => {
        const planQty = toNumberOrZero(row.PlanQty);
        const qty = toNumberOrZero(row.Qty);
        return {
            ...row,
            PlanLoadExtraCompleteID: toStringOrEmpty(row.PlanLoadExtraCompleteID),
            ProjectCode: toStringOrEmpty(row.ProjectCode),
            ProductCode: toStringOrEmpty(row.ProductCode),
            ProductName: toStringOrEmpty(row.ProductName),
            Color: toStringOrEmpty(row.Color),
            Size: toStringOrEmpty(row.Size),
            PlanType: toNumberOrZero(row.PlanType),
            OrgID: toStringOrEmpty(row.OrgID),
            PlanQty: planQty,
            Qty: qty,
            WaitPlanQty: planQty - qty,
            _rowKey: toStringOrEmpty(row.PlanLoadExtraCompleteID) || rowKeyOf(projectCode, row.ProductCode, row.Size, index),
        };
    });
}

export type KnitCompleteQtyRow = Record<string, unknown> & {
    _rowKey: string;
    ProjectCode: string;
    ProductCode: string;
    ProductName: string;
    StyleCode: string;
    Color: string;
    Size: string;
    MachCode: string;
    WorkDate: string;
    Qty: number;
};

/** 织造生产进度报表（存储过程 + 产量抵扣追加行） */
export async function loadKnitCompleteQtyRows(
    projectCode: string,
    orgId: string,
): Promise<KnitCompleteQtyRow[]> {
    const [procedureResult, extraRows] = await Promise.all([
        sqlApi.procedure({
            ProcedureName: '[transitDB].dbo.PLAN_ORDERS_COMPLETENUM',
            Args: {projectCode, orgID: orgId},
        }),
        loadPlanLoadExtraCompleteRows(projectCode, PLAN_TYPE, orgId).catch(() => []),
    ]);

    const rows: KnitCompleteQtyRow[] = (procedureResult.data?.DataVals ?? []).map((row, index) => ({
        _rowKey: rowKeyOf(projectCode, row.ProductCode, row.Color, row.Size, row.MachCode, index),
        ProjectCode: projectCode,
        ProductCode: toStringOrEmpty(row.ProductCode),
        ProductName: toStringOrEmpty(row.ProductName),
        StyleCode: toStringOrEmpty(row.StyleCode),
        Color: toStringOrEmpty(row.Color),
        Size: toStringOrEmpty(row.Size),
        MachCode: toStringOrEmpty(row.MachCode),
        WorkDate: toStringOrEmpty(row.WorkDate),
        Qty: toNumberOrZero(row.Qty),
    }));

    extraRows.forEach((row, index) => {
        rows.push({
            _rowKey: rowKeyOf('extra', row._rowKey, index),
            ProjectCode: row.ProjectCode,
            ProductCode: row.ProductCode,
            ProductName: row.ProductName,
            StyleCode: '',
            Color: row.Color,
            Size: row.Size,
            MachCode: '0',
            WorkDate: '',
            Qty: row.Qty,
        });
    });
    return rows;
}

export type PlanLoadListRow = Record<string, unknown> & {
    _rowKey: string;
    BillCode: string;
    OrderCode: string;
    ProductCode: string;
    ProductName: string;
    OrderDate: string;
    DeliveryDate: string;
    StartDate: string;
    EndDate: string;
    Color: string;
    Size: string;
    Qty: number;
    OutQty: number;
    CompleteQty: number;
    PlanQty: number;
    WorkQty: number;
    WaitQty: number;
    Gs: number;
    WaitWorkHour: number;
    PlanGroup: string;
    OrgID: string;
    OrgName: string;
};

/** NC 计划单详情（旧客户端 `PlanLoadListForm.LoadData()`） */
export async function loadPlanLoadListRows(
    projectCode: string,
    orgId: string,
): Promise<PlanLoadListRow[]> {
    const sql = `
SELECT *
FROM [transitDB].dbo.PlanLoad
WHERE PlanType = 1 AND ProjectCode = ? AND IsDel = 0 AND OrgID = ?
ORDER BY DeliveryDate,OrderCode,ProductCode,ProductName,Color,Size
`;
    const result = await sqlApi.query({SQL: sql, Args: [projectCode, orgId]});
    return (result.data?.DataVals ?? []).map((row) => {
        const qty = toNumberOrZero(row.Qty);
        const outQty = toNumberOrZero(row.OutQty);
        const completeQty = toNumberOrZero(row.CompleteQty);
        const planQty = qty + outQty;
        const waitQty = planQty - outQty - completeQty;
        const gs = toNumberOrZero(row.Gs);
        return {
            _rowKey: rowKeyOf(row.BillCode, row.OrderCode, row.ProductCode, row.Color, row.Size),
            BillCode: toStringOrEmpty(row.BillCode),
            OrderCode: toStringOrEmpty(row.OrderCode),
            ProductCode: toStringOrEmpty(row.ProductCode),
            ProductName: toStringOrEmpty(row.ProductName),
            OrderDate: toStringOrEmpty(row.OrderDate),
            DeliveryDate: toStringOrEmpty(row.DeliveryDate),
            StartDate: toStringOrEmpty(row.StartDate),
            EndDate: toStringOrEmpty(row.EndDate),
            Color: toStringOrEmpty(row.Color),
            Size: toStringOrEmpty(row.Size),
            Qty: qty,
            OutQty: outQty,
            CompleteQty: completeQty,
            PlanQty: planQty,
            WorkQty: planQty - outQty,
            WaitQty: waitQty,
            Gs: gs,
            WaitWorkHour: (gs * waitQty) / WORK_SECONDS_PER_HOUR,
            PlanGroup: toStringOrEmpty(row.PlanGroup),
            OrgID: toStringOrEmpty(row.OrgID),
            OrgName: planLoadOrgName(row.OrgID),
        };
    });
}

export type KnitDeliveryRow = Record<string, unknown> & {
    _rowKey: string;
    ProjectCode: string;
    ZZStyleNo: string;
    ZZProductName: string;
    ZZColor: string;
    ZZSize: string;
    Qty: number;
    Dsenddate: string;
    zzdishu: number;
    KnitQty: number;
};

/** 订单分批数据（旧客户端 `PlanLoadKnitDeliveryForm.loadData()`） */
export async function loadKnitDeliveryRows(
    projectCode: string,
    orgId: string,
): Promise<KnitDeliveryRow[]> {
    const sql = `
SELECT * FROM [transitDB].dbo.PlanLoadKnitDelivery WHERE ProjectCode = ? AND OrgID = ?
ORDER BY Dsenddate,ProjectCode,ZZProductName,ZZColor,ZZSize
`;
    const result = await sqlApi.query({SQL: sql, Args: [projectCode, orgId]});
    return (result.data?.DataVals ?? []).map((row, index) => ({
        _rowKey: rowKeyOf('delivery', row.ZZStyleNo, row.ZZColor, row.ZZSize, index),
        ProjectCode: toStringOrEmpty(row.ProjectCode),
        ZZStyleNo: toStringOrEmpty(row.ZZStyleNo),
        ZZProductName: toStringOrEmpty(row.ZZProductName),
        ZZColor: toStringOrEmpty(row.ZZColor),
        ZZSize: toStringOrEmpty(row.ZZSize),
        Qty: toNumberOrZero(row.Qty),
        Dsenddate: toStringOrEmpty(row.Dsenddate),
        zzdishu: toNumberOrZero(row.zzdishu),
        KnitQty: toNumberOrZero(row.KnitQty),
    }));
}

export type KnitOrderDeliveryRow = Record<string, unknown> & {
    _rowKey: string;
    ProjectCode: string;
    OrderCode: string;
    StyleCode: string;
    ProductCode: string;
    ProductName: string;
    Color: string;
    Size: string;
    Qty: number;
    CompleteQty: number;
    OrderDate: string;
    DeliveryDate: string;
    StartDate: string;
    EndDate: string;
    Gs: number;
    Weight: number;
    PlanGroup: string;
};

/** 订单分批拆解（旧客户端 `PlanLoadKnitOrderDeliveryForm.loadData()`） */
export async function loadKnitOrderDeliveryRows(
    projectCode: string,
): Promise<KnitOrderDeliveryRow[]> {
    const result = await http.getSchema(
        '/plan/planLoad/orderDelivery/list',
        PlanLoadKnitOrderDeliverySchema.array(),
        {projectCode},
    );
    return (result.data ?? []).map((row) => ({
        ...row,
        _rowKey: rowKeyOf(row.ProjectCode, row.OrderCode, row.ProductCode, row.Color, row.Size),
        ProjectCode: toStringOrEmpty(row.ProjectCode),
        OrderCode: toStringOrEmpty(row.OrderCode),
        StyleCode: toStringOrEmpty(row.StyleCode),
        ProductCode: toStringOrEmpty(row.ProductCode),
        ProductName: toStringOrEmpty(row.ProductName),
        Color: toStringOrEmpty(row.Color),
        Size: toStringOrEmpty(row.Size),
        Qty: toNumberOrZero(row.Qty),
        CompleteQty: toNumberOrZero(row.CompleteQty),
        OrderDate: toStringOrEmpty(row.OrderDate),
        DeliveryDate: toStringOrEmpty(row.DeliveryDate),
        StartDate: toStringOrEmpty(row.StartDate),
        EndDate: toStringOrEmpty(row.EndDate),
        Gs: toNumberOrZero(row.Gs),
        Weight: toNumberOrZero(row.Weight),
        PlanGroup: toStringOrEmpty(row.PlanGroup),
    }));
}

// ============================================================
// 写操作
// ============================================================

/** 完成选中的订单款式 */
export function batchEndPlanLoad(rows: Array<Record<string, unknown>>): Promise<unknown> {
    return http.postSchema('/plan/planLoad/orderState/batchEnd', PlanLoadActionResultSchema, rows);
}

/** 删除项目号错误的数据 */
export function deletePlanLoadProject(projectCode: string): Promise<unknown> {
    return http.postSchema('/plan/planLoad/errProjectCode', PlanLoadActionResultSchema, null, {
        params: {projectCode},
    });
}

/** 整单委外 */
export async function setPlanLoadProjectWW(projectCode: string, employeeNo: string): Promise<string> {
    const result = await sqlApi.procedure({
        ProcedureName: '[transitDB].dbo.PlanLoadProjectWW',
        Args: {projectCode, employeeNo},
    });
    return result.data?.DataVals?.[0]?.Result ?? '';
}

/** 产量抵扣保存 */
export function savePlanLoadExtraComplete(
    rows: Array<Record<string, unknown>>,
): Promise<unknown> {
    return http.postSchema('/plan/planLoad/extraComplete/save', PlanLoadActionResultSchema, rows);
}

/** 缝制订单设置列表（旧 PlanLoadOrderSewSetting.LoadData） */
export async function loadPlanLoadSewOrderSettingRows(
    orgId: string,
): Promise<PlanLoadOrderSettingRow[]> {
    let sql = `
SELECT a.PlanOrderLoadID
      ,a.ProjectCode
      ,a.OrderCode
      ,a.ProductCode
      ,a.ProductName
      ,a.OrderDate
      ,a.DeliveryDate
      ,a.StartDate
      ,a.EndDate
      ,a.Color
      ,a.Size
      ,a.Qty
      ,a.ProjectType
      ,ISNULL(a.Gs,0) as Gs
      ,a.PlanGroup as SrcPlanGroup
      ,a.PlanGroup as PlanGroup
      ,ISNULL(b.IsOut,0) as IsOut
      ,b.WorkPlace
      ,a.OrgID
  FROM [transitDB].dbo.PlanOrderLoad a
  LEFT JOIN [transitDB].dbo.PlanOrderState b
    ON b.PlanType = a.PlanType
   AND b.OrderCode = a.OrderCode
   AND b.ProductCode = a.ProductCode
   AND a.OrgID = b.OrgID
   AND a.Color = b.Color
   AND b.Size = a.Size
   AND b.IsOut IS NOT NULL
 WHERE a.PlanType = 3
   AND NOT EXISTS (
       SELECT 1
         FROM [transitDB].dbo.PlanOrderState s
        WHERE s.PlanType = a.PlanType
          AND s.IsEnd = 1
          AND s.OrderCode = a.OrderCode
          AND s.ProductCode = a.ProductCode
          AND s.Color = a.Color
          AND s.Size = a.Size
   )
`;
    const args: string[] = [];
    if (!isBlank(orgId)) {
        sql += ' AND a.OrgID = ? ';
        args.push(orgId);
        if (orgId === '0001E610000000KO20VW') {
            sql += " AND a.OrderCode NOT LIKE '%越南%' ";
        }
    }
    sql += ' ORDER BY a.ProjectType,a.ProjectCode,a.OrderCode,a.ProductCode,a.ProductName ';
    const result = await sqlApi.query({SQL: sql, Args: args});
    return (result.data?.DataVals ?? []).map((row) => ({
        ...row,
        _rowKey: rowKeyOf(
            row.PlanOrderLoadID,
            row.ProjectCode,
            row.OrderCode,
            row.ProductCode,
            row.Color,
            row.Size,
        ),
        PlanOrderLoadID: toStringOrEmpty(row.PlanOrderLoadID),
        ProjectCode: toStringOrEmpty(row.ProjectCode),
        OrderCode: toStringOrEmpty(row.OrderCode),
        ProductCode: toStringOrEmpty(row.ProductCode),
        ProductName: toStringOrEmpty(row.ProductName),
        OrderDate: toStringOrEmpty(row.OrderDate),
        DeliveryDate: toStringOrEmpty(row.DeliveryDate),
        StartDate: toStringOrEmpty(row.StartDate),
        EndDate: toStringOrEmpty(row.EndDate),
        Color: toStringOrEmpty(row.Color),
        Size: toStringOrEmpty(row.Size),
        Qty: toNumberOrZero(row.Qty),
        PlanType: 3,
        ProjectType: toNumberOrZero(row.ProjectType),
        ProjectTypeName: projectTypeName(toNumberOrZero(row.ProjectType)),
        Gs: toNumberOrZero(row.Gs),
        PlanGroup: toStringOrEmpty(row.PlanGroup),
        SrcPlanGroup: toStringOrEmpty(row.SrcPlanGroup),
        IsOut: toNumberOrZero(row.IsOut),
        OutTag: toNumberOrZero(row.IsOut) === 1,
        WorkPlace: toStringOrEmpty(row.WorkPlace),
        OrgID: toStringOrEmpty(row.OrgID),
        OrgName: planLoadOrgName(row.OrgID),
        WorkHour: toNumberOrZero(row.Qty) * toNumberOrZero(row.Gs) / 3600,
    }));
}

/** 缝制周明细（旧 PlanLoadSewDetailForm.LoadData） */
export type PlanLoadSewWeekDetailParams = {
    orgId: string;
    workPlace: string;
    projectCode: string;
    fieldName: string;
    machineType?: string;
    year: number;
    weekNum: number;
};

export type PlanLoadSewWeekDetailRow = Record<string, unknown> & {
    _rowKey: string;
    ProjectCode: string;
    OrderCode: string;
    ProductCode: string;
    ProductName: string;
    Color: string;
    Size: string;
    WorkDate: string;
    Qty: number;
    Gs: number;
    SewRate: number;
    SewWt: number;
    PlanGroup: string;
    SrcPlanGroup: string;
};

export async function loadPlanLoadSewWeekDetailRows(
    params: PlanLoadSewWeekDetailParams,
): Promise<PlanLoadSewWeekDetailRow[]> {
    let projectType = -1;
    let machineType = '';
    if (params.fieldName.endsWith('Y')) {
        projectType = 2;
        machineType = params.fieldName.slice(0, -1);
    } else if (params.fieldName.endsWith('Z')) {
        projectType = 1;
        machineType = params.fieldName.slice(0, -1);
    } else if (params.fieldName.endsWith('A')) {
        machineType = params.fieldName.slice(0, -1);
    }

    let sql = `
SELECT A.ProjectCode,A.OrderCode,A.ProductCode,A.ProductName,A.OrderDate,A.DeliveryDate,
       A.StartDate,A.EndDate,A.Color,A.Size,A.Year,A.WeekNum,A.WorkDate,A.Qty,A.ProjectType,
       ISNULL(A.Gs,0) as Gs,A.PlanGroup,A.SrcPlanGroup,
       ISNULL(B.SewRate,0) as SewRate,ISNULL(B.SewWt,0) as SewWt
  FROM [transitDB].dbo.PlanLoadStateSew A
  LEFT JOIN [transitDB].dbo.PlanOrderNode B
    ON B.IsDel = 0 AND B.Env = 'PRO' AND B.StyleCode = A.StyleCode AND B.OrderCode = A.ProjectCode
  LEFT JOIN [transitDB].dbo.PlanOrderState C
    ON C.PlanType = A.PlanType AND C.OrgID = A.OrgID AND C.ProjectCode = A.ProjectCode
   AND C.ProductCode = A.ProductCode AND C.OrderCode = A.OrderCode
   AND C.Color = A.Color AND C.Size = A.Size AND C.IsOut IS NOT NULL
 WHERE A.PlanType = 3 AND A.OrgID = ? AND A.Year = ? AND A.WeekNum = ?
`;
    const args: string[] = [params.orgId, String(params.year), String(params.weekNum)];
    if (params.workPlace === '棒杰' || params.workPlace === '姗娥') {
        sql += ' AND C.WorkPlace = ? ';
        args.push(params.workPlace);
    } else if (params.workPlace === '预生产') {
        sql += ' AND C.IsOut = 1 ';
    }
    if (params.fieldName.startsWith('Err')) {
        sql += " AND (ISNULL(A.PlanGroup,'') = '' OR A.PlanGroup NOT IN (SELECT ParentGroup FROM [transitDB].dbo.PlanLoadGroup WHERE OrgID = ? AND ItemCount > 0 GROUP BY ParentGroup) OR ISNULL(A.Gs,0) = 0) ";
        args.push(params.orgId);
    } else {
        sql += " AND A.PlanGroup = ? AND ISNULL(A.PlanGroup,'') != '' AND ISNULL(A.Gs,0) != 0 ";
        args.push(params.machineType || machineType);
    }
    if (projectType === 2) {
        sql += ' AND A.ProjectType IN (2,3) ';
    } else if (projectType === 1) {
        sql += ' AND A.ProjectType = 1 ';
    }
    if (!isBlank(params.projectCode)) {
        sql += ' AND A.ProjectCode = ? ';
        args.push(params.projectCode);
    }
    sql += ' ORDER BY A.ProjectType,A.ProjectCode,A.OrderCode,A.ProductCode,A.ProductName ';
    const result = await sqlApi.query({SQL: sql, Args: args});
    return (result.data?.DataVals ?? []).map((row) => ({
        ...row,
        _rowKey: rowKeyOf(row.OrderCode, row.ProductCode, row.Color, row.Size, row.WorkDate, row.PlanGroup),
        ProjectCode: toStringOrEmpty(row.ProjectCode),
        OrderCode: toStringOrEmpty(row.OrderCode),
        ProductCode: toStringOrEmpty(row.ProductCode),
        ProductName: toStringOrEmpty(row.ProductName),
        Color: toStringOrEmpty(row.Color),
        Size: toStringOrEmpty(row.Size),
        WorkDate: toStringOrEmpty(row.WorkDate),
        Qty: toNumberOrZero(row.Qty),
        Gs: toNumberOrZero(row.Gs),
        SewRate: toNumberOrZero(row.SewRate),
        SewWt: toNumberOrZero(row.SewWt),
        PlanGroup: toStringOrEmpty(row.PlanGroup),
        SrcPlanGroup: toStringOrEmpty(row.SrcPlanGroup),
    }));
}

/** 缝制订单详情（旧 PlanLoadSewOrderDetailForm.LoadData） */
export async function loadPlanLoadSewOrderDetailRows(
    projectCode: string,
    orgId: string,
): Promise<PlanLoadOrderDetailRow[]> {
    const sql = `
SELECT TOP (100) PERCENT A.PlanOrderLoadID,A.OrderCode, A.ProductCode, A.ProductName, A.StyleCode,
       A.StartDate, A.EndDate, A.OrderDate, A.Color, A.Size, A.DeliveryDate, SUM(B.Qty) as Qty,
       B.Year, B.WeekNum, MAX(WorkDate) as WorkDate, A.ProjectType, A.OrgID,
       ISNULL(A.Gs,0) as Gs, A.Weight, A.PlanGroup
  FROM [transitDB].dbo.PlanOrderLoad AS A
 INNER JOIN [transitDB].dbo.PlanDateLoad AS B ON A.PlanOrderLoadID = B.PlanOrderLoadID
 WHERE A.PlanType = 3 AND A.ProjectCode = ? AND A.OrgID = ?
 GROUP BY A.PlanOrderLoadID,A.OrderCode, A.ProductCode, A.ProductName, A.StyleCode,
          A.StartDate, A.EndDate, A.OrderDate, A.Color, A.Size, A.DeliveryDate,
          A.ProjectType,A.OrgID, ISNULL(A.Gs,0),B.Year, B.WeekNum, A.Weight, A.PlanGroup
 ORDER BY OrderCode,ProductCode,ProductName
`;
    const result = await sqlApi.query({SQL: sql, Args: [projectCode, orgId]});
    return (result.data?.DataVals ?? []).map((row) => ({
        ...row,
        _rowKey: rowKeyOf(row.OrderCode, row.ProductCode, row.Color, row.Size, row.WeekNum, row.PlanGroup),
        OrderCode: toStringOrEmpty(row.OrderCode),
        ProductCode: toStringOrEmpty(row.ProductCode),
        ProductName: toStringOrEmpty(row.ProductName),
        StyleCode: toStringOrEmpty(row.StyleCode),
        OrderDate: toStringOrEmpty(row.OrderDate),
        DeliveryDate: toStringOrEmpty(row.DeliveryDate),
        StartDate: toStringOrEmpty(row.StartDate),
        EndDate: toStringOrEmpty(row.EndDate),
        Color: toStringOrEmpty(row.Color),
        Size: toStringOrEmpty(row.Size),
        Year: toNumberOrZero(row.Year),
        WeekName: weekNameOf(toNumberOrZero(row.Year), toNumberOrZero(row.WeekNum)),
        WeekNum: toNumberOrZero(row.WeekNum),
        WorkDate: toStringOrEmpty(row.WorkDate),
        Qty: toNumberOrZero(row.Qty),
        ProjectType: toNumberOrZero(row.ProjectType),
        ProjectTypeName: projectTypeName(toNumberOrZero(row.ProjectType)),
        Gs: toNumberOrZero(row.Gs),
        WorkHour: toNumberOrZero(row.Qty) * toNumberOrZero(row.Gs) / 3600,
        PlanGroup: toStringOrEmpty(row.PlanGroup),
        OrgName: planLoadOrgName(row.OrgID),
    }));
}

/** 缝制 NC 计划单 */
export async function loadPlanLoadSewListRows(
    projectCode: string,
    orgId: string,
): Promise<PlanLoadListRow[]> {
    const sql = `
SELECT *
  FROM [transitDB].dbo.PlanLoad
 WHERE PlanType = 3 AND ProjectCode = ? AND IsDel = 0 AND OrgID = ?
 ORDER BY DeliveryDate,OrderCode,ProductCode,ProductName,Color,Size
`;
    const result = await sqlApi.query({SQL: sql, Args: [projectCode, orgId]});
    return (result.data?.DataVals ?? []).map((row) => {
        const planQty = toNumberOrZero(row.Qty) + toNumberOrZero(row.OutQty);
        return {
            ...row,
            _rowKey: rowKeyOf(row.BillCode, row.OrderCode, row.ProductCode, row.Color, row.Size),
            BillCode: toStringOrEmpty(row.BillCode),
            OrderCode: toStringOrEmpty(row.OrderCode),
            ProductCode: toStringOrEmpty(row.ProductCode),
            ProductName: toStringOrEmpty(row.ProductName),
            Color: toStringOrEmpty(row.Color),
            Size: toStringOrEmpty(row.Size),
            OrderDate: toStringOrEmpty(row.OrderDate),
            DeliveryDate: toStringOrEmpty(row.DeliveryDate),
            StartDate: toStringOrEmpty(row.StartDate),
            EndDate: toStringOrEmpty(row.EndDate),
            Qty: toNumberOrZero(row.Qty),
            OutQty: toNumberOrZero(row.OutQty),
            CompleteQty: toNumberOrZero(row.CompleteQty),
            PlanQty: planQty,
            WorkQty: planQty - toNumberOrZero(row.OutQty),
            WaitQty: planQty - toNumberOrZero(row.OutQty) - toNumberOrZero(row.CompleteQty),
            Gs: toNumberOrZero(row.Gs),
            PlanGroup: toStringOrEmpty(row.PlanGroup),
            OrgID: toStringOrEmpty(row.OrgID),
            WaitWorkHour: (planQty - toNumberOrZero(row.OutQty) - toNumberOrZero(row.CompleteQty)) * toNumberOrZero(row.Gs) / 3600,
            OrgName: planLoadOrgName(row.OrgID),
        };
    });
}

/** 缝制生产进度（旧 PlanSewCompleteQtyForm） */
export async function loadSewCompleteQtyRows(
    orderCode: string,
    orgId: string,
): Promise<KnitCompleteQtyRow[]> {
    const sql = `
SELECT OrderNo,StyleNo,ProductName,Color,Size,SUM(Number) Number,Department,ScanDate
  FROM ProduceScanInfo A
 INNER JOIN DispatchMaster B ON A.DispatchMasterID = B.DispatchMasterID
 WHERE OrderNo = ? AND WorkName = '手工成品检验' AND Number > 0
 GROUP BY OrderNo,StyleNo,ProductName,Color,Size,Department,ScanDate
 ORDER BY ScanDate
`;
    const result = await sqlApi.query({SQL: sql, Args: [orderCode]});
    const rows: KnitCompleteQtyRow[] = (result.data?.DataVals ?? []).map((row, index) => ({
        _rowKey: rowKeyOf(row.OrderNo, row.StyleNo, row.Color, row.Size, row.Department, row.ScanDate, index),
        ProjectCode: toStringOrEmpty(row.OrderNo),
        ProductCode: toStringOrEmpty(row.StyleNo),
        ProductName: toStringOrEmpty(row.ProductName),
        StyleCode: toStringOrEmpty(row.StyleNo),
        Color: toStringOrEmpty(row.Color),
        Size: toStringOrEmpty(row.Size),
        MachCode: toStringOrEmpty(row.Department),
        WorkDate: toStringOrEmpty(row.ScanDate),
        Qty: toNumberOrZero(row.Number),
    }));
    const extraRows = await loadPlanLoadExtraCompleteRows(orderCode, 3, orgId);
    extraRows.forEach((row, index) => {
        if (row.Qty < 1) return;
        rows.push({
            ...row,
            StyleCode: '',
            MachCode: '产量抵扣',
            WorkDate: toStringOrEmpty(row.UpdateTime),
            _rowKey: rowKeyOf(row.ProjectCode, row.ProductCode, row.Color, row.Size, 'extra', index),
        });
    });
    return rows;
}

/** 订单分批（旧 POListForm） */
export type OrderPORow = {
    _rowKey: string;
    OrderCode: string;
    ProductCode: string;
    ProductName: string;
    Color: string;
    Size: string;
    Qty: number;
    DeliveryDate: string;
    PO: string;
    Country: string;
    CreateUser: string;
    CreateTime: string;
};

export async function loadOrderPORows(orderCode: string): Promise<OrderPORow[]> {
    const sql = `
SELECT * FROM ProduceOrderDeliverPlan (nolock) A
 WHERE OrderNo LIKE ?
 ORDER BY OrderNo,StyleNo,Color,Size,Dsenddate
`;
    const result = await sqlApi.query({SQL: sql, Args: [`%${orderCode}%`]});
    return (result.data?.DataVals ?? [])
        .map((row) => ({
            _rowKey: rowKeyOf(row.ProduceOrderDeliverPlanID, row.OrderNo, row.StyleNo, row.Color, row.Size, row.Dsenddate),
            OrderCode: toStringOrEmpty(row.OrderNo),
            ProductCode: toStringOrEmpty(row.StyleNo),
            ProductName: toStringOrEmpty(row.ProductName),
            Color: toStringOrEmpty(row.Color),
            Size: toStringOrEmpty(row.Size),
            Qty: toNumberOrZero(row.PlanOutNumber),
            DeliveryDate: toStringOrEmpty(row.Dsenddate),
            PO: toStringOrEmpty(row.PO),
            Country: toStringOrEmpty(row.Country),
            CreateUser: toStringOrEmpty(row.CreateUser),
            CreateTime: toStringOrEmpty(row.CreateTime),
        }))
        .filter((row) => row.OrderCode === orderCode && row.Qty >= 1);
}

/** 缝制订单批量设置子厂 */
export function setSewBatchOut(
    planOrderLoadIds: string[],
    workPlace: string,
): Promise<unknown> {
    return http.postSchema('/plan/planLoad/orderState/batchOut', PlanLoadActionResultSchema, {
        PlanOrderLoadID: planOrderLoadIds,
        WorkPlace: workPlace,
    });
}
