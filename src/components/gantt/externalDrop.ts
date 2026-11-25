/**
 * 外部拖入（表格行 → 甘特图）落点解析：独立工具，不挂在组件实例上。
 * 用法：
 *   const gantt = ref.current?.getGantt();
 *   const point = resolveExternalDrop(gantt, event, { groupField: 'WorkLineID', days: 3 });
 *   point -> { startDate, endDate, groupKey, rowIndex, ghost }
 */
import dayjs from 'dayjs';
import type { Gantt } from '@visactor/vtable-gantt';

export type GanttExternalDropPoint = {
    /** 对齐到时间列后的开始时间 */
    startDate: Date;
    /** 按 days 计算出的结束时间（含当天，末秒 59） */
    endDate: Date;
    /** 落点所在资源行的分组键 */
    groupKey?: string | number;
    /** 落点所在顶层行下标 */
    rowIndex: number;
    /** 虚线预览槽位置（相对甘特画布容器左上角）；行无效时为 null */
    ghost: { left: number; top: number; width: number } | null;
};

export function resolveExternalDrop(
    gantt: Gantt | null | undefined,
    event: { clientX: number; clientY: number },
    options: { groupField?: string; days?: number } = {},
): GanttExternalDropPoint | null {
    const table = gantt?.taskListTableInstance;
    if (!gantt || !table) return null;
    const { groupField, days = 1 } = options;
    const canvasRect = gantt.canvas.getBoundingClientRect();
    const sceneX = event.clientX - canvasRect.left - gantt.tableX + gantt.scrollLeft;
    const range = gantt.getDateRangeByIndex(gantt.getDateIndexByX(sceneX));
    const start = range.startDate;
    const end = dayjs(start).add(days, 'day').subtract(1, 'second').toDate();
    const hit = table.getTargetRowAt(
        event.clientY - canvasRect.top + gantt.stateManager.scroll.verticalBarPos,
    );
    const rowIndex = hit ? hit.row - table.columnHeaderLevelCount : -1;
    const groupKey =
        rowIndex >= 0 && groupField
            ? (gantt.records[rowIndex]?.[groupField] as string | number | undefined)
            : undefined;
    const width = gantt.getXByTime(end.getTime()) - gantt.getXByTime(start.getTime());
    const hostRect = gantt.container.getBoundingClientRect();
    return {
        startDate: new Date(start),
        endDate: end,
        groupKey,
        rowIndex,
        ghost:
            rowIndex >= 0
                ? {
                      left: event.clientX - hostRect.left,
                      top: event.clientY - hostRect.top - 14,
                      width: Math.max(40, width),
                  }
                : null,
    };
}
