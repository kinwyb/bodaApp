/**
 * 平铺业务记录 → Gantt 层级记录的转换，以及时间轴范围计算。
 *
 * 为什么组件要自己算范围：@visactor/vtable-gantt 的自动范围只看顶层记录的日期字段，
 * 分组模式下顶层是资源行（没有日期），子任务的日期不会被扫到 —— 所以范围必须由
 * 这里从平铺记录算好再传给它。
 */
import dayjs from 'dayjs';
import type { Translate } from '@/i18n';
import { translate as defaultTranslate } from '@/i18n';
import type { GanttGroup, GanttScale } from './types';

/** 资源行默认单列取的标题字段（组件内部写入，页面不需要关心） */
export const GANTT_TITLE_FIELD = '__ganttTitle';
/** 自定义条文字写入的隐藏字段（options 里作为 {字段} 模板交给底层） */
export const GANTT_BAR_TEXT_FIELD = '__ganttBarText';

const DAY_MS = 24 * 60 * 60 * 1000;

/** 记录的真实起止毫秒：带时分按原值，date-only 按整天（start 0 点 / end 当天末尾） */
export function recordTimeRange(
    record: Record<string, unknown>,
    startField: string,
    endField: string,
): { start: number; end: number } {
    const s = record[startField];
    const e = record[endField];
    const ds = dayjs(s as string);
    const de = dayjs(e as string);
    return {
        start: typeof s === 'string' && s.length > 10 ? ds.valueOf() : ds.startOf('day').valueOf(),
        // 只有日期的结束按结束日 23:59:59.999（含当天）
        end: typeof e === 'string' && e.length > 10 ? de.valueOf() : de.endOf('day').valueOf(),
    };
}

/** 结束时刻的排他后继：整日条 23:59:59 → 次日 00:00，其余 +1ms */
export function exclusiveAfter(end: number): number {
    const d = dayjs(end);
    return d.format('HH:mm:ss') === '23:59:59'
        ? d.add(1, 'day').startOf('day').valueOf()
        : end + 1;
}

/**
 * 统一落点：把 [start, start+dur) 放在不和锁定条重叠的位置。
 * 锁定条固定不动，压到哪条锁定条就整体推到它之后。
 */
export function placeAvoidingLocked(
    start: number,
    dur: number,
    locked: { start: number; end: number }[],
): { start: number; end: number } {
    let s = start;
    for (let guard = 0; guard < 2000; guard++) {
        const e = s + dur;
        const hit = locked.find((r) => s < r.end && r.start < e);
        if (!hit) return { start: s, end: e };
        s = exclusiveAfter(hit.end);
    }
    return { start: s, end: s + dur };
}

/** 任务起止统一成时间字符串；只有日期的起点 00:00、终点次日 00:00 */
function normalizeDateTime(
    record: Record<string, unknown>,
    startField: string,
    endField: string,
): Record<string, unknown> {
    const next = { ...record };
    const s = next[startField];
    const e = next[endField];
    if (typeof s === 'string') {
        next[startField] =
            s.length > 10 ? dayjs(s).format('YYYY-MM-DD HH:mm:ss') : `${s.slice(0, 10)} 00:00:00`;
    }
    if (typeof e === 'string') {
        next[endField] =
            e.length > 10 ? dayjs(e).format('YYYY-MM-DD HH:mm:ss') : `${e.slice(0, 10)} 23:59:59`;
    }
    return next;
}

/**
 * 半开区间 [start, end) 的泳道分配：开始 >= 同层上一条结束即同层，首尾相接不算重叠。
 * 返回每层的任务列表（按开始时间排序）。
 */
export function assignLanes(
    children: Record<string, unknown>[],
    startField: string,
    endField: string,
): Record<string, unknown>[][] {
    const sorted = children
        .slice()
        .sort(
            (a, b) =>
                recordTimeRange(a, startField, endField).start -
                recordTimeRange(b, startField, endField).start,
        );
    const lanes: Record<string, unknown>[][] = [];
    const laneEnds: number[] = [];
    for (const child of sorted) {
        const { start, end } = recordTimeRange(child, startField, endField);
        let placed = false;
        for (let j = 0; j < lanes.length; j++) {
            if (start >= laneEnds[j]) {
                lanes[j].push(child);
                laneEnds[j] = end;
                placed = true;
                break;
            }
        }
        if (!placed) {
            lanes.push([child]);
            laneEnds.push(end);
        }
    }
    return lanes;
}

