import {http, sqlApi} from '@/api';
import {
    PlanLoadGroupChangeSchema,
    PlanLoadStandardCapacitySchema,
} from '@/api/schemas/plan/planLoad';
import {isBlank, now, toDayjs, toNumberOrZero, toStringOrEmpty} from '@/utils';
import type {Dayjs} from 'dayjs';

/**
 * 一级计划 · 产能负荷（织造 / 织造委外 / 缝制）的公共取数与汇总。
 *
 * 三页共用同一套「机型列 + 周累计负荷 + 标准产能 + 异常」模型，差异只在：
 * - 机型来源：PlanType=1 IsWW=0 / PlanType=1 IsWW=1 / PlanType=3；
 * - 负荷表：PlanLoadState / PlanLoadStateSew；
 * - 织造委外只保留外发负荷；缝制多一行「实际产能」。
 */

export type CapacityWorkPlaceFilter =
    | {kind: 'none'}
    | {kind: 'tag'; value: string}
    | {kind: 'isWW'; value: 0 | 1};

export type CapacityLoadConfig = {
    source: 'weaving' | 'sewing';
    planType: number;
    orgId: string;
    workPlace: CapacityWorkPlaceFilter;
    /** 织造/委外机型表上的 IsWW 过滤；缝制通常不传 */
    machineIsWW?: 0 | 1;
    /** 委外页的负荷 join 只匹配外发订单 */
    forceOutsourceJoin?: boolean;
    /** 标准产能接口的传参方式 */
    standardMode: 'form' | 'json';
    /** 委外页的负荷汇总要按“只显示外发”处理 */
    loadMode: 'normal' | 'outsource-only';
    /** 是否查询产能变化明细（缝制用于“实际产能”行） */
    loadChanges: boolean;
};

export type CapacityMachineRow = {
    PlanGroup: string;
    OrgID: string;
    Item: number;
    ItemCount: number;
    ParentGroup: string;
    Rate: number;
};

export type CapacityMachineGroup = {
    /** 列字段前缀（ParentGroup 的 `/` 换成 `_`） */
    Group: string;
    /** 原始 ParentGroup，回查明细 SQL 用 */
    RawGroup: string;
    Item: number;
    ItemCount: number;
    Rate: number;
    TotalHour: number;
};

export type CapacityGroupChange = {
    ParentGroup: string;
    RawParentGroup: string;
    Item: number;
    ItemCount: number;
    Rate: number;
    WeekYear: number;
    WeekNum: number;
};

export type CapacityStandard = Record<string, Record<string, number>>;

export type CapacityRawLoad = {
    Year: number;
    WeekNum: number;
    WorkDate: string;
    LoadSecond: number;
    PlanGroup: string;
    ProjectType: number;
    IsOut: number;
};

export type CapacityRow = Record<string, unknown> & {
    _rowKey: string;
    WeekName: string;
    WeekStartDate: string;
    WeekEndDate: string;
    Year: number;
    WeekNum: number;
    IsActualCapacity?: boolean;
    ActualCapacity?: Record<string, string>;
};

export type CapacityResult = {
    rows: CapacityRow[];
    /** `${WeekName}_${ProjectType}_${group}`；织造页用来标黄外发 */
    outsourceKeys: Set<string>;
    /**
     * 开头生效的实际产能（group → `24h * 7台 * 85%` 这类文案），直接显示在机型列头上。
     * 开头不再单独占「实际产能」行，只有中途产能变了才插行。
     */
    actualCapacityHeaders: Record<string, string>;
};

const WORK_SECONDS_PER_HOUR = 3600;

