/**
 * 时间轴视图档位：时 / 日 / 周 / 月 / 年。
 * 对应旧页面「选择视图」的 时间轴 / 月 / 年，时 / 周档是补出来的常用档。
 * 每档给出双层刻度（上层粗粒度 + 下层细粒度）、默认列宽与缩放范围。
 * 下层刻度的文字约定：日档带周几、周档带起止日期、时档带小时。
 */
import dayjs from 'dayjs';
import type { GanttScale, GanttScalePreset } from './types';

const TOP_STYLE = { fontSize: 12, fontWeight: 'bold', color: '#1f1f1f', textAlign: 'center' as const };
const BOTTOM_STYLE = { fontSize: 12, color: '#1f1f1f', textAlign: 'center' as const };

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export const SCALE_PRESETS: Record<GanttScale, GanttScalePreset> = {
    hour: {
        colWidth: 36,
        zoomRange: [12, 120],
        gridUnit: 'hour',
        scales: [
            {
                unit: 'day',
                step: 1,
                rowHeight: 24,
                style: TOP_STYLE,
                format: ({ startDate }) =>
                    `${dayjs(startDate).format('M/D')} ${WEEKDAYS[startDate.getDay()]}`,
            },
            {
                unit: 'hour',
                step: 1,
                rowHeight: 28,
                style: BOTTOM_STYLE,
                format: ({ dateIndex }) => `${dateIndex}:00`,
            },
        ],
    },
    day: {
        colWidth: 52,
        zoomRange: [30, 160],
        gridUnit: 'day',
        scales: [
            {
                unit: 'month',
                step: 1,
                rowHeight: 24,
                style: TOP_STYLE,
                format: ({ startDate }) => dayjs(startDate).format('YYYY年M月'),
            },
            {
                unit: 'day',
                step: 1,
                rowHeight: 28,
                style: BOTTOM_STYLE,
                format: ({ dateIndex, startDate }) =>
                    `${dateIndex} ${WEEKDAYS[startDate.getDay()]}`,
            },
        ],
    },
    week: {
        colWidth: 160,
        zoomRange: [80, 320],
        gridUnit: 'week',
        scales: [
            {
                unit: 'month',
                step: 1,
                rowHeight: 24,
                style: TOP_STYLE,
                format: ({ startDate }) => dayjs(startDate).format('YYYY年M月'),
            },
            {
                unit: 'week',
                step: 1,
                startOfWeek: 'monday',
                rowHeight: 28,
                style: BOTTOM_STYLE,
                format: ({ startDate, endDate }) =>
                    `${dayjs(startDate).format('M/D')}-${dayjs(endDate).format('M/D')}`,
            },
        ],
    },
    month: {
        colWidth: 160,
        zoomRange: [80, 320],
        gridUnit: 'month',
        scales: [
            {
                unit: 'year',
                step: 1,
                rowHeight: 24,
                style: TOP_STYLE,
                format: ({ startDate }) => dayjs(startDate).format('YYYY年'),
            },
            {
                unit: 'month',
                step: 1,
                rowHeight: 28,
                style: BOTTOM_STYLE,
                format: ({ dateIndex }) => `${dateIndex}月`,
            },
        ],
    },
    year: {
        colWidth: 200,
        zoomRange: [100, 400],
        gridUnit: 'quarter',
        scales: [
            {
                unit: 'year',
                step: 1,
                rowHeight: 24,
                style: TOP_STYLE,
                format: ({ startDate }) => dayjs(startDate).format('YYYY年'),
            },
            {
                unit: 'quarter',
                step: 1,
                rowHeight: 28,
                style: BOTTOM_STYLE,
                format: ({ startDate }) => `Q${Math.floor(startDate.getMonth() / 3) + 1}`,
            },
        ],
    },
};

export const SCALE_OPTIONS: { label: string; value: GanttScale }[] = [
    { label: '时', value: 'hour' },
    { label: '日', value: 'day' },
    { label: '周', value: 'week' },
    { label: '月', value: 'month' },
    { label: '年', value: 'year' },
];
