/**
 * V0018_V0372（生产看板 > 月生产数据）的界面桥声明。
 *
 * **这个文件存在本身就是「本页接入了界面桥」的标记**。
 * 本页没有命令条（刷新不迁、导出交给 FilterTable），桥提供表格读能力 + query.set。
 * 组织与另两页同款单选（义乌/越南/全部），orgId 空串表示全部。
 */
import type {AppColumnDef} from '@/components/grid-table/columnBuilder';
import type {FilterTableApi} from '@/components/grid-table';
import type {UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {UIBridgeHost} from '@/pages/agent/ui-bridge';
import {now} from '@/utils';
import {productionColumnHints} from '../productionShared';
import {MONTH_PRODUCTION_ROW_KEY} from './columns';

export type MonthProductionQuery = {
    year: number;
    /** 组织 ID；空串 = 全部 */
    orgId: string;
};

const MIN_YEAR = 2025;

const MONTH_PRODUCTION_GUIDE: UIGuide = {
    summary: '月生产数据：按年份查看义乌/越南两地每月的织造、染色、缝制生产指标，可切换单个组织或查看全部',
    steps: [
        '数据行不在快照里：用 data.page 传 offset / limit 取，offset 0 = 用户屏幕第 1 行',
        'data.page 默认只回周期与两地织造产量/次品率几列；要其它指标把对应字段放进 fields（字段名 = 组织前缀 YW/VN + 指标名），要全部列传 fields="*"（最多 45 列）',
        '换年份或组织用 query.set：year 是 2025 起的整数年份，orgId 传组织 ID（空串 = 全部）；改完会重新查库',
        '只想在已查回的结果里临时筛一筛（不重新查库）用 data.filter',
    ],
    terms: {
        月: 'WeekName，形如 2025-03（接口用 WeekNum-60 表示月份）；行主键 _rowKey 与月名同值',
        组织前缀: '义乌=YW、越南=VN；列字段名 = 前缀 + 指标字段（如 YWZZZZTotalNum = 义乌织造产量）',
        织造指标: 'ZZ 开头：产量 ZZZZTotalNum、次品数 ZZZZCPNum、次品率 ZZCPRate、产出工时 ZZWorkHours、产出效率 ZZEfficiency、机台利用率 ZZUtilizationRate',
        缝制单件工时: 'FZOneWt，界面派生列 = 缝制产出工时/缝制产量*60（分钟），后端不返回',
        比率列: '以 Rate/Efficiency 结尾的字段，显示为百分数（如 85.5%）',
    },
    cautions: [
        'data.total 含底部统计行：回答「共几月」时只数明细行（一年 12 行）',
        '统计行口径：数量/工时类求和，比率/效率类取平均',
        '0 值显示为空白，空白不代表缺数据',
        '选单个组织时列头是「指标(组织)」；选全部时按指标分组、两地并列 —— 同一份数据两种排布',
        '双击越南的织造列会打开织造明细弹窗（按机型拆分），那是用户交互，不是桥命令',
    ],
};

export type MonthProductionBridgeContext = {
    view: string;
    query: MonthProductionQuery;
    /** 组织单选候选（义乌/越南 + 全部，与另两页一致） */
    orgOptions: Array<{value: string; label: string}>;
    columns: AppColumnDef[];
    applyQuery: (next: MonthProductionQuery) => Promise<void>;
    readTable: () => FilterTableApi | null;
    /** 月产量数据的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

function currentQuery(ctx: MonthProductionBridgeContext): UIField[] {
    return [
        {id: 'year', label: '年份', type: 'number', value: ctx.query.year, hint: `${MIN_YEAR} 起的整数年份`},
        {
            id: 'orgId',
            label: '组织',
            type: 'select',
            options: ctx.orgOptions.map((option) => option.value),
            value: ctx.query.orgId,
            hint: '组织 ID；空串 = 全部。候选：' + ctx.orgOptions.map((o) => `${o.value || '(空)'}=${o.label}`).join('、'),
        },
    ];
}

function toQueryPatch(params: Record<string, unknown>, ctx: MonthProductionBridgeContext): Partial<MonthProductionQuery> {
    const patch: Partial<MonthProductionQuery> = {};
    const rawYear = params.year;
    const year = typeof rawYear === 'number' ? rawYear : typeof rawYear === 'string' ? Number(rawYear.trim()) : NaN;
    if (Number.isInteger(year) && year >= MIN_YEAR && year <= now().year()) {
        patch.year = year;
    }
    if (typeof params.orgId === 'string') {
        const orgId = params.orgId.trim();
        if (ctx.orgOptions.some((option) => option.value === orgId)) {
            patch.orgId = orgId;
        }
    }
    return patch;
}

export function createMonthProductionBridge(read: () => MonthProductionBridgeContext): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: read().columns,
        rowKey: MONTH_PRODUCTION_ROW_KEY,
        readTable: () => read().readTable(),
        keyFields: [
            'WeekName', 'WeekStartDate', 'WeekEndDate',
            'YWZZZZTotalNum', 'VNZZZZTotalNum',
            'YWZZCPRate', 'VNZZCPRate',
        ],
        columnHints: productionColumnHints(),
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().applyQuery(read().query),
    });

    const snapshot = (): UISnapshotData => {
        const ctx = read();
        const query = currentQuery(ctx);
        return {
            view: ctx.view,
            title: '生产看板 > 月生产数据',
            mode: 'list',
            guide: MONTH_PRODUCTION_GUIDE,
            actions: [
                ...tableBridge.actions(),
                {
                    id: 'query.set',
                    label: '设置查询条件',
                    group: 'filter' as const,
                    params: query.map((field) => ({
                        name: field.id,
                        type: field.type,
                        hint: field.hint ?? field.label,
                    })),
                },
            ],
            query,
            tables: [tableBridge.data()],
        };
    };

    return {
        snapshot,
        handlers: {
            ...tableBridge.handlers,
            'query.set': async (params) => {
                const ctx = read();
                const patch = toQueryPatch(params, ctx);
                if (Object.keys(patch).length === 0) {
                    return `没有可设置的条件：year 要 ${MIN_YEAR} 起的整数年份，orgId 要在候选里（空串 = 全部）。当前条件 ${JSON.stringify(ctx.query)}`;
                }
                const next = {...ctx.query, ...patch};
                await ctx.applyQuery(next);
                const orgLabel = ctx.orgOptions.find((option) => option.value === next.orgId)?.label ?? next.orgId;
                return `已按「${next.year} 年、组织=${orgLabel || '全部'}」重新查询`;
            },
        },
    };
}
