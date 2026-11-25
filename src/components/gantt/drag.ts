/**
 * 拖拽相关底层能力：
 * 1) installDragGuards：超宽条关闭边缘惯性滚动、时间模式还原、逐列隐藏（都是对原生实例的守卫/包装）。
 * 2) createInsertion：拖拽插入让位的悬停预览（目标及后续条后移、被拖条跟手），松手由 events.ts 提交。
 */
import type { Gantt } from '@visactor/vtable-gantt';
import type { RefObject } from 'react';
import type { GanttChartProps } from './types';
import { exclusiveAfter, placeAvoidingLocked, recordTimeRange } from './records';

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

const ARROW_LEFT =
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='20' viewBox='0 0 10 20'><path d='M7 4 L3 10 L7 16' fill='none' stroke='%23ffffff' stroke-opacity='0.9' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'/><path d='M7 4 L3 10 L7 16' fill='none' stroke='%23595959' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/></svg>";
const ARROW_RIGHT =
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='20' viewBox='0 0 10 20'><path d='M3 4 L7 10 L3 16' fill='none' stroke='%23ffffff' stroke-opacity='0.9' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'/><path d='M3 4 L7 10 L3 16' fill='none' stroke='%23595959' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/></svg>";

/** 把左右拖拽手柄从竖条换成箭头（底层是固定图片，只能在实例上覆盖） */
export function applyResizeArrows(gantt: Gantt): void {
    const bar = gantt.scenegraph?.taskBar as unknown as {
        hoverBarLeftIcon?: { setAttribute: (k: string, v: unknown) => void };
        hoverBarRightIcon?: { setAttribute: (k: string, v: unknown) => void };
    };
    bar?.hoverBarLeftIcon?.setAttribute('image', ARROW_LEFT);
    bar?.hoverBarRightIcon?.setAttribute('image', ARROW_RIGHT);
}

export type InsertPreview = {
    hoveredStart: number;
    durMs: number;
    /** 后续条实际需要后移的时长（已扣掉插入点前已有的空档） */
    shiftMs: number;
    groupKey?: string | number;
    shifted: {
        node: BarNode;
        origX: number;
        record: Record<string, unknown>;
        oldStart: number;
        oldEnd: number;
        newStart: number;
        newEnd: number;
    }[];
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
        const lockField = p.lockField ?? 'Locked';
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
            // 锁定条不能作为让位目标
            if (record[lockField]) continue;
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
        // 插入到前一条之后
        const insertionStart = prevEnd != null ? prevEnd + 1 : targetRange.start;
        if (preview && preview.hoveredStart === insertionStart) return;
        revert();
        const lockedRanges = children
            .filter((c) => c !== dragged && c[lockField])
            .map((c) => recordTimeRange(c, sf, ef));
        // 链条式：被拖条之后依次紧接（不保留原有空档），并绕开锁定条
        let cursorMs = insertionStart + durMs;
        const shifted: InsertPreview['shifted'] = [];
        children.forEach((record, j) => {
            if (record === dragged) return;
            // 锁定条不参与让位
            if (record[lockField]) return;
            if (recordTimeRange(record, sf, ef).start < targetRange.start) return;
            const r = recordTimeRange(record, sf, ef);
            const node = gantt.scenegraph.taskBar.getTaskBarNodeByIndex(row, j) as BarNode | null;
            if (!node) return;
            const origX = node.attribute.x ?? 0;
            const slot = placeAvoidingLocked(cursorMs, r.end - r.start, lockedRanges);
            node.setAttribute('x', gantt.getXByTime(slot.start));
            shifted.push({
                node,
                origX,
                record,
                oldStart: r.start,
                oldEnd: r.end,
                newStart: slot.start,
                newEnd: slot.end,
            });
            cursorMs = exclusiveAfter(slot.end);
        });
        preview = {
            hoveredStart: insertionStart,
            durMs,
            shiftMs: 0,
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
