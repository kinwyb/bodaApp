/**
 * 甘特图浮层：悬停详情卡 + 右键菜单。
 * 与主画布解耦，只负责按给定坐标/内容渲染；关闭与动作回执由 GanttChart 处理。
 */
import { Dropdown } from 'antd';
import type { MenuProps } from 'antd';
import type { ReactNode } from 'react';
import type { GanttMenuItem } from './types';
import { GANTT_TOOLTIP_MAX_WIDTH } from './theme';

export type GanttTooltipProps = {
    x: number;
    y: number;
    children: ReactNode;
};

export function GanttTooltip({ x, y, children }: GanttTooltipProps) {
    return (
        <div
            style={{
                position: 'fixed',
                left: x,
                top: y,
                zIndex: 1000,
                pointerEvents: 'none',
                maxWidth: `min(${GANTT_TOOLTIP_MAX_WIDTH}px, calc(100vw - 16px))`,
                boxSizing: 'border-box',
                padding: '8px 12px',
                background: '#fff',
                border: '1px solid #f0f0f0',
                borderRadius: 8,
                boxShadow: '0 6px 16px rgba(0,0,0,0.08)',
                fontSize: 12,
                lineHeight: '20px',
            }}
        >
            {children}
        </div>
    );
}

function toAntdItems(items: GanttMenuItem[]): MenuProps['items'] {
    return items.flatMap((item) => [
        ...(item.dividerBefore ? [{ type: 'divider' as const }] : []),
        {
            key: item.key,
            label: item.label,
            icon: item.icon,
            disabled: item.disabled,
            danger: item.danger,
        },
    ]);
}

export type GanttContextMenuProps = {
    x: number;
    y: number;
    items: GanttMenuItem[];
    onSelect: (key: string) => void;
    onClose: () => void;
};

export function GanttContextMenu({ x, y, items, onSelect, onClose }: GanttContextMenuProps) {
    return (
        <Dropdown
            open
            trigger={[]}
            menu={{ items: toAntdItems(items), onClick: ({ key }) => onSelect(String(key)) }}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <span
                style={{
                    position: 'fixed',
                    left: x,
                    top: y,
                    width: 1,
                    height: 1,
                    pointerEvents: 'none',
                }}
            />
        </Dropdown>
    );
}
