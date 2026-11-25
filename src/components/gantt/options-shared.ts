/** 配置/事件/拖拽共享的内部类型（避免环引用） */
import type { BuiltGanttRecords } from './records';

export type BuiltRef = BuiltGanttRecords & {
    range: { minDate: string; maxDate: string };
};
