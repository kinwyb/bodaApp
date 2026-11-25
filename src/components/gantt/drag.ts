/**
 * 拖拽相关底层能力：
 * 1) installDragGuards：超宽条关闭边缘惯性滚动、时间模式还原、逐列隐藏（都是对原生实例的守卫/包装）。
 * 2) createInsertion：拖拽插入让位的悬停预览（目标及后续条后移、被拖条跟手），松手由 events.ts 提交。
 */
import type { Gantt } from '@visactor/vtable-gantt';
import type { RefObject } from 'react';
import type { GanttChartProps } from './types';
import { recordTimeRange } from './records';

type BarNode = {
    attribute: { x?: number; width?: number };
    setAttribute: (name: string, value: number) => void;
    record: Record<string, unknown>;
};

export function installDragGuards(gantt: Gantt, propsRef: RefObject<GanttChartProps>): void {
    // 超宽条：左右缘吸附条件同时成立会让惯性滚动来回跳（左右乱晃），关掉自动滚动只跟手
    const inertia = gantt.stateManager.moveTaskBar.moveTaskBarXInertia;
    const startInertia = inertia.startInertia.bind(inertia);
    inertia.startInertia = (speedX, speedY, friction) => {
        const target = gantt.stateManager.moveTaskBar.target;
        if (target && (target.attribute.width ?? 0) >= gantt.tableNoFrameWidth) return;
        startInertia(speedX, speedY, friction);
    };

    // date-only 记录在时间模式下结束只补到当天 0 点，这里补到当天末尾（含结束日）
    const getTaskInfo = gantt.getTaskInfoByTaskListIndex.bind(gantt);
    gantt.getTaskInfoByTaskListIndex = (taskShowIndex, sub_task_index) => {
        const info = getTaskInfo(taskShowIndex, sub_task_index);
        if (!info.startDate || !info.endDate || !info.taskRecord) return info;
        const rawEnd = info.taskRecord[gantt.parsedOptions.endDateField];
        if (typeof rawEnd !== 'string' || rawEnd.length > 10) return info;
        const time = new Date(rawEnd).getTime();
        if (Number.isNaN(time)) return info;
        const clamped = Math.min(
            Math.max(gantt.parsedOptions._minDateTime, time),
            gantt.parsedOptions._maxDateTime,
        );
        const end = new Date(clamped);
        end.setHours(23, 59, 59, 999);
        info.endDate = end;
        info.taskDays = (end.getTime() - info.startDate.getTime() + 1) / 86400000;
        return info;
    };

    // 强制时间模式 + 逐列隐藏：每次重建列宽时复位
    const internals = gantt as unknown as {
        _rebuildTimelineColXMap: () => void;
        _timelineColWidths: number[];
        _timelineColX: number[];
    };
    const rebuild = internals._rebuildTimelineColXMap.bind(gantt);
    internals._rebuildTimelineColXMap = () => {
        gantt.parsedOptions.timeScaleIncludeHour = true;
        rebuild();
        const hide = propsRef.current.hideColumn;
        if (!hide) return;
        const dates = gantt.parsedOptions.reverseSortedTimelineScales[0]?.timelineDates ?? [];
        const widths = internals._timelineColWidths;
        let changed = false;
        for (let i = 0; i < widths.length; i++) {
            const d = dates[i];
            if (
                d &&
                hide({ startDate: d.startDate, endDate: d.endDate, unit: d.unit, dateIndex: d.dateIndex })
            ) {
                if (widths[i] !== 0) {
                    widths[i] = 0;
                    changed = true;
                }
            }
        }
        if (!changed) return;
        const xs = internals._timelineColX;
        xs[0] = 0;
        for (let i = 0; i < widths.length; i++) xs[i + 1] = xs[i] + widths[i];
    };
}

export type InsertPreview = {
    hoveredStart: number;
    durMs: number;
    /** 后续条实际需要后移的时长（已扣掉插入点前已有的空档） */
    shiftMs: number;
    groupKey?: string | number;
    shifted: { node: BarNode; origX: number; record: Record<string, unknown> }[];
};

export type Insertion = {
    attach: () => () => void;
    peek: () => InsertPreview | null;
    consume: () => void;
    groupKeyAtPointer: () => string | number | undefined;
    rowIndexAtPointer: () => number;
    isHovering: () => boolean;
};

