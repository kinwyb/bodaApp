/**
 * 甘特图控件统一入口。
 *
 * 与 grid-table 的约定一致：这里只导出组件与类型（Fast Refresh 边界要求），
 * 纯函数（归组 / 刻度预设等）从子路径导入：
 *
 * ```ts
 * import { buildGanttRecords } from '@/components/gantt/records';
 * import { getScalePreset } from '@/components/gantt/scales';
 * ```
 */
export { GanttChart } from './GanttChart';

export type {
    GanttBarInfo,
    GanttBarMoveInfo,
    GanttBarResizeInfo,
    GanttChartApi,
    GanttChartProps,
    GanttGroup,
    GanttLink,
    GanttMenuItem,
    GanttProgressChangeInfo,
    GanttScale,
    GanttShiftedBar,
    GanttTimeColumn,
} from './types';
