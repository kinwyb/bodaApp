/** 甘特图顶部工具条：视图档位 + 缩放 + 今天 + 页面追加区。纯展示，状态由 GanttChart 管。 */
import { Button, Segmented, Slider } from 'antd';
import { AimOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n/context';
import { getScalePreset, SCALE_OPTIONS } from './scales';
import type { GanttScale } from './types';

export type GanttToolbarProps = {
    scale: GanttScale;
    colWidth: number;
    zoomable: boolean;
    extra?: ReactNode;
    onScaleChange: (scale: GanttScale) => void;
    onColWidthChange: (width: number) => void;
    onToday: () => void;
};

export function GanttToolbar({
    scale,
    colWidth,
    zoomable,
    extra,
    onScaleChange,
    onColWidthChange,
    onToday,
}: GanttToolbarProps) {
    const { locale, t } = useI18n();
    const zoomRange = getScalePreset(scale, locale).zoomRange;
    const scaleOptions = SCALE_OPTIONS.map((option) => ({
        ...option,
        label: t(option.label),
    }));
    return (
        <div
            style={{
                flex: '0 0 auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 12,
                padding: '6px 8px',
                borderTop: '1px solid #f0f0f0',
                background: '#ffffff',
            }}
        >
            <Segmented
                size="small"
                value={scale}
                options={scaleOptions}
                onChange={(value) => onScaleChange(value as GanttScale)}
            />
            {zoomable ? (
                <Slider
                    style={{ width: 120, margin: 0 }}
                    min={zoomRange[0]}
                    max={zoomRange[1]}
                    value={colWidth}
                    tooltip={{ open: false }}
                    onChange={(value) => onColWidthChange(value)}
                />
            ) : null}
            <Button size="small" icon={<AimOutlined />} onClick={onToday}>
                {t('今天')}
            </Button>
            {extra}
        </div>
    );
}