export function createInsertion(gantt: Gantt, propsRef: RefObject<GanttChartProps>): Insertion {
    let preview: InsertPreview | null = null;
    let lastPreview: InsertPreview | null = null;
    let lastPointer: { x: number; y: number } | null = null;

    const revert = () => {
        if (!preview) return;
        for (const s of preview.shifted) s.node.setAttribute('x', s.origX);
        lastPreview = preview;
        preview = null;
    };
    const clear = () => {
        revert();
        lastPreview = null;
    };
    const groupKeyAtPointer = () => {
        const p = propsRef.current;
        const table = gantt.taskListTableInstance;
        if (!p.groupField || !table || !lastPointer) return undefined;
        const rect = gantt.canvas.getBoundingClientRect();
        const hit = table.getTargetRowAt(
            lastPointer.y - rect.top + gantt.stateManager.scroll.verticalBarPos,
        );
        if (!hit) return undefined;
        return gantt.records[hit.row - table.columnHeaderLevelCount]?.[p.groupField] as
            | string
            | number
            | undefined;
    };
    const rowIndexAtPointer = () => {
        const table = gantt.taskListTableInstance;
        if (!table || !lastPointer) return -1;
        const rect = gantt.canvas.getBoundingClientRect();
        const hit = table.getTargetRowAt(
            lastPointer.y - rect.top + gantt.stateManager.scroll.verticalBarPos,
        );
        return hit ? hit.row - table.columnHeaderLevelCount : -1;
    };
    const onMove = (event: PointerEvent) => {
        lastPointer = { x: event.clientX, y: event.clientY };
        const p = propsRef.current;
        const move = gantt.stateManager.moveTaskBar;
        if (!p.insertShift || !move.moving || !move.target) {
            clear();
            return;
        }
        const table = gantt.taskListTableInstance;
        const rect = gantt.canvas.getBoundingClientRect();
        const hit = table?.getTargetRowAt(
            event.clientY - rect.top + gantt.stateManager.scroll.verticalBarPos,
        );
        const row = hit && table ? hit.row - table.columnHeaderLevelCount : -1;
        const parent = row >= 0 ? gantt.records[row] : undefined;
        const children = (parent?.children ?? []) as Record<string, unknown>[];
        const sceneX = event.clientX - rect.left - gantt.tableX + gantt.scrollLeft;
        const sf = p.startField ?? 'StartDate';
        const ef = p.endField ?? 'EndDate';
        const dragged = move.target.record as Record<string, unknown>;
        let hovered: { record: Record<string, unknown>; node: BarNode } | null = null;
        for (const record of children) {
            if (record === dragged) continue;
            const node = gantt.scenegraph.taskBar.getTaskBarNodeByIndex(
                row,
                children.indexOf(record),
            ) as BarNode | null;
            if (!node) continue;
            const origX =
                preview?.shifted.find((s) => s.node === node)?.origX ?? node.attribute.x ?? 0;
            if (sceneX >= origX && sceneX < origX + (node.attribute.width ?? 0)) {
                hovered = { record, node };
                break;
            }
        }
        const dRange = recordTimeRange(dragged, sf, ef);
        const durMs = dRange.end - dRange.start;
        if (!hovered) {
            // 空白处不做让位预览：直接走普通移动，松手按落点更新
            clear();
            return;
        }
        const targetRange = recordTimeRange(hovered.record, sf, ef);
        // 以被拖条左端判定：左端到达「目标起点 - 被拖条长度」后才可能压到目标条，此时才让位。
        // 指针压在目标条上但条左端还很远时不触发；时机由条的最终落点决定，而不是鼠标位置。
        const draggedNode = move.target as unknown as BarNode;
        const draggedLeft = draggedNode.attribute.x ?? 0;
        const draggedWidth = draggedNode.attribute.width ?? 0;
        const targetLeft = gantt.getXByTime(targetRange.start);
        if (draggedLeft < targetLeft - draggedWidth) {
            clear();
            return;
        }
        let prevEnd: number | null = null;
        children.forEach((record) => {
            if (record === dragged || record === hovered!.record) return;
            const r = recordTimeRange(record, sf, ef);
            if (r.end <= targetRange.start && (prevEnd == null || r.end > prevEnd)) {
                prevEnd = r.end;
            }
        });
        // 插入到前一条之后；需要顶开的距离 = 被拖条时长 - 已有空档（空档够大则不移动）
        const insertionStart = prevEnd != null ? prevEnd + 1 : targetRange.start;
        const gapMs = Math.max(0, targetRange.start - insertionStart);
        const shiftMs = Math.max(0, durMs - gapMs);
        if (preview && preview.hoveredStart === insertionStart) return;
        revert();
        const shiftPx =
            gantt.getXByTime(insertionStart + shiftMs) - gantt.getXByTime(insertionStart);
        const shifted: InsertPreview['shifted'] = [];
        children.forEach((record, j) => {
            if (record === dragged) return;
            if (recordTimeRange(record, sf, ef).start < targetRange.start) return;
            const node = gantt.scenegraph.taskBar.getTaskBarNodeByIndex(row, j) as BarNode | null;
            if (!node) return;
            const origX = node.attribute.x ?? 0;
            node.setAttribute('x', origX + shiftPx);
            shifted.push({ node, origX, record });
        });
        preview = {
            hoveredStart: insertionStart,
            durMs,
            shiftMs,
            groupKey: p.groupField
                ? (parent?.[p.groupField] as string | number | undefined)
                : undefined,
            shifted,
        };
    };
    const reset = () => {
        lastPreview = null;
    };
    const attach = () => {
        gantt.canvas.addEventListener('pointermove', onMove);
        gantt.canvas.addEventListener('pointerup', revert);
        gantt.canvas.addEventListener('pointerleave', clear);
        gantt.canvas.addEventListener('pointerdown', reset);
        return () => {
            gantt.canvas.removeEventListener('pointermove', onMove);
            gantt.canvas.removeEventListener('pointerup', revert);
            gantt.canvas.removeEventListener('pointerleave', clear);
            gantt.canvas.removeEventListener('pointerdown', reset);
            clear();
        };
    };
    return {
        attach,
        peek: () => preview ?? lastPreview,
        consume: () => {
            lastPreview = null;
            revert();
        },
        groupKeyAtPointer,
        rowIndexAtPointer,
        isHovering: () => preview !== null,
    };
}
