import React, { useMemo } from 'react';
import { DatePicker } from 'antd';
import type { Dayjs } from 'dayjs';
import { now } from '@/utils';
import { usePageI18n } from '@/i18n/context';

export type DateRangePickerProps = React.ComponentProps<typeof DatePicker.RangePicker>;

type DateRangePreset = {
    label: React.ReactNode;
    value: [Dayjs, Dayjs];
};

/**
 * 查询条件里的日期区间统一用它。
 *
 * 默认带常用快捷区间（今天 / 昨天 / 近 7 天 / 近 30 天 / 本月），省掉「同一天要点两次」；
 * 各页面不用再各写一份 presets，确有需要时传 `presets` 覆盖。
 */
export const DateRangePicker: React.FC<DateRangePickerProps> = ({presets, popupClassName, ...rest}) => {
    const {t} = usePageI18n();
    const defaultPresets = useMemo<DateRangePreset[]>(() => {
        const today = now();
        const yesterday = today.subtract(1, 'day');
        return [
            {label: t('今天'), value: [today, today]},
            {label: t('昨天'), value: [yesterday, yesterday]},
            {label: t('近7天'), value: [today.subtract(6, 'day'), today]},
            {label: t('近30天'), value: [today.subtract(29, 'day'), today]},
            {label: t('本月'), value: [today.startOf('month'), today.endOf('month')]},
        ];
    }, [t]);

    // RangePicker 默认不显示底部「今天」；选完开始日期后点它可免翻页，把当前正在选的那一端直接定为今天
    return (
        <DatePicker.RangePicker
            {...rest}
            showNow={rest.showNow ?? true}
            presets={presets ?? defaultPresets}
            popupClassName={['app-date-range-picker-popup', popupClassName].filter(Boolean).join(' ')}
        />
    );
};