export function normalizeCapacityGroup(value: unknown): string {
    return toStringOrEmpty(value).trim().replace(/\//g, '_');
}

function weekNameOf(year: number, weekNum: number): string {
    return `${year}第${String(weekNum).padStart(2, '0')}周`;
}

/** 旧客户端 WeekStartTime / WeekEndTime：周一到周日 */
function weekRange(workDate: unknown): {start: Dayjs; end: Dayjs} | null {
    const date = toDayjs(workDate);
    if (!date) return null;
    const offset = (date.day() + 6) % 7;
    const start = date.subtract(offset, 'day').startOf('day');
    return {start, end: start.add(6, 'day')};
}

function daysFromToday(date: Dayjs): number {
    return date.startOf('day').diff(now().startOf('day'), 'day');
}

function appendWorkPlaceSql(
    config: CapacityLoadConfig,
    sql: string,
    args: string[],
    column: string,
): string {
    if (config.workPlace.kind === 'tag' && !isBlank(config.workPlace.value)) {
        args.push(config.workPlace.value);
        return `${sql} AND ${column} = ? `;
    }
    if (config.workPlace.kind === 'isWW') {
        return `${sql} AND IsWW = ${config.workPlace.value} `;
    }
    return sql;
}

function parseMachineRows(rows: Record<string, string>[]): CapacityMachineRow[] {
    return rows.map((row) => ({
        PlanGroup: toStringOrEmpty(row.PlanGroup).trim(),
        OrgID: toStringOrEmpty(row.OrgID),
        Item: toNumberOrZero(row.Item),
        ItemCount: toNumberOrZero(row.ItemCount),
        ParentGroup: toStringOrEmpty(row.ParentGroup),
        Rate: isBlank(row.Rate) ? 1 : toNumberOrZero(row.Rate),
    }));
}

/** 机型分组；织造用 ParentGroup 汇总，缝制的 SQL 已经按 ParentGroup 聚合 */
export function buildCapacityMachineGroups(
    rows: CapacityMachineRow[],
    source: 'weaving' | 'sewing',
    changes: CapacityGroupChange[] = [],
): CapacityMachineGroup[] {
    const groups = new Map<string, CapacityMachineGroup>();
    rows.forEach((row) => {
        if (isBlank(row.PlanGroup)) return;
        const rawGroup = toStringOrEmpty(row.ParentGroup).trim() || row.PlanGroup.split('/')[0];
        const group = normalizeCapacityGroup(rawGroup);
        if (!group) return;
        const existing = groups.get(group);
        if (existing) {
            existing.ItemCount += row.ItemCount;
            if (source === 'sewing') {
                existing.Item = Math.min(existing.Item, row.Item);
                existing.Rate += row.Rate;
                existing.TotalHour = existing.Item * existing.ItemCount;
            } else {
                existing.TotalHour = existing.Item * existing.ItemCount * existing.Rate;
            }
            return;
        }
        groups.set(group, {
            Group: group,
            RawGroup: rawGroup,
            Item: row.Item,
            ItemCount: row.ItemCount,
            Rate: row.Rate,
            TotalHour: source === 'sewing'
                ? row.Item * row.ItemCount
                : row.Item * row.ItemCount * row.Rate,
        });
    });

    if (source === 'weaving') {
        changes.forEach((change) => {
            const group = normalizeCapacityGroup(change.ParentGroup);
            const existing = groups.get(group);
            if (!existing) return;
            const rawGroup = toStringOrEmpty(change.RawParentGroup).trim();
            if (rawGroup) existing.RawGroup = rawGroup;
            existing.Item = change.Item;
            existing.ItemCount = change.ItemCount;
            existing.Rate = change.Rate;
            existing.TotalHour = existing.Item * existing.ItemCount * existing.Rate;
        });
    }

    return [...groups.values()];
}

export async function loadCapacityMachines(config: CapacityLoadConfig): Promise<CapacityMachineRow[]> {
    let sql: string;
    const args: string[] = [];
    if (config.source === 'sewing') {
        sql = `
SELECT [ParentGroup] as [PlanGroup]
      ,[OrgID]
      ,MIN([Item]) as [Item]
      ,SUM([ItemCount]) as [ItemCount]
      ,[ParentGroup]
      ,SUM([Rate]) as [Rate]
  FROM [transitDB].[dbo].[PlanLoadGroup]
 WHERE PlanType = ${config.planType} AND ItemCount > 0
`;
        if (!isBlank(config.orgId)) {
            sql += ' AND OrgID = ? ';
            args.push(config.orgId);
        }
        sql = appendWorkPlaceSql(config, sql, args, 'Tag');
        sql += ' GROUP BY ParentGroup,OrgID ORDER BY ParentGroup,OrgID ';
    } else {
        sql = `
SELECT [PlanGroup]
      ,[OrgID]
      ,[Item]
      ,[ItemCount]
      ,[ParentGroup]
      ,[Rate]
  FROM [transitDB].[dbo].[PlanLoadGroup]
 WHERE PlanType = ${config.planType} AND ItemCount > 0 AND IsWW = ${config.machineIsWW ?? 0}
`;
        if (!isBlank(config.orgId)) {
            sql += ' AND OrgID = ? ';
            args.push(config.orgId);
        }
        sql = appendWorkPlaceSql(config, sql, args, 'Tag');
        sql += ' ORDER BY SortNo,PlanGroup ';
    }
    const result = await sqlApi.query({SQL: sql, Args: args});
    return parseMachineRows(result.data?.DataVals ?? []);
}

export async function loadCapacityStandard(config: CapacityLoadConfig): Promise<CapacityStandard> {
    const params: Record<string, string | number> = {
        planType: config.planType,
        orgID: config.orgId,
    };
    if (config.source === 'weaving') {
        params.isWW = config.machineIsWW ?? 0;
    }
    if (config.workPlace.kind === 'tag' && !isBlank(config.workPlace.value)) {
        params.tag = config.workPlace.value;
    } else if (config.workPlace.kind === 'isWW') {
        params.isWW = config.workPlace.value;
    }

    const result = config.standardMode === 'form'
        ? await http.postSchema('/plan/planGroup/load', PlanLoadStandardCapacitySchema, params, {contentType: 'form'})
        : await http.postSchema('/plan/planGroup/load', PlanLoadStandardCapacitySchema, null, {params});
    const normalized: CapacityStandard = {};
    Object.entries(result.data ?? {}).forEach(([group, weeks]) => {
        normalized[normalizeCapacityGroup(group)] = Object.fromEntries(
            Object.entries(weeks ?? {}).map(([weekKey, value]) => [weekKey, toNumberOrZero(value)]),
        );
    });
    return normalized;
}

export async function loadCapacityChanges(config: CapacityLoadConfig): Promise<CapacityGroupChange[]> {
    if (!config.loadChanges) return [];
    const params: Record<string, string | number> = {
        planType: config.planType,
        orgID: config.orgId,
    };
    if (config.workPlace.kind === 'tag' && !isBlank(config.workPlace.value)) {
        params.tag = config.workPlace.value;
    } else if (config.workPlace.kind === 'isWW') {
        params.isWW = config.workPlace.value;
    }
    const result = await http.getSchema(
        '/plan/planGroup/change/detail',
        PlanLoadGroupChangeSchema.array(),
        params,
    );
    return (result.data ?? []).map((row) => ({
        ...row,
        ParentGroup: normalizeCapacityGroup(row.ParentGroup),
        RawParentGroup: toStringOrEmpty(row.ParentGroup),
        Item: toNumberOrZero(row.Item),
        ItemCount: toNumberOrZero(row.ItemCount),
        Rate: toNumberOrZero(row.Rate),
        WeekYear: toNumberOrZero(row.WeekYear),
        WeekNum: toNumberOrZero(row.WeekNum),
    }));
}

function parseLoadRows(rows: Record<string, string>[]): CapacityRawLoad[] {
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

export async function loadCapacityLoads(
    config: CapacityLoadConfig,
    orderCode: string,
): Promise<CapacityRawLoad[]> {
    const table = config.source === 'sewing' ? 'PlanLoadStateSew' : 'PlanLoadState';
    const selectIsOut = config.source === 'sewing' ? '' : ',ISNULL(b.IsOut,0) as IsOut';
    const joinOut = config.forceOutsourceJoin ? ' AND b.IsOut = 1 ' : ' AND b.IsOut IS NOT NULL ';
    let loadSql = `
SELECT Year,WeekNum,MAX(WorkDate) as WorkDate,SUM(Qty*ISNULL(GS,0)) LoadSecond,PlanGroup,ProjectType${selectIsOut}
FROM [transitDB].dbo.${table} a
LEFT JOIN [transitDB].dbo.PlanOrderState b
  ON b.PlanType = a.PlanType
 AND b.ProjectCode = a.ProjectCode
 AND b.ProductCode = a.ProductCode
${config.source === 'sewing' ? ' AND b.OrderCode = a.OrderCode AND b.Color = a.Color AND b.Size = a.Size' : ' AND (b.Size = a.PlanGroup OR b.Size = a.Size)'}
${joinOut}
 AND a.OrgID = b.OrgID
WHERE a.PlanType = ${config.planType}
`;
    const args: string[] = [config.orgId];
    loadSql += ' AND a.OrgID = ? ';
    if (config.workPlace.kind === 'tag' && !isBlank(config.workPlace.value)) {
        loadSql += ' AND b.WorkPlace = ? ';
        args.push(config.workPlace.value);
    } else if (config.workPlace.kind === 'isWW') {
        loadSql += ' AND b.IsOut = 1 ';
    }
    if (!isBlank(orderCode)) {
        loadSql += ' AND a.ProjectCode = ? ';
        args.push(orderCode);
    }
    loadSql += `
GROUP BY Year,WeekNum,ProjectType,PlanGroup${config.source === 'sewing' ? '' : ',ISNULL(IsOut,0)'}
ORDER BY Year,WeekNum
`;
    const loadResult = await sqlApi.query({SQL: loadSql, Args: args});

    let errorSql = `
SELECT Year,WeekNum,MAX(WorkDate) as WorkDate,SUM(Qty*ISNULL(GS,0)) LoadSecond,PlanGroup,ProjectType,0 as IsOut
FROM [transitDB].dbo.${table}
WHERE PlanType = ${config.planType} AND ISNULL(GS,0) = 0
`;
    const errorArgs: string[] = [];
    if (!isBlank(config.orgId)) {
        errorSql += ' AND OrgID = ? ';
        errorArgs.push(config.orgId);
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
        ...parseLoadRows(loadResult.data?.DataVals ?? []),
        ...parseLoadRows(errorResult.data?.DataVals ?? []),
    ];
}

export type CapacityBuildOptions = {
    outsourceMode: 'highlight' | 'only-outsourced' | 'none';
    carryMode: 'suppress' | 'sum';
    divideErrorSecond: boolean;
    sortWeeks: boolean;
    includeActualCapacity: boolean;
    actualCapacityMode: 'weaving' | 'sewing';
    actualCapacityRowName?: string;
};

function actualCapacityText(change: CapacityGroupChange, mode: 'weaving' | 'sewing'): string {
    if (mode === 'sewing') {
        return `${change.Item}h * ${change.ItemCount}人[${change.Rate}组]`;
    }
    const rate = change.Rate * 100;
    const rateText = Number.isFinite(rate) ? String(Math.round(rate)) : '0';
    return `${change.Item}h * ${change.ItemCount}台 * ${rateText}%`;
}

/**
 * 产能调整按生效周归集：同一周里多个机型的变化合并成一条，
 * key 用 `年 * 100 + 周`，便于和负荷行按周对齐。
 */
function buildActualCapacityChanges(
    changes: CapacityGroupChange[],
    mode: 'weaving' | 'sewing',
): Map<number, {year: number; weekNum: number; values: Record<string, string>}> {
    const byWeek = new Map<number, {year: number; weekNum: number; values: Record<string, string>}>();
    changes.forEach((change) => {
        const key = change.WeekYear * 100 + change.WeekNum;
        let item = byWeek.get(key);
        if (!item) {
            item = {year: change.WeekYear, weekNum: change.WeekNum, values: {}};
            byWeek.set(key, item);
        }
        item.values[normalizeCapacityGroup(change.ParentGroup)] = actualCapacityText(change, mode);
    });
    return byWeek;
}

export function buildCapacityResult(
    loads: CapacityRawLoad[],
    machines: CapacityMachineGroup[],
    standards: CapacityStandard,
    changes: CapacityGroupChange[],
    showRate: boolean,
    options: CapacityBuildOptions,
): CapacityResult {
    const outsourceKeys = new Set<string>();
    const keyValues = new Map<string, Record<string, number>>();
    const planDic = new Map<string, CapacityRawLoad>();
    const totalSecondDic = new Map<string, number>();
    const weekList: string[] = [];
    const machineByGroup = new Map(machines.map((machine) => [machine.Group, machine]));
    const actualChanges = options.includeActualCapacity
        ? buildActualCapacityChanges(changes, options.actualCapacityMode)
        : null;

    loads.forEach((source) => {
        const row = {...source};
        const weekName = weekNameOf(row.Year, row.WeekNum);

        if (options.outsourceMode === 'highlight' && row.IsOut === 1) {
            outsourceKeys.add(`${weekName}_${row.ProjectType === 1 ? 1 : 2}_${normalizeCapacityGroup(row.PlanGroup)}`);
            return;
        }
        if (options.outsourceMode === 'only-outsourced' && row.IsOut === 0) return;

        let values = keyValues.get(weekName);
        if (!values) {
            values = {};
            weekList.push(weekName);
            planDic.set(weekName, row);
            keyValues.set(weekName, values);
            const errY = totalSecondDic.get('ErrY');
            if (errY !== undefined) {
                values.ErrY = options.divideErrorSecond ? errY / WORK_SECONDS_PER_HOUR : errY;
            }
            const errZ = totalSecondDic.get('ErrZ');
            if (errZ !== undefined) {
                values.ErrZ = options.divideErrorSecond ? errZ / WORK_SECONDS_PER_HOUR : errZ;
            }
        }

        const group = normalizeCapacityGroup(row.PlanGroup);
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

    if (options.sortWeeks) weekList.sort();
    const rows: CapacityRow[] = [];
    const lastValue = new Map<string, number>();

    // 1. 基础产能（machines）拿来渲染机型列头；2. 产能变化按生效周排序；
    // 3. 生产数据的最小周决定分界：<= 它的最后一次变化直接盖到基础产能（列头），之后的才插「实际产能」行。
    const actualWeeks = actualChanges ? [...actualChanges.keys()].sort((a, b) => a - b) : [];
    const firstPlanWeek = weekList.reduce((min, weekName) => {
        const plan = planDic.get(weekName);
        return plan ? Math.min(min, plan.Year * 100 + plan.WeekNum) : min;
    }, Number.MAX_SAFE_INTEGER);
    /** 开头生效的产能（group → 文案）：用于机型列头 */
    const actualCapacityHeaders: Record<string, string> = {};
    const midWeeks: number[] = [];
    actualWeeks.forEach((weekValue) => {
        const change = actualChanges?.get(weekValue);
        if (!change) return;
        if (weekValue <= firstPlanWeek) {
            Object.assign(actualCapacityHeaders, change.values);
            return;
        }
        midWeeks.push(weekValue);
    });

    let midIndex = 0;
    /** 已经生效、还没落成行的产能调整（生效周没有负荷行时会攒到下一个周行前） */
    let pendingValues: Record<string, string> = {};
    let pendingWeek: {year: number; weekNum: number} | null = null;

    weekList.forEach((weekName) => {
        const plan = planDic.get(weekName);
        const values = keyValues.get(weekName);
        if (!plan || !values) return;
        const range = weekRange(plan.WorkDate);
        if (!range) return;

        const weekValue = plan.Year * 100 + plan.WeekNum;
        while (midIndex < midWeeks.length && midWeeks[midIndex] <= weekValue) {
            const change = actualChanges?.get(midWeeks[midIndex]);
            midIndex += 1;
            if (!change) continue;
            pendingValues = {...pendingValues, ...change.values};
            pendingWeek = {year: change.year, weekNum: change.weekNum};
        }

        if (pendingWeek && Object.keys(pendingValues).length > 0) {
            const actualRow: CapacityRow = {
                _rowKey: `actual-${plan.Year}-${String(plan.WeekNum).padStart(2, '0')}`,
                WeekName: options.actualCapacityRowName ?? '实际产能',
                WeekStartDate: '',
                WeekEndDate: '',
                Year: pendingWeek.year,
                WeekNum: pendingWeek.weekNum,
                IsActualCapacity: true,
                ActualCapacity: pendingValues,
            };
            // 合并单元格取的是原始单元格值，必须把实际产能文本落到对应的 Z/Y/A/R/L 字段上
            Object.entries(pendingValues).forEach(([group, text]) => {
                ['Z', 'Y', 'A', 'R', 'L'].forEach((suffix) => {
                    actualRow[`${group}${suffix}`] = text;
                });
            });
            rows.push(actualRow);
            pendingValues = {};
            pendingWeek = null;
        }

        const row: CapacityRow = {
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
            const group = normalizeCapacityGroup(machine.Group);
            let z = 0;
            let y = 0;
            let z1 = 0;
            let y1 = 0;
            let hasZ = true;
            let hasY = true;
            let capacity = machine.TotalHour;
            if (futureWeek) {
                capacity = -capacity;
                const standard = standards[group]?.[`${plan.Year}_${plan.WeekNum}`];
                if (standard !== undefined) capacity = standard;
            }

            if (values[`${group}Y`] !== undefined) {
                y = values[`${group}Y`];
                lastValue.set(`${group}Y`, y);
            } else if (lastValue.has(`${group}Y`) && values[`${group}Z`] !== undefined) {
                if (options.carryMode === 'suppress') hasY = false;
                if (options.carryMode === 'suppress') y = lastValue.get(`${group}Y`) ?? 0;
                else y1 = lastValue.get(`${group}Y`) ?? 0;
            }
            if (values[`${group}Z`] !== undefined) {
                z = values[`${group}Z`];
                lastValue.set(`${group}Z`, z);
            } else if (lastValue.has(`${group}Z`) && values[`${group}Y`] !== undefined) {
                if (options.carryMode === 'suppress') hasZ = false;
                if (options.carryMode === 'suppress') z = lastValue.get(`${group}Z`) ?? 0;
                else z1 = lastValue.get(`${group}Z`) ?? 0;
            }

            if (showRate) {
                if (hasZ) row[`${group}Z`] = capacity === 0 ? 0 : z / capacity;
                if (hasY) row[`${group}Y`] = capacity === 0 ? 0 : y / capacity;
                row[`${group}A`] = capacity === 0 ? 0 : (z + z1 + y + y1) / capacity;
            } else {
                if (hasZ) row[`${group}Z`] = z;
                if (hasY) row[`${group}Y`] = y;
                row[`${group}A`] = z + z1 + y + y1;
            }
            if (z + z1 + y + y1 > 0) row[`${group}L`] = z + z1 + y + y1 - capacity;
            if (capacity > 0) row[`${group}R`] = (z + z1 + y + y1) / capacity;
        });
        rows.push(row);
    });

    return {rows, outsourceKeys, actualCapacityHeaders};
}
