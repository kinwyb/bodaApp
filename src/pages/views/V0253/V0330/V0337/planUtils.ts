import dayjs, {type Dayjs} from 'dayjs';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';
import type {AutoPlanRow, AutoPlanWorkLine} from './types';

export const PLAN_DATE_FORMAT = 'YYYY-MM-DD HH:mm:ss';

/** 旧客户端 `PlanSecondItem.Status`：0 正常 / 1 超出计划结束 / 2 警告 / 3 占用 */
export function planStatus(item: AutoPlanRow): number {
    if (toNumberOrZero(item.IsAdd) === 1) return 3;
    const end = dayjs(item.EndDate);
    const planEnd = dayjs(item.PlanEndDate);
    if (!end.isValid() || !planEnd.isValid()) return 2;
    const days = end.startOf('day').diff(planEnd.startOf('day'), 'day');
    if (days > 3) return 1;
    if (days < -3) return 0;
    return 2;
}

/** 旧客户端 `PlanSecondItem.Description` */
export function planDescription(item: AutoPlanRow): string {
    if (toNumberOrZero(item.IsAdd) === 1) return toStringOrEmpty(item.ProductName);
    return `【${toStringOrEmpty(item.ProjectCode)}】${toStringOrEmpty(item.StyleCode)}(${toNumberOrZero(item.Qty)})`;
}

/** 补上旧客户端只存在于 C# 属性里的显示字段 */
export function toPlanRow(item: AutoPlanRow, lineNames: Map<string, string>): AutoPlanRow {
    const workLineID = toStringOrEmpty(item.WorkLineID);
    return {
        ...item,
        WorkLineName: item.WorkLineName || lineNames.get(workLineID) || workLineID,
        Status: planStatus(item),
        Description: planDescription(item),
    };
}

/** 产线名称：旧客户端 `NameDesc` = 产线名 + 换行 + 分组 */
export function toWorkLineNameDesc(line: AutoPlanWorkLine): string {
    const name = toStringOrEmpty(line.Name);
    const group = toStringOrEmpty(line.ParentGroup);
    return group ? `${name}\n(${group})` : name;
}

/**
 * 旧客户端 `PlanListForm.calcTime`。
 *
 * 按产线顺序重排后，从开始日期当天的产线开工时刻连续排计划；跳过星期天时按旧客户端
 * 同样的小时数扣减 / 顺延，不另发明一套工作日算法。
 */
export function calcPlanTimes(
    workLineStartTime: number,
    items: AutoPlanRow[],
    skipSunday: boolean,
    beginTime: string,
): AutoPlanRow[] {
    const begin = dayjs(beginTime).startOf('day');
    let cursor: Dayjs = begin.add(toNumberOrZero(workLineStartTime), 'hour');
    return items.map((item) => {
        const originalStart = dayjs(item.StartDate);
        const originalEnd = dayjs(item.EndDate);
        let workMs = Math.max(0, originalEnd.diff(originalStart, 'millisecond'));
        if (skipSunday) {
            let scan = originalStart;
            while (scan.isBefore(originalEnd)) {
                if (scan.day() === 0) workMs -= 24 * 60 * 60 * 1000;
                scan = scan.add(1, 'day');
            }
        }

        const itemStart = cursor;
        let end = itemStart.add(workMs, 'millisecond');
        if (skipSunday) {
            let scan = itemStart;
            while (scan.isBefore(end)) {
                if (scan.day() === 0) end = end.add(1, 'day');
                scan = scan.add(1, 'day');
            }
            if (end.day() === 0) end = end.add(1, 'day');
        }
        cursor = end;
        return {
            ...item,
            StartDate: itemStart.format(PLAN_DATE_FORMAT),
            EndDate: end.format(PLAN_DATE_FORMAT),
        };
    });
}

/** 计划列表里按开始时间排序并重编行号（旧客户端 `planListBtn_ItemClick` 的同一顺序） */
export function sortPlansForLine(items: AutoPlanRow[]): AutoPlanRow[] {
    return items
        .slice()
        .sort((left, right) => dayjs(left.StartDate).valueOf() - dayjs(right.StartDate).valueOf())
        .map((item, index) => ({...item, RowNo: index + 1}));
}

/** 合并同一 ID 的计划：旧客户端 `PlanSecondItemBindingList.Add` 的替换语义 */
export function mergePlanRows(base: AutoPlanRow[], incoming: AutoPlanRow[]): AutoPlanRow[] {
    const next = base.slice();
    const indexByID = new Map<string, number>();
    next.forEach((item, index) => indexByID.set(toStringOrEmpty(item.ID), index));
    for (const item of incoming) {
        const id = toStringOrEmpty(item.ID);
        const index = indexByID.get(id);
        if (index === undefined) {
            indexByID.set(id, next.length);
            next.push(item);
        } else {
            next[index] = item;
        }
    }
    return next;
}
