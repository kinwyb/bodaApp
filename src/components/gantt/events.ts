/**
 * 事件绑定：把 Gantt 原生事件统一转成对外回调。
 * 约定：
 * - click / resize / move 回传原始业务记录 + groupKey，页面按记录主键落库；
 * - 移动与改期去重：移动伴随的 change_date_range 延后一个微任务，若同 tick 收到 move_end 则取消；
 * - insertShift 生效时，move_end 按预览目标提交（插入到目标条之前 + 让位条后移）；
 * - 跨组始终以鼠标所在行的资源键为准（底层 newRowIndex 在空行/跨组时不可靠）。
 */
import dayjs from 'dayjs';
import type { Gantt } from '@visactor/vtable-gantt';
import type { RefObject } from 'react';
import type { GanttBarInfo, GanttChartProps, GanttMenuItem } from './types';
import type { BuiltRef } from './options-shared';
import type { Insertion } from './drag';
import { recordTimeRange } from './records';

type TooltipState = { x: number; y: number; record: Record<string, unknown> };
type MenuState = {
    x: number;
    y: number;
    info: GanttBarInfo;
    items: GanttMenuItem[];
};

export type GanttEventsDeps = {
    propsRef: RefObject<GanttChartProps>;
    builtRef: RefObject<BuiltRef>;
    pendingResizeRef: RefObject<GanttBarInfo | null>;
    insertion: Insertion;
    setTooltip: (value: TooltipState | null) => void;
    setMenu: (value: MenuState | null) => void;
};

function firstSub(value: number | number[] | undefined): number | undefined {
    return Array.isArray(value) ? value[0] : value;
}

