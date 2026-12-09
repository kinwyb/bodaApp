import type {AppColumnDef, GridTableCellStyle, GridTableCellStyleInfo} from '@/components/grid-table';
import type {Translate} from '@/i18n';
import type {PlanLoadMachineGroup} from '@/services/planLoad';
import {formatPercent, now, rateToPercent, toDayjs, toNumberOrNull} from '@/utils';

const WEEK_WIDTH = 92;
const DATE_WIDTH = 112;
const MACHINE_COLUMN_WIDTH = 76;
const ERROR_COLUMN_WIDTH = 82;

const CENTER = {textAlign: 'center' as const};
const ZERO_STYLE = {bgColor: '#e0e0e0'};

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

function machineCaption(machine: PlanLoadMachineGroup): string {
    return `${machine.RawGroup} (${machine.Item}h * ${machine.ItemCount}台 * ${formatPercent(rateToPercent(machine.Rate), {digits: 0})})`;
}

function machineLeaf(
    field: string,
    title: string,
    kind: 'hours' | 'ratio' | 'diff',
    showRate: boolean,
): AppColumnDef {
    const format = (record: Record<string, unknown>): string => {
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

/**
 * 织造产能动态列：
 * 周 / 开始日期 / 结束日期 -> 机型（每个 ParentGroup 一组 Z/Y/A/R/L）-> 异常（ErrY/ErrZ）。
 *
 * 对应旧客户端 `BandedGridView` 的 `gridBand1` / `BR1` / `BErr`：
 * - `gridBand1.OptionsBand.ShowCaption = false`，所以周区三列不套标题组；
 * - `BR1` 是「机型」标题组，其下每个 ParentGroup 再是一层标题组；
 * - `BErr` 是「异常」标题组。
 */
export function buildWeavingColumns(
    machines: PlanLoadMachineGroup[],
    showRate: boolean,
    t: Translate,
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
        title: machineCaption(machine),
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

    const errorColumns: AppColumnDef[] = [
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
    ];

    const machineSection: AppColumnDef[] = machineGroups.length > 0
        ? [{
            title: t('机型'),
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
            children: errorColumns,
        },
    ];
}

function machineField(field: string, machines: PlanLoadMachineGroup[]): {
    machine: PlanLoadMachineGroup;
    suffix: 'Z' | 'Y' | 'A' | 'R' | 'L';
} | null {
    const suffix = field.slice(-1);
    if (!['Z', 'Y', 'A', 'R', 'L'].includes(suffix)) return null;
    const group = field.slice(0, -1);
    const machine = machines.find((item) => item.Group === group);
    if (!machine) return null;
    return {machine, suffix: suffix as 'Z' | 'Y' | 'A' | 'R' | 'L'};
}

/**
 * 单元格样式：
 * - 过期的 R / L 在格式化时已置空；
 * - 过期周的其它数值标红；
 * - 比率 > 100% 红、< 80% 绿；
 * - 外发（IsOut=1）对应的 Y / Z 单元格标黄。
 */
export function weavingCellStyle(
    info: GridTableCellStyleInfo,
    machines: PlanLoadMachineGroup[],
    outsourceKeys: Set<string>,
): GridTableCellStyle | undefined {
    if (info.isSummaryRow || info.isGroupRow || !info.record) return undefined;
    const field = info.field;
    const record = info.record;
    const past = isPastWeek(record);
    const dynamic = machineField(field, machines);

    if (dynamic) {
        if (past) {
            if (dynamic.suffix === 'R' || dynamic.suffix === 'L') return undefined;
            return {textColor: '#cf1322'};
        }
        if (dynamic.suffix === 'R') {
            const ratio = toNumberOrNull(record[field]);
            if (ratio === null) return undefined;
            if (ratio > 1) return {textColor: '#cf1322'};
            if (ratio < 0.8) return {textColor: '#389e0d'};
            return undefined;
        }
        if (dynamic.suffix === 'Y' || dynamic.suffix === 'Z') {
            const projectType = dynamic.suffix === 'Y' ? 2 : 1;
            const key = `${String(record.WeekName ?? '')}_${projectType}_${dynamic.machine.Group}`;
            if (outsourceKeys.has(key)) return {backgroundColor: '#ffff00'};
        }
        return undefined;
    }

    if (past && (field === 'ErrY' || field === 'ErrZ')) {
        return {textColor: '#cf1322'};
    }
    return undefined;
}

// ============================================================
// 弹窗列
// ============================================================

const BASE_ORDER_COLUMNS: AppColumnDef[] = [
    {field: 'ProjectTypeName', title: '订单类型', width: 92, filterType: 'enum', style: CENTER},
    {field: 'OrderCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'ProductCode', title: '物料号', width: 110, filterType: 'text'},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'OrderDate', title: '订单日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'DeliveryDate', title: '走货期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'StartDate', title: '开始日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'EndDate', title: '结束日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'Color', title: '颜色', width: 86, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 76, filterType: 'text', style: CENTER},
];

export const PLAN_LOAD_WEEK_DETAIL_COLUMNS: AppColumnDef[] = [
    ...BASE_ORDER_COLUMNS,
    {field: 'WorkDate', title: '日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'Qty', title: '数量', width: 84, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Gs', title: '单件工时', width: 96, dataType: 'double', precision: 2, filterType: 'number'},
    {
        field: 'WorkHour',
        title: '工时',
        width: 96,
        dataType: 'double',
        precision: 2,
        filterType: 'number',
        aggregate: 'sum',
    },
    {field: 'PlanGroup', title: '机型', width: 100, filterType: 'text'},
    {field: 'SrcPlanGroup', title: '原机型', width: 100, filterType: 'text'},
    {field: 'OutTag', title: '委外', width: 72, dataType: 'boolean', style: CENTER},
    {field: 'WorkPlace', title: '产地', width: 90, filterType: 'enum'},
    {field: 'OrgName', title: '组织', width: 90, filterType: 'enum'},
];

export const PLAN_LOAD_ORDER_SETTING_COLUMNS: AppColumnDef[] = [
    ...BASE_ORDER_COLUMNS,
    {field: 'Qty', title: '数量', width: 84, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Gs', title: '单件工时', width: 96, dataType: 'double', precision: 2, filterType: 'number'},
    {
        field: 'WorkHour',
        title: '工时',
        width: 96,
        dataType: 'double',
        precision: 2,
        filterType: 'number',
        aggregate: 'sum',
    },
    {field: 'PlanGroup', title: '机型', width: 100, filterType: 'text'},
    {field: 'SrcPlanGroup', title: '原机型', width: 100, filterType: 'text'},
    {field: 'OutTag', title: '委外', width: 72, dataType: 'boolean', style: CENTER},
    {field: 'WorkPlace', title: '产地', width: 90, filterType: 'enum'},
    {field: 'OrgName', title: '组织', width: 90, filterType: 'enum'},
];

export const PLAN_LOAD_ORDER_DETAIL_COLUMNS: AppColumnDef[] = [
    ...BASE_ORDER_COLUMNS,
    {field: 'WeekName', title: '周', width: 100, filterType: 'text', style: CENTER},
    {field: 'Qty', title: '待完成数量', width: 100, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Gs', title: '单件工时', width: 96, dataType: 'double', precision: 2, filterType: 'number'},
    {
        field: 'WorkHour',
        title: '待完成工时',
        width: 108,
        dataType: 'double',
        precision: 2,
        filterType: 'number',
        aggregate: 'sum',
    },
    {field: 'PlanGroup', title: '机型', width: 100, filterType: 'text'},
];

export const KNIT_COMPLETE_QTY_COLUMNS: AppColumnDef[] = [
    {field: 'ProjectCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'ProductCode', title: '物料号', width: 110, filterType: 'text'},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'StyleCode', title: '款号', width: 110, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 86, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 76, filterType: 'text', style: CENTER},
    {field: 'MachCode', title: '机台号', width: 90, filterType: 'text', style: CENTER},
    {field: 'WorkDate', title: '日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'Qty', title: '数量', width: 84, dataType: 'int', filterType: 'number', aggregate: 'sum'},
];

export const PLAN_LOAD_LIST_COLUMNS: AppColumnDef[] = [
    {field: 'BillCode', title: '计划单号', width: 130, filterType: 'text'},
    {field: 'OrderCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'ProductCode', title: '物料号', width: 110, filterType: 'text'},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 86, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 76, filterType: 'text', style: CENTER},
    {field: 'OrderDate', title: '下单期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'DeliveryDate', title: '走货期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'StartDate', title: '开始日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'EndDate', title: '结束日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'PlanQty', title: '计划数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'OutQty', title: '委外数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'WorkQty', title: '生产数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'CompleteQty', title: '完成数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'WaitQty', title: '待完成数量', width: 108, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Gs', title: '单件工时(s)', width: 106, dataType: 'double', precision: 2, filterType: 'number'},
    {field: 'PlanGroup', title: '机型', width: 100, filterType: 'text'},
    {
        field: 'WaitWorkHour',
        title: '待完成工时(h)',
        width: 118,
        dataType: 'double',
        precision: 2,
        filterType: 'number',
        aggregate: 'sum',
    },
    {field: 'OrgName', title: '组织', width: 90, filterType: 'enum'},
];

export const KNIT_DELIVERY_COLUMNS: AppColumnDef[] = [
    {field: 'ProjectCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'ZZStyleNo', title: '物料号', width: 110, filterType: 'text'},
    {field: 'ZZProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'ZZColor', title: '颜色', width: 86, filterType: 'text'},
    {field: 'ZZSize', title: '尺码', width: 76, filterType: 'text', style: CENTER},
    {field: 'Qty', title: '缝制数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Dsenddate', title: '交期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'zzdishu', title: '底数', width: 84, dataType: 'int', filterType: 'number'},
    {field: 'KnitQty', title: '织造数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
];

export const KNIT_ORDER_DELIVERY_COLUMNS: AppColumnDef[] = [
    {field: 'ProjectCode', title: '项目', width: 130, filterType: 'text'},
    {field: 'OrderCode', title: '订单号', width: 130, filterType: 'text'},
    {field: 'StyleCode', title: '款号', width: 110, filterType: 'text'},
    {field: 'ProductCode', title: '物料编码', width: 110, filterType: 'text'},
    {field: 'ProductName', title: '物料名称', width: 160, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 86, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 76, filterType: 'text', style: CENTER},
    {field: 'Qty', title: '生产数', width: 90, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'CompleteQty', title: '完成数量', width: 96, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'OrderDate', title: '订单日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'DeliveryDate', title: '交货期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'StartDate', title: '开始日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'EndDate', title: '结束日期', width: 112, dataType: 'date', filterType: 'date', style: CENTER},
    {field: 'Gs', title: '工时', width: 86, dataType: 'double', precision: 2, filterType: 'number'},
    {field: 'Weight', title: '克重', width: 86, dataType: 'double', precision: 2, filterType: 'number'},
    {field: 'PlanGroup', title: '计划分组', width: 100, filterType: 'text'},
];

export const EXTRA_COMPLETE_COLUMNS: AppColumnDef[] = [
    {field: 'ProductName', title: '物料', width: 180, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 90, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 80, filterType: 'text', style: CENTER},
    {field: 'PlanQty', title: '原计划总数', width: 110, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {field: 'Qty', title: '额外完成数', width: 110, dataType: 'int', filterType: 'number', aggregate: 'sum'},
    {
        field: 'WaitPlanQty',
        title: '总生产数',
        width: 100,
        dataType: 'int',
        filterType: 'number',
        aggregate: 'sum',
    },
];
