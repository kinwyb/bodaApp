import {http, sqlApi} from '@/api';
import {
    PlanLoadActionResultSchema,
    PlanLoadExtraCompleteSchema,
    PlanLoadGroupChangeSchema,
    PlanLoadKnitOrderDeliverySchema,
    PlanLoadStandardCapacitySchema,
} from '@/api/schemas/plan/planLoad';
import {ORG_NAME} from '@/store/orgs';
import {
    isBlank,
    now,
    toDayjs,
    toNumberOrZero,
    toStringOrEmpty,
} from '@/utils';
import type {Dayjs} from 'dayjs';

/**
 * 一级计划 · 织造产能（旧客户端 `Views/V0253/V0308/V0309.cs` 与
 * `Views/Dialog/V0309/*`）。
 *
 * 旧客户端在这组页面里直查 transitDB 的 PlanLoad/PlanLoadState/PlanLoadGroup 等表。
 * 这里把那些 SQL、存储过程和产能汇总规则集中到 service，页面和弹窗只拿业务行。
 */

const PLAN_TYPE = 1;
const WORK_SECONDS_PER_HOUR = 3600;

export type PlanLoadQuery = {
    orgId: string;
    workPlace: string;
    orderCode: string;
};

export type PlanLoadMachineRow = {
    PlanGroup: string;
    OrgID: string;
    Item: number;
    ItemCount: number;
    ParentGroup: string;
    Rate: number;
};

export type PlanLoadMachineGroup = {
    /** 动态列前缀，已把 ParentGroup 里的 `/` 换成 `_` */
    Group: string;
    /** 原始 ParentGroup（可能含 `/`），周明细回查 PlanLoadState.PlanGroup 时用 */
    RawGroup: string;
    Item: number;
    ItemCount: number;
    Rate: number;
    TotalHour: number;
};

export type PlanLoadGroupChange = {
    ParentGroup: string;
    RawParentGroup: string;
    Item: number;
    ItemCount: number;
    Rate: number;
    WeekYear: number;
    WeekNum: number;
};

/** `group -> "年_周" -> 标准产能（小时）`；key 里的 `/` 已换成 `_` */
export type PlanLoadStandardCapacity = Record<string, Record<string, number>>;

export type PlanLoadRaw = {
    Year: number;
    WeekNum: number;
    WorkDate: string;
    LoadSecond: number;
    PlanGroup: string;
    ProjectType: number;
    IsOut: number;
};

export type WeavingCapacityRow = Record<string, unknown> & {
    _rowKey: string;
    WeekName: string;
    WeekStartDate: string;
    WeekEndDate: string;
    Year: number;
    WeekNum: number;
};

export type WeavingCapacityResult = {
    rows: WeavingCapacityRow[];
    /** `${WeekName}_${ProjectType}_${group}`，用于单元格标黄 */
    outsourceKeys: Set<string>;
};

