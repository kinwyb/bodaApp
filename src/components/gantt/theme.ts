/**
 * 甘特图视觉常量：与 grid-table 主题同一套观感（#fafafa 表头 / #f0f0f0 分隔线 /
 * #1677ff 主色），任务条默认色板按资源行循环 —— 对应旧页面 PrepareResourceColorSchemas
 * 的资源色卡思路，色值换成 antd 预设色。
 */
import dayjs from 'dayjs';
import type {TYPES} from '@visactor/vtable-gantt';

export const GANTT_PALETTE = [
    '#1677ff',
    '#52c41a',
    '#fa8c16',
    '#13c2c2',
    '#722ed1',
    '#eb2f96',
    '#faad14',
    '#2f54eb',
    '#a0d911',
    '#f5222d',
];

/** 悬停详情卡的最大宽度；事件定位与浮层样式共用，避免加宽后从视口右侧溢出 */
export const GANTT_TOOLTIP_MAX_WIDTH = 420;

export function defaultBarColor(groupIndex: number): string {
    const count = GANTT_PALETTE.length;
    return GANTT_PALETTE[((groupIndex % count) + count) % count];
}

/** 今天标记线：红色竖线 + 红底白字「今天」，初始滚动定位到它 */
export function todayMarkLine(label = '今天'): TYPES.IMarkLine {
    return {
        date: dayjs().format('YYYY-MM-DD'),
        content: label,
        contentStyle: {
            color: '#ffffff',
            backgroundColor: '#ff4d4f',
            fontSize: 10,
            lineHeight: 16,
            cornerRadius: 2,
        },
        style: {lineColor: '#ff4d4f', lineWidth: 1},
        position: 'middle',
        scrollToMarkLine: true,
    };
}

/** 网格 / 边框 / 滚动条：与 GridTable 的浅色主题一致 */
export const GRID_STYLE = {
    backgroundColor: '#ffffff',
    weekendBackgroundColor: '#fafafa',
    verticalLine: {lineColor: '#f0f0f0', lineWidth: 1},
    horizontalLine: {lineColor: '#f0f0f0', lineWidth: 1},
};

export const FRAME_STYLE = {
    outerFrameStyle: {borderColor: '#e8e8e8', borderLineWidth: 1},
    verticalSplitLine: {lineColor: '#e8e8e8', lineWidth: 1},
    verticalSplitLineMoveable: true,
    verticalSplitLineHighlight: {lineColor: '#1677ff', lineWidth: 2},
    horizontalSplitLine: {lineColor: '#e8e8e8', lineWidth: 1},
};

export const TIMELINE_HEADER_STYLE = {
    backgroundColor: '#fafafa',
    verticalLine: {lineColor: '#e8e8e8', lineWidth: 1},
    horizontalLine: {lineColor: '#e8e8e8', lineWidth: 1},
};