/** 单行/自动整理：按开始时间排序，重叠顺延 / 压紧，并把落点推进到下一个可见时间列 */
function reflowChildren(
    children: Record<string, unknown>[],
    startField: string,
    endField: string,
    unit: string,
    hide: ((c: { startDate: Date; endDate: Date; unit: string; dateIndex: number }) => boolean) | undefined,
    compact: boolean,
    lockField: string,
): Record<string, unknown>[] {
    const hideFn = hide ?? (() => false);
    const startOfUnit = (t: number) => {
        const d = dayjs(t);
        if (unit === 'hour') return d.startOf('hour');
        if (unit === 'day') return d.startOf('day');
        if (unit === 'week') return d.subtract((d.day() + 6) % 7, 'day').startOf('day');
        if (unit === 'quarter') return d.startOf('year').add(Math.floor(d.month() / 3) * 3, 'month');
        return d.startOf('month');
    };
    const endOfUnit = (start: dayjs.Dayjs) => {
        if (unit === 'hour') return start.add(1, 'hour').subtract(1, 'ms');
        if (unit === 'day') return start.add(1, 'day').subtract(1, 'ms');
        if (unit === 'week') return start.add(7, 'day').subtract(1, 'ms');
        if (unit === 'quarter') return start.add(3, 'month').subtract(1, 'ms');
        return start.add(1, 'month').subtract(1, 'ms');
    };
    const nextVisible = (t: number) => {
        let cur = t;
        for (let guard = 0; guard < 100000; guard++) {
            const start = startOfUnit(cur);
            const end = endOfUnit(start);
            const dateIndex =
                unit === 'hour'
                    ? start.hour()
                    : unit === 'day'
                      ? start.date()
                      : unit === 'week'
                        ? start.date()
                        : start.month() + 1;
            if (!hideFn({ startDate: start.toDate(), endDate: end.toDate(), unit, dateIndex }))
                return cur;
            cur = end.valueOf() + 1;
        }
        return cur;
    };
    const sorted = children
        .slice()
        .sort(
            (a, b) =>
                recordTimeRange(a, startField, endField).start -
                recordTimeRange(b, startField, endField).start,
        );
    // 锁定条固定不动，作为障碍物参与统一落点计算
    const lockedRanges = sorted
        .filter((c) => c[lockField])
        .map((c) => recordTimeRange(c, startField, endField));
    let cursor: number | null = null;
    return sorted.map((child) => {
        const origStart = dayjs(child[startField] as string).valueOf();
        const origEnd = dayjs(child[endField] as string).valueOf();
        if (child[lockField]) {
            cursor = Math.max(cursor ?? 0, exclusiveAfter(origEnd));
            return child;
        }
        let desired =
            cursor !== null ? (compact ? cursor : Math.max(cursor, origStart)) : origStart;
        desired = nextVisible(desired);
        const placed = placeAvoidingLocked(desired, origEnd - origStart, lockedRanges);
        const s = dayjs(placed.start);
        const end = dayjs(placed.end);
        const next = { ...child };
        next[startField] = s.format('YYYY-MM-DD HH:mm:ss');
        next[endField] = end.format('YYYY-MM-DD HH:mm:ss');
        cursor = exclusiveAfter(end.valueOf());
        return next;
    });
}

export type BuildGanttRecordsOptions = {
    records: Record<string, unknown>[];
    rowKey: string;
    startField: string;
    endField: string;
    groupField?: string;
    groups?: GanttGroup[];
    groupTitleField?: string;
    barText?: (record: Record<string, unknown>) => string;
    scale?: GanttScale;
    hideColumn?: (column: {
        startDate: Date;
        endDate: Date;
        unit: string;
        dateIndex: number;
    }) => boolean;
    singleRow?: boolean;
    autoArrange?: boolean;
    lockField?: string;
    translate?: Translate;
};

export type BuiltGanttRecords = {
    records: Record<string, unknown>[];
    /** 任务记录 → 资源行序号（默认色板按它循环取色）；不分组时恒为 -1 */
    groupIndexOf: (record: Record<string, unknown>) => number;
};

