/**
 * 时间轴视图档位：时 / 日 / 周 / 月 / 年。
 * 对应旧页面「选择视图」的 时间轴 / 月 / 年，时 / 周档是补出来的常用档。
 * 每档给出双层刻度（上层粗粒度 + 下层细粒度）、默认列宽与缩放范围。
 * 下层刻度的文字约定：日档带周几、周档带起止日期、时档带小时。
 */
import type { AppLocale } from '@/i18n';
import type { GanttScale, GanttScalePreset } from './types';

const TOP_STYLE = { fontSize: 12, fontWeight: 'bold', color: '#1f1f1f', textAlign: 'center' as const };
const BOTTOM_STYLE = { fontSize: 12, color: '#1f1f1f', textAlign: 'center' as const };

const FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function formatter(
    locale: AppLocale,
    kind: string,
    options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
    const key = `${locale}:${kind}`;
    let value = FORMATTERS.get(key);
    if (!value) {
        value = new Intl.DateTimeFormat(locale, options);
        FORMATTERS.set(key, value);
    }
    return value;
}

function monthYear(date: Date, locale: AppLocale): string {
    return formatter(locale, 'monthYear', {year: 'numeric', month: 'short'}).format(date);
}

function year(date: Date, locale: AppLocale): string {
    return formatter(locale, 'year', {year: 'numeric'}).format(date);
}

function month(date: Date, locale: AppLocale): string {
    return formatter(locale, 'month', {month: 'short'}).format(date);
}

function weekday(date: Date, locale: AppLocale): string {
    return formatter(locale, 'weekday', {weekday: 'short'}).format(date);
}

function monthDay(date: Date, locale: AppLocale): string {
    return formatter(locale, 'monthDay', {month: 'numeric', day: 'numeric'}).format(date);
}

export function getScalePreset(scale: GanttScale, locale: AppLocale): GanttScalePreset {
    if (scale === 'hour') {
        return {
            colWidth: 36,
            zoomRange: [12, 120],
            gridUnit: 'hour',
            scales: [
                {
                    unit: 'day',
                    step: 1,
                    rowHeight: 24,
                    style: TOP_STYLE,
                    format: ({startDate}) => `${monthDay(startDate, locale)} ${weekday(startDate, locale)}`,
                },
                {
                    unit: 'hour',
                    step: 1,
                    rowHeight: 28,
                    style: BOTTOM_STYLE,
                    format: ({dateIndex}) => `${dateIndex}:00`,
                },
            ],
        };
    }
    if (scale === 'day') {
        return {
            colWidth: 52,
            zoomRange: [30, 160],
            gridUnit: 'day',
            scales: [
                {
                    unit: 'month',
                    step: 1,
                    rowHeight: 24,
                    style: TOP_STYLE,
                    format: ({startDate}) => monthYear(startDate, locale),
                },
                {
                    unit: 'day',
                    step: 1,
                    rowHeight: 28,
                    style: BOTTOM_STYLE,
                    format: ({dateIndex, startDate}) => `${dateIndex} ${weekday(startDate, locale)}`,
                },
            ],
        };
    }
    if (scale === 'week') {
        return {
            colWidth: 160,
            zoomRange: [80, 320],
            gridUnit: 'week',
            scales: [
                {
                    unit: 'month',
                    step: 1,
                    rowHeight: 24,
                    style: TOP_STYLE,
                    format: ({startDate}) => monthYear(startDate, locale),
                },
                {
                    unit: 'week',
                    step: 1,
                    startOfWeek: 'monday',
                    rowHeight: 28,
                    style: BOTTOM_STYLE,
                    format: ({startDate, endDate}) =>
                        `${monthDay(startDate, locale)}-${monthDay(endDate, locale)}`,
                },
            ],
        };
    }
    if (scale === 'month') {
        return {
            colWidth: 160,
            zoomRange: [80, 320],
            gridUnit: 'month',
            scales: [
                {
                    unit: 'year',
                    step: 1,
                    rowHeight: 24,
                    style: TOP_STYLE,
                    format: ({startDate}) => year(startDate, locale),
                },
                {
                    unit: 'month',
                    step: 1,
                    rowHeight: 28,
                    style: BOTTOM_STYLE,
                    format: ({startDate}) => month(startDate, locale),
                },
            ],
        };
    }
    return {
        colWidth: 200,
        zoomRange: [100, 400],
        gridUnit: 'quarter',
        scales: [
            {
                unit: 'year',
                step: 1,
                rowHeight: 24,
                style: TOP_STYLE,
                format: ({startDate}) => year(startDate, locale),
            },
            {
                unit: 'quarter',
                step: 1,
                rowHeight: 28,
                style: BOTTOM_STYLE,
                format: ({startDate}) => `Q${Math.floor(startDate.getMonth() / 3) + 1}`,
            },
        ],
    };
}

export const SCALE_OPTIONS: { label: string; value: GanttScale }[] = [
    {label: '时', value: 'hour'},
    {label: '日', value: 'day'},
    {label: '周', value: 'week'},
    {label: '月', value: 'month'},
    {label: '年', value: 'year'},
];
