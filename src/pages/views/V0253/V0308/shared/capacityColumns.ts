import type {AppColumnDef, GridTableCellStyle, GridTableCellStyleInfo} from '@/components/grid-table';
import type {Translate} from '@/i18n';
import type {CapacityMachineGroup} from '@/services/planLoadCapacity';
import {normalizeCapacityGroup} from '@/services/planLoadCapacity';
import {formatPercent, now, rateToPercent, toDayjs, toNumberOrNull} from '@/utils';

const WEEK_WIDTH = 92;
const DATE_WIDTH = 112;
const MACHINE_COLUMN_WIDTH = 76;
const ERROR_COLUMN_WIDTH = 82;
const ZERO_STYLE = {bgColor: '#e0e0e0'};

export type CapacityColumnOptions = {
    groupTitle: string;
    captionMode: 'weaving' | 'sewing';
    hasActualCapacity: boolean;
    /**
     * 开头生效的实际产能（group → `24h * 7台 * 85%`）。
     * 有值时机型列头直接显示它，替代机型表上的默认配置；开头也就不再单列「实际产能」行。
     */
    actualCapacityHeaders?: Record<string, string>;
};

function isPastWeek(record: Record<string, unknown>): boolean {
    const end = toDayjs(record.WeekEndDate);
    return Boolean(end && end.isBefore(now(), 'day'));
}

function formatHours(value: unknown, digits = 2): string {
    const number = toNumberOrNull(value);
    if (number === null || number === 0) return '';
    return number.toFixed(digits);
}

function formatRatio(value: unknown, hiddenInPastWeek: boolean): string {
    const number = toNumberOrNull(value);
    if (number === null || number === 0) return '';
    if (hiddenInPastWeek) return '';
    return formatPercent(rateToPercent(number), {digits: 1});
}

function machineCaption(
    machine: CapacityMachineGroup,
    mode: 'weaving' | 'sewing',
    actualText?: string,
): string {
    const detail = actualText ?? (mode === 'sewing'
        ? `${machine.Item}h * ${machine.ItemCount}人[${machine.Rate}组]`
        : `${machine.Item}h * ${machine.ItemCount}台 * ${formatPercent(rateToPercent(machine.Rate), {digits: 0})}`);
    return `${machine.RawGroup} (${detail})`;
}

function actualCapacityValue(record: Record<string, unknown>, field: string): string | undefined {
    const map = record.ActualCapacity;
    if (!map || typeof map !== 'object') return undefined;
    const prefix = field.slice(0, -1);
    const value = (map as Record<string, unknown>)[prefix];
    return value === undefined ? undefined : String(value);
}

function machineLeaf(
    field: string,
    title: string,
    kind: 'hours' | 'ratio' | 'diff',
    showRate: boolean,
): AppColumnDef {
    const format = (record: Record<string, unknown>): string => {
        const actual = actualCapacityValue(record, field);
        if (actual !== undefined) return actual;
        const value = record[field];
        if (kind === 'ratio') return formatRatio(value, isPastWeek(record));
        if (kind === 'diff') {
            if (isPastWeek(record)) return '';
            return formatHours(value, 1);
        }
        if (showRate) return formatRatio(value, false);
        return formatHours(value, 2);
    };
    return {
        field,
        title,
        titleIsLocalized: true,
        width: MACHINE_COLUMN_WIDTH,
        dataType: 'double',
        precision: kind === 'diff' ? 1 : 2,
        filterType: 'number',
        headerAlign: 'center',
        fieldFormat: format,
        ...(field.endsWith('Z') ? {style: ZERO_STYLE} : {}),
    };
}