export function buildGanttRecords(opts: BuildGanttRecordsOptions): BuiltGanttRecords {
    const { records, rowKey, startField, endField, groupField, groups, groupTitleField, barText } =
        opts;
    const translate = opts.translate ?? defaultTranslate;
    if (!groupField) {
        return {
            records: barText
                ? records.map((r) => ({
                      ...normalizeDateTime(r, startField, endField),
                      [GANTT_BAR_TEXT_FIELD]: barText(r),
                  }))
                : records,
            groupIndexOf: () => -1,
        };
    }

    // 资源行顺序：显式 groups 优先，其余按记录里出现的先后补齐（空资源也保留行）
    const ordered: GanttGroup[] = [];
    const byKey = new Map<string, GanttGroup>();
    const addGroup = (group: GanttGroup) => {
        const key = String(group.key);
        if (byKey.has(key)) return;
        byKey.set(key, group);
        ordered.push(group);
    };
    for (const group of groups ?? []) addGroup(group);

    const childrenByKey = new Map<string, Record<string, unknown>[]>();
    for (const record of records) {
        const raw = record[groupField];
        const key = String(raw ?? '');
        if (!byKey.has(key)) {
            const title =
                key === ''
                    ? translate('未分组')
                    : groupTitleField && record[groupTitleField] != null
                      ? String(record[groupTitleField])
                      : undefined;
            addGroup({ key: (raw ?? '') as string | number, title });
        }
        // 浅拷贝：拖拽改期时底层库改的是组件这份副本，页面数据由 onBarMove 等回调驱动更新
        const children = childrenByKey.get(key) ?? [];
        const copy = normalizeDateTime(record, startField, endField);
        if (barText) copy[GANTT_BAR_TEXT_FIELD] = barText(record);
        children.push(copy);
        childrenByKey.set(key, children);
    }

    // 一条资源按半开泳道拆成多行（Sub_Tasks_Inline：同层任务并排、行高统一），
    // 行高不再由底层按重叠数计算，跨行命中/拖拽/resize 不会失同步。
    const indexByKey = new Map<string, number>();
    const parents: Record<string, unknown>[] = [];
    ordered.forEach((group, index) => {
        const key = String(group.key);
        indexByKey.set(key, index);
        const title =
            group.title ??
            (groupTitleField && group.record?.[groupTitleField] != null
                ? String(group.record[groupTitleField])
                : key === ''
                  ? translate('未分组')
                  : key);
        let children = childrenByKey.get(key) ?? [];
        if (opts.singleRow || opts.autoArrange) {
            const unit =
                opts.scale === 'hour'
                    ? 'hour'
                    : opts.scale === 'week'
                      ? 'week'
                      : opts.scale === 'month'
                        ? 'month'
                        : opts.scale === 'year'
                          ? 'quarter'
                          : 'day';
            children = reflowChildren(
                children,
                startField,
                endField,
                unit,
                opts.hideColumn,
                !!opts.autoArrange,
                opts.lockField ?? 'Locked',
            );
            // 回写重排后的日期给后续泳道分配（必然 1 条）
            childrenByKey.set(key, children);
        }
        const lanes = assignLanes(children, startField, endField);
        if (lanes.length === 0) lanes.push([]);
        lanes.forEach((tasks, laneIndex) => {
            const parent: Record<string, unknown> = {
                ...group.record,
                [groupField]: group.key,
                [GANTT_TITLE_FIELD]: title,
                // 每条泳道一个顶层记录；带泳道序号避免主键撞车
                [rowKey]: `group-${key}-${laneIndex}`,
                children: tasks,
            };
            delete parent[startField];
            delete parent[endField];
            parents.push(parent);
        });
    });

    return {
        records: parents,
        groupIndexOf: (record) => indexByKey.get(String(record[groupField] ?? '')) ?? -1,
    };
}

export type ComputeDateRangeOptions = {
    records: Record<string, unknown>[];
    startField: string;
    endField: string;
    minDate?: string;
    maxDate?: string;
    scale: GanttScale;
};

/**
 * 时间轴范围：数据最早开始 ~ 最晚结束，并把今天包进来，两侧各留一段空白
 * （至少 2/3 天，跨度大时按 5% 留白）。空数据时给今天前后各一周多，保证网格可见。
 * 周 / 月 / 年档再对齐到自然边界（周一~周日 / 整月 / 整年），月档前后各多带一个月，
 * 避免粗粒度档位下只有两三格、全挤在左侧。
 */
export function computeDateRange(opts: ComputeDateRangeOptions): { minDate: string; maxDate: string } {
    const { records, startField, endField, minDate, maxDate, scale } = opts;
    const today = dayjs().startOf('day').valueOf();
    let min = today;
    let max = today;
    let found = false;
    for (const record of records) {
        const start = dayjs(record[startField] as string | number | Date);
        const end = dayjs(record[endField] as string | number | Date);
        if (start.isValid()) {
            min = found ? Math.min(min, start.valueOf()) : start.valueOf();
            found = true;
        }
        if (end.isValid()) {
            max = found ? Math.max(max, end.valueOf()) : end.valueOf();
            found = true;
        }
    }
    if (!found) {
        min = today - 7 * DAY_MS;
        max = today + 14 * DAY_MS;
    }
    const span = Math.max(max - min, DAY_MS);
    const padStart = Math.max(2 * DAY_MS, span * 0.05);
    const padEnd = Math.max(3 * DAY_MS, span * 0.05);
    let lo = dayjs(min - padStart);
    let hi = dayjs(max + padEnd);
    if (scale === 'week') {
        // 周一为一周起点（与 week 刻度 startOfWeek: 'monday' 一致）
        lo = lo.subtract((lo.day() + 6) % 7, 'day').startOf('day');
        hi = hi.subtract((hi.day() + 6) % 7, 'day').add(6, 'day');
    } else if (scale === 'month') {
        lo = lo.subtract(1, 'month').startOf('month');
        hi = hi.add(1, 'month').endOf('month');
    } else if (scale === 'year') {
        lo = lo.startOf('year');
        hi = hi.endOf('year');
    }
    return {
        minDate: minDate ?? lo.format('YYYY-MM-DD'),
        maxDate: maxDate ?? hi.format('YYYY-MM-DD'),
    };
}