function normalizeGroup(value: unknown): string {
    return toStringOrEmpty(value).trim().replace(/\//g, '_');
}

function weekNameOf(year: number, weekNum: number): string {
    return `${year}第${String(weekNum).padStart(2, '0')}周`;
}

/** 旧客户端 `WeekStartTime`：周一为一周第一天，周日算上一周的最后一天 */
function weekRange(workDate: unknown): { start: Dayjs; end: Dayjs } | null {
    const date = toDayjs(workDate);
    if (!date) return null;
    const offset = (date.day() + 6) % 7;
    const start = date.subtract(offset, 'day').startOf('day');
    return {start, end: start.add(6, 'day')};
}

function daysFromToday(date: Dayjs): number {
    return date.startOf('day').diff(now().startOf('day'), 'day');
}

function parseMachineRows(rows: Record<string, string>[]): PlanLoadMachineRow[] {
    return rows.map((row) => ({
        PlanGroup: toStringOrEmpty(row.PlanGroup).trim(),
        OrgID: toStringOrEmpty(row.OrgID),
        Item: toNumberOrZero(row.Item),
        ItemCount: toNumberOrZero(row.ItemCount),
        ParentGroup: toStringOrEmpty(row.ParentGroup),
        Rate: isBlank(row.Rate) ? 1 : toNumberOrZero(row.Rate),
    }));
}

/** 机型分组：先按 PlanLoadGroup 汇总，再用产能变化接口覆盖同组的 Item/ItemCount/Rate */
export function buildMachineGroups(
    rows: PlanLoadMachineRow[],
    changes: PlanLoadGroupChange[] = [],
): PlanLoadMachineGroup[] {
    const groups = new Map<string, PlanLoadMachineGroup>();

    rows.forEach((row) => {
        if (isBlank(row.PlanGroup)) return;
        const rawGroup = toStringOrEmpty(row.ParentGroup).trim() || row.PlanGroup.split('/')[0];
        const group = normalizeGroup(rawGroup);
        if (!group) return;
        const existing = groups.get(group);
        if (existing) {
            existing.ItemCount += row.ItemCount;
            existing.TotalHour = existing.Item * existing.ItemCount * existing.Rate;
            if (!existing.RawGroup) existing.RawGroup = rawGroup;
            return;
        }
        groups.set(group, {
            Group: group,
            RawGroup: rawGroup,
            Item: row.Item,
            ItemCount: row.ItemCount,
            Rate: row.Rate,
            TotalHour: row.Item * row.ItemCount * row.Rate,
        });
    });

    changes.forEach((change) => {
        const group = normalizeGroup(change.ParentGroup);
        const existing = groups.get(group);
        if (!existing) return;
        const rawGroup = toStringOrEmpty(change.RawParentGroup).trim();
        if (rawGroup) existing.RawGroup = rawGroup;
        existing.Item = toNumberOrZero(change.Item);
        existing.ItemCount = toNumberOrZero(change.ItemCount);
        existing.Rate = toNumberOrZero(change.Rate);
        existing.TotalHour = existing.Item * existing.ItemCount * existing.Rate;
    });

    return [...groups.values()];
}

/**
 * 织造产能的机型分组来源。
 *
 * 对应旧客户端 `loadMachines()` 里的 SQL：
 * transitDB.dbo.PlanLoadGroup（PlanType=1、ItemCount>0、IsWW=0）。
 */
export async function loadPlanLoadMachines(
    orgId: string,
    workPlace: string,
): Promise<PlanLoadMachineRow[]> {
    let sql = `
SELECT [PlanGroup]
      ,[OrgID]
      ,[Item]
      ,[ItemCount]
      ,[ParentGroup]
      ,[Rate]
  FROM [transitDB].[dbo].[PlanLoadGroup]
 WHERE PlanType = 1 AND ItemCount > 0 AND IsWW = 0
`;
    const args: string[] = [];
    if (!isBlank(orgId)) {
        sql += ' AND OrgID = ? ';
        args.push(orgId);
    }
    if (!isBlank(workPlace)) {
        sql += ' AND Tag = ? ';
        args.push(workPlace);
    }
    sql += ' ORDER BY SortNo,PlanGroup ';

    const result = await sqlApi.query({SQL: sql, Args: args});
    return parseMachineRows(result.data?.DataVals ?? []);
}

/**
 * 产能变化明细（旧客户端 `plangGroupChange()`）。
 * 接口返回的 ParentGroup 可能带 `/`，比较前统一换成 `_`。
 */
export async function loadPlanLoadGroupChanges(
    orgId: string,
    workPlace: string,
): Promise<PlanLoadGroupChange[]> {
    const result = await http.getSchema(
        '/plan/planGroup/change/detail',
        PlanLoadGroupChangeSchema.array(),
        {
            planType: PLAN_TYPE,
            orgID: orgId,
            tag: workPlace,
        },
    );
    return (result.data ?? []).map((row) => ({
        ...row,
        ParentGroup: normalizeGroup(row.ParentGroup),
        RawParentGroup: toStringOrEmpty(row.ParentGroup),
        Item: toNumberOrZero(row.Item),
        ItemCount: toNumberOrZero(row.ItemCount),
        Rate: toNumberOrZero(row.Rate),
        WeekYear: toNumberOrZero(row.WeekYear),
        WeekNum: toNumberOrZero(row.WeekNum),
    }));
}

/**
 * 标准产能（旧客户端 `loadHasCN()`）。
 * 后端返回 `group -> "年_周" -> 小时`，这里把 group 的 `/` 换成 `_`。
 */
export async function loadPlanLoadStandardCapacity(
    orgId: string,
    workPlace: string,
): Promise<PlanLoadStandardCapacity> {
    const result = await http.postSchema(
        '/plan/planGroup/load',
        PlanLoadStandardCapacitySchema,
        {
            planType: PLAN_TYPE,
            isWW: 0,
            ...(isBlank(orgId) ? {} : {orgID: orgId}),
            ...(isBlank(workPlace) ? {} : {tag: workPlace}),
        },
        {contentType: 'form'},
    );

    const normalized: PlanLoadStandardCapacity = {};
    Object.entries(result.data ?? {}).forEach(([group, weeks]) => {
        normalized[normalizeGroup(group)] = Object.fromEntries(
            Object.entries(weeks ?? {}).map(([weekKey, value]) => [weekKey, toNumberOrZero(value)]),
        );
    });
    return normalized;
}

function parsePlanLoadRows(rows: Record<string, string>[]): PlanLoadRaw[] {
    return rows.map((row) => ({
        Year: toNumberOrZero(row.Year),
        WeekNum: toNumberOrZero(row.WeekNum),
        WorkDate: toStringOrEmpty(row.WorkDate),
        LoadSecond: toNumberOrZero(row.LoadSecond),
        PlanGroup: toStringOrEmpty(row.PlanGroup),
        ProjectType: toNumberOrZero(row.ProjectType),
        IsOut: toNumberOrZero(row.IsOut),
    }));
}

/**
 * 织造负荷（旧客户端 `loadData()` 里的两条 SQL）。
 *
 * 两条查询参数彼此独立；旧代码复用同一个 args 列表，在同时带产地和订单号时会把参数
 * 错配到第二条 SQL，这里按查询各自构造参数。
 */
export async function loadPlanLoadRows(
    orgId: string,
    workPlace: string,
    orderCode: string,
): Promise<PlanLoadRaw[]> {
    let loadSql = `
SELECT Year,WeekNum,MAX(WorkDate) as WorkDate,SUM(Qty*ISNULL(GS,0)) LoadSecond,PlanGroup,ProjectType,ISNULL(b.IsOut,0) as IsOut
FROM [transitDB].dbo.PlanLoadState a
LEFT JOIN [transitDB].dbo.PlanOrderState b ON b.ProjectCode = a.ProjectCode AND b.ProductCode = a.ProductCode AND b.PlanType = a.PlanType AND (b.Size = a.PlanGroup OR b.Size = a.Size) AND b.IsOut IS NOT NULL AND a.OrgID = b.OrgID
WHERE a.PlanType = 1
`;
    const loadArgs: string[] = [];
    if (!isBlank(workPlace)) {
        loadSql += ' AND b.WorkPlace = ? ';
        loadArgs.push(workPlace);
    }
    if (!isBlank(orgId)) {
        loadSql += ' AND a.OrgID = ? ';
        loadArgs.push(orgId);
    }
    if (!isBlank(orderCode)) {
        loadSql += ' AND a.ProjectCode = ? ';
        loadArgs.push(orderCode);
    }
    loadSql += `
GROUP BY Year,WeekNum,ProjectType,PlanGroup,ISNULL(IsOut,0)
ORDER BY Year,WeekNum
`;
    const loadResult = await sqlApi.query({SQL: loadSql, Args: loadArgs});

    let errorSql = `
SELECT Year,WeekNum,MAX(WorkDate) as WorkDate,SUM(Qty*ISNULL(GS,0)) LoadSecond,PlanGroup,ProjectType,0 as IsOut
FROM [transitDB].dbo.PlanLoadState
WHERE PlanType = 1 AND ISNULL(GS,0) = 0
`;
    const errorArgs: string[] = [];
    if (!isBlank(orgId)) {
        errorSql += ' AND OrgID = ? ';
        errorArgs.push(orgId);
    }
    if (!isBlank(orderCode)) {
        errorSql += ' AND ProjectCode = ? ';
        errorArgs.push(orderCode);
    }
    errorSql += `
GROUP BY Year,WeekNum,ProjectType,PlanGroup
ORDER BY Year,WeekNum
`;
    const errorResult = await sqlApi.query({SQL: errorSql, Args: errorArgs});

    return [
        ...parsePlanLoadRows(loadResult.data?.DataVals ?? []),
        ...parsePlanLoadRows(errorResult.data?.DataVals ?? []),
    ];
}

/**
 * 旧客户端 `dataParse()` 的逐周汇总。
 *
 * 几个容易看漏的点：
 * - 正常负荷按周累计（不是当周增量），`totalSecondDic` 从第一周一直加到最后一周；
 * - `lastValue` 把上一周已有的正式 / 预排值带到下一周，只在另一类值出现时抑制；
 * - 未来周的标准产能为负；如果 `hasCN` 里有该周标准产能，则用标准产能覆盖；
 * - 外发数据不记负荷，只留下 `outsourceKeys` 给单元格标黄。
 */
export function buildWeavingCapacityRows(
    loads: PlanLoadRaw[],
    machines: PlanLoadMachineGroup[],
    standards: PlanLoadStandardCapacity,
    showRate: boolean,
): WeavingCapacityResult {
    const outsourceKeys = new Set<string>();
    const keyValues = new Map<string, Record<string, number>>();
    const planDic = new Map<string, PlanLoadRaw>();
    const totalSecondDic = new Map<string, number>();
    const weekList: string[] = [];
    const machineByGroup = new Map(machines.map((machine) => [machine.Group, machine]));

    loads.forEach((source) => {
        const row = {...source};
        const weekName = weekNameOf(row.Year, row.WeekNum);

        if (row.IsOut === 1) {
            // 预排在前端统一按 2 处理（后端可能给 2 或 3），否则 Y 列永远匹配不到委外标记
            const projectType = row.ProjectType === 1 ? 1 : 2;
            outsourceKeys.add(`${weekName}_${projectType}_${normalizeGroup(row.PlanGroup)}`);
            return;
        }

        let values = keyValues.get(weekName);
        if (!values) {
            values = {};
            weekList.push(weekName);
            planDic.set(weekName, row);
            keyValues.set(weekName, values);
            const errY = totalSecondDic.get('ErrY');
            if (errY !== undefined) values.ErrY = errY / WORK_SECONDS_PER_HOUR;
            const errZ = totalSecondDic.get('ErrZ');
            if (errZ !== undefined) values.ErrZ = errZ / WORK_SECONDS_PER_HOUR;
        }

        const group = normalizeGroup(row.PlanGroup);
        let key: string;
        if (!machineByGroup.has(group) || row.LoadSecond < 0.1) {
            key = row.ProjectType === 1 ? 'ErrZ' : 'ErrY';
            if (row.LoadSecond < 0.1) row.LoadSecond = 0.1;
        } else {
            key = row.ProjectType === 1 ? `${group}Z` : `${group}Y`;
        }

        const totalSecond = totalSecondDic.get(key) ?? 0;
        if (values[key] !== undefined) {
            values[key] += row.LoadSecond / WORK_SECONDS_PER_HOUR;
        } else {
            values[key] = (row.LoadSecond + totalSecond) / WORK_SECONDS_PER_HOUR;
        }
        totalSecondDic.set(key, totalSecond + row.LoadSecond);
    });

    const rows: WeavingCapacityRow[] = [];
    const lastValue = new Map<string, number>();

    weekList.forEach((weekName) => {
        const plan = planDic.get(weekName);
        const values = keyValues.get(weekName);
        if (!plan || !values) return;
        const range = weekRange(plan.WorkDate);
        if (!range) return;

        const row: WeavingCapacityRow = {
            _rowKey: `${plan.Year}-${String(plan.WeekNum).padStart(2, '0')}`,
            WeekName: weekName,
            WeekStartDate: range.start.format('YYYY-MM-DD'),
            WeekEndDate: range.end.format('YYYY-MM-DD'),
            Year: plan.Year,
            WeekNum: plan.WeekNum,
        };

        if (values.ErrY !== undefined) {
            row.ErrY = Math.max(values.ErrY, 1);
        } else if (values.ErrZ !== undefined) {
            row.ErrZ = Math.max(values.ErrZ, 1);
        }

        const futureWeek = daysFromToday(range.end) > 0;
        machines.forEach((machine) => {
            const group = normalizeGroup(machine.Group);
            let z = 0;
            let y = 0;
            let hasZ = true;
            let hasY = true;
            let capacity = machine.TotalHour;

            if (futureWeek) {
                capacity = -capacity;
                const weekKey = `${plan.Year}_${plan.WeekNum}`;
                const standard = standards[group]?.[weekKey];
                if (standard !== undefined) capacity = standard;
            }

            if (values[`${group}Y`] !== undefined) {
                y = values[`${group}Y`];
                lastValue.set(`${group}Y`, y);
            } else if (lastValue.has(`${group}Y`) && values[`${group}Z`] !== undefined) {
                hasY = false;
                y = lastValue.get(`${group}Y`) ?? 0;
            }

            if (values[`${group}Z`] !== undefined) {
                z = values[`${group}Z`];
                lastValue.set(`${group}Z`, z);
            } else if (lastValue.has(`${group}Z`) && values[`${group}Y`] !== undefined) {
                hasZ = false;
                z = lastValue.get(`${group}Z`) ?? 0;
            }

            if (showRate) {
                if (hasZ) row[`${group}Z`] = capacity === 0 ? 0 : z / capacity;
                if (hasY) row[`${group}Y`] = capacity === 0 ? 0 : y / capacity;
                row[`${group}A`] = capacity === 0 ? 0 : (z + y) / capacity;
            } else {
                if (hasZ) row[`${group}Z`] = z;
                if (hasY) row[`${group}Y`] = y;
                row[`${group}A`] = z + y;
            }

            if (z + y > 0) row[`${group}L`] = z + y - capacity;
            if (capacity > 0) row[`${group}R`] = (z + y) / capacity;
        });

        rows.push(row);
    });

    return {rows, outsourceKeys};
}

// ============================================================
// 弹窗取数
// ============================================================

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
export async function loadPlanLoadOrderSettingRows(orgId: string): Promise<PlanLoadOrderSettingRow[]> {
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

export type PlanLoadWeekDetailParams = {
    planOrgId: string;
    projectCode: string;
    fieldName: string;
    /** 原始机型分组；列字段里的 Group 是下划线形式，回查 SQL 要用原始值 */
    machineType?: string;
    year: number;
    weekNum: number;
};

/** 主表双击 Y/Z/A 单元格打开的周明细（旧客户端 `PlanLoadDetailForm.LoadData()`） */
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