export function buildCapacityColumns(
    machines: CapacityMachineGroup[],
    showRate: boolean,
    t: Translate,
    options: CapacityColumnOptions,
): AppColumnDef[] {
    const base: AppColumnDef[] = [
        {
            field: 'WeekName',
            title: t('周'),
            titleIsLocalized: true,
            width: WEEK_WIDTH,
            dataType: 'text',
            filterType: 'text',
            sortable: true,
            headerAlign: 'center',
        },
        {
            field: 'WeekStartDate',
            title: t('开始日期'),
            titleIsLocalized: true,
            width: DATE_WIDTH,
            dataType: 'date',
            filterType: 'date',
            sortable: true,
            headerAlign: 'center',
        },
        {
            field: 'WeekEndDate',
            title: t('结束日期'),
            titleIsLocalized: true,
            width: DATE_WIDTH,
            dataType: 'date',
            filterType: 'date',
            sortable: true,
            headerAlign: 'center',
        },
    ];

    const machineGroups: AppColumnDef[] = machines.map((machine) => ({
        title: machineCaption(machine, options.captionMode, options.actualCapacityHeaders?.[machine.Group]),
        titleIsLocalized: true,
        headerAlign: 'center',
        children: [
            machineLeaf(`${machine.Group}Z`, t('正式'), 'hours', showRate),
            machineLeaf(`${machine.Group}Y`, t('预排'), 'hours', showRate),
            machineLeaf(`${machine.Group}A`, t('全部'), 'hours', showRate),
            machineLeaf(`${machine.Group}R`, t('比率'), 'ratio', showRate),
            machineLeaf(`${machine.Group}L`, t('差异'), 'diff', showRate),
        ],
    }));

    const machineSection: AppColumnDef[] = machineGroups.length > 0
        ? [{
            title: options.groupTitle,
            titleIsLocalized: true,
            headerAlign: 'center',
            children: machineGroups,
        }]
        : [];

    return [
        ...base,
        ...machineSection,
        {
            title: t('异常'),
            titleIsLocalized: true,
            headerAlign: 'center',
            children: [
                {
                    field: 'ErrY',
                    title: t('预排'),
                    titleIsLocalized: true,
                    width: ERROR_COLUMN_WIDTH,
                    dataType: 'double',
                    precision: 1,
                    filterType: 'number',
                    headerAlign: 'center',
                    fieldFormat: (record) => formatHours(record.ErrY, 1),
                },
                {
                    field: 'ErrZ',
                    title: t('正式'),
                    titleIsLocalized: true,
                    width: ERROR_COLUMN_WIDTH,
                    dataType: 'double',
                    precision: 1,
                    filterType: 'number',
                    headerAlign: 'center',
                    fieldFormat: (record) => formatHours(record.ErrZ, 1),
                },
            ],
        },
    ];
}

function machineField(field: string, machines: CapacityMachineGroup[]): {
    machine: CapacityMachineGroup;
    suffix: 'Z' | 'Y' | 'A' | 'R' | 'L';
} | null {
    const suffix = field.slice(-1);
    if (!['Z', 'Y', 'A', 'R', 'L'].includes(suffix)) return null;
    const group = field.slice(0, -1);
    const machine = machines.find((item) => item.Group === group);
    if (!machine) return null;
    return {machine, suffix: suffix as 'Z' | 'Y' | 'A' | 'R' | 'L'};
}

export function capacityCellStyle(
    info: GridTableCellStyleInfo,
    machines: CapacityMachineGroup[],
    outsourceKeys: Set<string>,
): GridTableCellStyle | undefined {
    if (info.isSummaryRow || info.isGroupRow || !info.record) return undefined;
    const record = info.record;
    if (record.IsActualCapacity) {
        return {backgroundColor: '#87ceeb', align: 'center'};
    }
    const past = isPastWeek(record);
    const dynamic = machineField(info.field, machines);
    if (dynamic) {
        if (past) {
            if (dynamic.suffix === 'R' || dynamic.suffix === 'L') return undefined;
            return {textColor: '#cf1322'};
        }
        if (dynamic.suffix === 'R') {
            const ratio = toNumberOrNull(record[info.field]);
            if (ratio === null) return undefined;
            if (ratio > 1) return {textColor: '#cf1322'};
            if (ratio < 0.8) return {textColor: '#389e0d'};
            return undefined;
        }
        if (dynamic.suffix === 'Y' || dynamic.suffix === 'Z') {
            const projectType = dynamic.suffix === 'Y' ? 2 : 1;
            const key = `${String(record.WeekName ?? '')}_${projectType}_${normalizeCapacityGroup(dynamic.machine.Group)}`;
            if (outsourceKeys.has(key)) return {backgroundColor: '#ffff00'};
        }
        return undefined;
    }
    if (past && (info.field === 'ErrY' || info.field === 'ErrZ')) {
        return {textColor: '#cf1322'};
    }
    return undefined;
}