export function bindGanttEvents(gantt: Gantt, deps: GanttEventsDeps): void {
    const { propsRef, builtRef, pendingResizeRef, insertion, setTooltip, setMenu } = deps;

    // 开始拖拽就关闭悬停详情卡，避免拖动时弹窗挡住视野
    gantt.canvas.addEventListener('pointerdown', () => setTooltip(null));

    const toInfo = (args: {
        index: number;
        sub_task_index?: number | number[];
        record: unknown;
    }): GanttBarInfo => {
        const p = propsRef.current;
        const record = (args.record ?? {}) as Record<string, unknown>;
        return {
            record,
            index: args.index,
            subIndex: firstSub(args.sub_task_index),
            startDate: dayjs(record[p.startField ?? 'StartDate'] as string).toDate(),
            endDate: dayjs(record[p.endField ?? 'EndDate'] as string).toDate(),
            groupKey: p.groupField
                ? (record[p.groupField] as string | number | undefined)
                : undefined,
        };
    };
    const groupKeyOfRow = (rowIndex: number) => {
        const p = propsRef.current;
        return p.groupField
            ? (builtRef.current.records[rowIndex]?.[p.groupField] as
                  | string
                  | number
                  | undefined)
            : undefined;
    };

    gantt.on('click_task_bar', (args) => propsRef.current.onBarClick?.(toInfo(args)));
    gantt.on('mouseenter_task_bar', (args) => {
        // 拖拽过程中不弹详情卡
        if (propsRef.current.tooltip === false || gantt.stateManager.moveTaskBar.moving) return;
        const event = args.event as MouseEvent;
        setTooltip({
            x: Math.min(event.clientX + 14, window.innerWidth - 340),
            y: event.clientY + 14,
            record: (args.record ?? {}) as Record<string, unknown>,
        });
    });
    gantt.on('mouseleave_task_bar', () => setTooltip(null));
    gantt.on('contextmenu_task_bar', (args) => {
        const contextMenu = propsRef.current.contextMenu;
        if (!contextMenu) return;
        const info = toInfo(args);
        const items = contextMenu(info.record, info);
        if (!items?.length) return;
        const event = args.event as MouseEvent;
        setTooltip(null);
        setMenu({ x: event.clientX, y: event.clientY, info, items });
    });
    gantt.on('change_date_range', (args) => {
        if (!propsRef.current.onBarResize) return;
        const info = {
            ...toInfo(args),
            startDate: dayjs(args.startDate).toDate(),
            endDate: dayjs(args.endDate).toDate(),
            oldStartDate: dayjs(args.oldStartDate).toDate(),
            oldEndDate: dayjs(args.oldEndDate).toDate(),
        };
        pendingResizeRef.current = info;
        queueMicrotask(() => {
            if (pendingResizeRef.current !== info) return;
            pendingResizeRef.current = null;
            propsRef.current.onBarResize?.(info);
        });
    });
    gantt.on('move_end_task_bar', (args) => {
        pendingResizeRef.current = null;
        const p = propsRef.current;
        const moment = (d: Date | string) => dayjs(d).format('YYYY-MM-DD HH:mm:ss');
        const sameGroup = (a?: string | number, b?: string | number) => String(a) === String(b);
        const oldStart = dayjs(args.oldStartDate).toDate();
        const oldEnd = dayjs(args.oldEndDate).toDate();
        // 只有“当前确实悬停在目标条上”才走插入让位；空白落点忽略历史预览
        const pv = insertion.isHovering() ? insertion.peek() : null;
        if (pv && p.insertShift) {
            insertion.consume();
            if (!p.onBarMove) return;
            const sf = p.startField ?? 'StartDate';
            const ef = p.endField ?? 'EndDate';
            const startDate = new Date(pv.hoveredStart);
            const endDate = new Date(pv.hoveredStart + pv.durMs);
            const fromGroupKey = groupKeyOfRow(args.oldRowIndex);
            const toGroupKey = pv.groupKey ?? insertion.groupKeyAtPointer() ?? groupKeyOfRow(args.newRowIndex);
            const shifted = pv.shifted.map((s) => {
                    const r = recordTimeRange(s.record, sf, ef);
                    return {
                        record: s.record,
                        oldStartDate: new Date(r.start),
                        oldEndDate: new Date(r.end),
                        startDate: new Date(r.start + pv.shiftMs),
                        endDate: new Date(r.end + pv.shiftMs),
                    };
                });
            // 回到原位（组别与起止都没变、也没有让位条）不触发更新
            if (
                shifted.length === 0 &&
                sameGroup(fromGroupKey, toGroupKey) &&
                moment(startDate) === moment(oldStart) &&
                moment(endDate) === moment(oldEnd)
            ) {
                return;
            }
            p.onBarMove({
                ...toInfo(args),
                startDate,
                endDate,
                oldStartDate: oldStart,
                oldEndDate: oldEnd,
                fromGroupKey,
                toGroupKey,
                shifted,
            });
            return;
        }
        if (!p.onBarMove) return;
        const startDate = dayjs(args.startDate).toDate();
        const durMs =
            dayjs(args.oldEndDate).valueOf() - dayjs(args.oldStartDate).valueOf();
        const endDate = new Date(startDate.getTime() + durMs);
        // 空白落点：不做预览，松手时把该行后续条按需顺延（扣掉已有空档，不产生重叠）
        let shifted: NonNullable<import('./types').GanttBarMoveInfo['shifted']> | undefined;
        const rowIndex = insertion.rowIndexAtPointer();
        const parent = rowIndex >= 0 ? builtRef.current.records[rowIndex] : undefined;
        if (p.insertShift && parent) {
            const sf = p.startField ?? 'StartDate';
            const ef = p.endField ?? 'EndDate';
            const dragged = toInfo(args).record;
            let cursor = endDate.getTime() + 1;
            shifted = [];
            (parent.children as Record<string, unknown>[])
                .filter((c) => c !== dragged)
                .map((c) => ({ c, r: recordTimeRange(c, sf, ef) }))
                .filter(({ r }) => r.start >= startDate.getTime())
                .sort((a, b) => a.r.start - b.r.start)
                .forEach(({ c, r }) => {
                    const nextStart = Math.max(r.start, cursor);
                    const nextEnd = nextStart + (r.end - r.start);
                    cursor = nextEnd + 1;
                    if (nextStart !== r.start) {
                        shifted!.push({
                            record: c,
                            oldStartDate: new Date(r.start),
                            oldEndDate: new Date(r.end),
                            startDate: new Date(nextStart),
                            endDate: new Date(nextEnd),
                        });
                    }
                });
        }
        const fromGroupKey = groupKeyOfRow(args.oldRowIndex);
        const toGroupKey = insertion.groupKeyAtPointer() ?? groupKeyOfRow(args.newRowIndex);
        // 回到原位（组别与起止都没变、也没有让位条）不触发更新
        if (
            !shifted?.length &&
            sameGroup(fromGroupKey, toGroupKey) &&
            moment(startDate) === moment(oldStart) &&
            moment(endDate) === moment(oldEnd)
        ) {
            return;
        }
        p.onBarMove({
            ...toInfo(args),
            startDate,
            endDate,
            oldStartDate: oldStart,
            oldEndDate: oldEnd,
            fromGroupKey,
            toGroupKey,
            ...(shifted?.length ? { shifted } : {}),
        });
    });
    gantt.on('progress_update', (args) => {
        propsRef.current.onProgressChange?.({
            ...toInfo(args),
            progress: args.progress,
            oldProgress: args.oldProgress,
        });
    });
    gantt.on('scroll', () => {
        setTooltip(null);
        setMenu(null);
    });
}
