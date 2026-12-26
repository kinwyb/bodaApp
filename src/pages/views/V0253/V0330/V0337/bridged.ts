import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import type {TableReadApi, UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {UIAction, UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';
import {SCHEDULE_COLUMNS} from './columns';
import {scheduleDeleteApproval} from './models/scheduleApproval';
import type {AutoPlanRow, AutoPlanWorkLine} from './types';

export type AutoPlanQuery = {
    planGroup: string;
    planServer: string;
    planSize: number;
    batchInit: boolean;
    mergeResult: boolean;
};

export type AutoPlanBridgeContext = {
    view: string;
    query: AutoPlanQuery;
    groups: string[];
    workLines: AutoPlanWorkLine[];
    rows: AutoPlanRow[];
    selectedLineID: string;
    activePlan: AutoPlanRow | null;
    commands: CommandItem[];
    calculating: boolean;
    taskID: number;
    score: string;
    status: string;
    readTable: () => TableReadApi | null;
    applyQuery: (next: AutoPlanQuery) => Promise<void>;
    selectLine: (lineID: string) => void;
    toggleCalculation: () => Promise<string>;
    deletePlan: (rowID: string) => string;
    /** 审批通过后的纯删除入口：不弹确认框，失败抛错 */
    deletePlanDirect: (rowID: string) => Promise<string>;
    /** 按当前产线条件重新拉取排产计划 */
    reload: () => Promise<void>;
    /** 排产计划数据的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

const GUIDE: UIGuide = {
    summary: '生产安排-织造：左侧按计划产线显示自动排产结果，右侧设置机型、服务器、计划数量并启动自动计算',
    steps: [
        '数据行不在快照里：用 schedule.page 传 offset / limit 取，offset 0 = 用户屏幕第 1 条计划',
        '换机型用 query.set 传 planGroup，会重新查询该机型的产线与计划；planServer / planSize / batchInit / mergeResult 是启动参数',
        '想看某个产线的计划用 line.select 传 lineId（就是产线 ID），随后点命令条「计划列表」，或在快照 actions 里调用 planList',
        '调整单条计划的产线先用 schedule.select 选中它，再调用 changeWorkLine',
        '开始 / 停止自动计算用 calculate.toggle；计算中每 10 秒自动刷新一次状态',
        '计划条右键可删除（真人点击走页面确认框，分身模式走审批框；不能把「已发起」当成「已删除」）',
    ],
    terms: {
        机型: 'planGroup，决定本次查询与自动排产的产线 / 计划范围',
        产线: 'WorkLines 里的 ID / Name；甘特图左侧一行就是一条产线',
        计划条: 'Items 里的一条计划，主键是 ID；颜色含义见「计划状态」',
        '计划状态': '0=正常，1=超出计划结束，2=警告，3=占用（手工新增）',
        '计划描述': 'Description，形如【项目号】款号(数量)',
        评分: 'AutoPlanList.score，自动排产状态接口返回',
        状态: 'AutoPlanList.status，自动排产服务返回的文字状态',
    },
    cautions: [
        '甘特图一行可能因任务重叠拆成多条泳道，但左侧产线仍只算一条；数计划以 schedule.total 为准',
        '计算中命令条多数按钮不可用，只有停止计算和刷新可用',
        '删除计划需要用户确认；分身模式走审批框，真人点击走页面确认框，不能把「已发起」当成「已删除」',
        '计划列表 / 更换产线 / 权重设置 / 计算得分打开后都有独立弹窗桥，页面动作会被弹窗顶掉',
    ],
};

function currentQuery(ctx: AutoPlanBridgeContext): UIField[] {
    return [
        {
            id: 'planGroup',
            label: '机型',
            type: 'select',
            value: ctx.query.planGroup,
            options: ctx.groups,
            hint: '自动排产机型；改它会重新查库',
        },
        {
            id: 'planServer',
            label: '计划服务器',
            type: 'text',
            value: ctx.query.planServer,
            hint: '自动排产服务地址，默认 192.168.9.9:8083',
        },
        {
            id: 'planSize',
            label: '计划数量',
            type: 'number',
            value: ctx.query.planSize,
            hint: '本次自动排产的计划规模，整数',
        },
        {id: 'batchInit', label: '分开计划', type: 'switch', value: ctx.query.batchInit},
        {id: 'mergeResult', label: '结果汇总', type: 'switch', value: ctx.query.mergeResult},
    ];
}

function patchOf(
    params: Record<string, unknown>,
    ctx: AutoPlanBridgeContext,
): Partial<AutoPlanQuery> {
    const patch: Partial<AutoPlanQuery> = {};
    if (typeof params.planGroup === 'string' && params.planGroup.trim()) {
        const value = params.planGroup.trim();
        if (!ctx.groups.includes(value)) {
            throw new Error(`机型必须是候选之一：${ctx.groups.join('、')}`);
        }
        patch.planGroup = value;
    }
    if (typeof params.planServer === 'string' && params.planServer.trim()) {
        patch.planServer = params.planServer.trim();
    }
    if (params.planSize !== undefined) {
        const value = Math.floor(toNumberOrZero(params.planSize));
        if (value <= 0) throw new Error('计划数量必须是正整数');
        patch.planSize = value;
    }
    if (params.batchInit !== undefined) {
        patch.batchInit = params.batchInit === true || params.batchInit === 'true' || params.batchInit === 1;
    }
    if (params.mergeResult !== undefined) {
        patch.mergeResult = params.mergeResult === true || params.mergeResult === 'true' || params.mergeResult === 1;
    }
    return patch;
}

function commandReason(item: CommandItem): string | undefined {
    if (!item.disabled) return undefined;
    if (item.key === 'planList') return '请先选中一条产线或一条计划';
    if (item.key === 'changeWorkLine') return '请先用 schedule.select 选中一条计划';
    return '自动排产计算中，先停止计算';
}

export function createAutoPlanBridge(read: () => AutoPlanBridgeContext): UIBridgeHost {
    const table = createTableBridge({
        name: 'schedule',
        columns: SCHEDULE_COLUMNS,
        rowKey: 'ID',
        readTable: () => read().readTable(),
        keyFields: [
            'WorkLineName',
            'Description',
            'ProjectCode',
            'StyleCode',
            'Qty',
            'StartDate',
            'EndDate',
            'Status',
        ],
        columnHints: {
            WorkLineName: '计划所在的计划产线',
            Description: '计划描述，形如【项目号】款号(数量)',
            StartDate: '计划开始时间',
            EndDate: '计划结束时间',
            Status: '0=正常 1=超出计划结束 2=警告 3=占用（手工新增）',
        },
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().reload(),
    });

    const snapshot = (): UISnapshotData => {
        const ctx = read();
        const query = currentQuery(ctx);
        const actions: UIAction[] = [
            ...ctx.commands.map((item) => ({
                id: item.key,
                label: item.label,
                group: 'toolbar' as const,
                danger: item.danger,
                disabled: item.disabled,
                disabledReason: commandReason(item),
            })),
            ...table.actions(),
            {
                id: 'line.select',
                label: '选中产线',
                group: 'row',
                params: [{
                    name: 'lineId',
                    type: 'text',
                    required: true,
                    hint: `产线 ID；候选：${ctx.workLines.map((line) => `${line.ID}=${line.Name}`).join('、')}`,
                }],
            },
            {
                id: 'calculate.toggle',
                label: ctx.calculating ? '停止自动计算' : ctx.taskID > 0 ? '继续优化' : '开始计算',
                group: 'toolbar',
            },
            {
                id: 'schedule.delete',
                label: '删除选中计划',
                group: 'row',
                danger: true,
                waitConfirm: true,
                params: [{name: 'rowId', type: 'text', hint: '计划 ID；不传则用当前选中计划'}],
            },
            {
                id: 'query.set',
                label: '设置机型 / 排产参数',
                group: 'filter',
                params: query.map((field) => ({
                    name: field.id,
                    type: field.type,
                    hint: field.hint ?? field.label,
                })),
            },
        ];
        return {
            view: ctx.view,
            title: '生产安排-织造',
            mode: 'list',
            guide: GUIDE,
            actions,
            query,
            tables: [table.data()],
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...table.handlers,
        'line.select': (params) => {
            const ctx = read();
            const lineID = typeof params.lineId === 'string' ? params.lineId.trim() : '';
            if (!lineID) throw new Error('请传 lineId');
            if (!ctx.workLines.some((line) => toStringOrEmpty(line.ID) === lineID)) {
                throw new Error(`lineId 不在当前产线里：${ctx.workLines.map((line) => String(line.ID ?? '')).join('、')}`);
            }
            ctx.selectLine(lineID);
            return `已选中产线 ${lineID}`;
        },
        'calculate.toggle': () => read().toggleCalculation(),
        'schedule.delete': async (params, execCtx) => {
            const ctx = read();
            if (ctx.calculating) {
                return '自动排产计算中不能删除计划：先停止计算';
            }
            const rowID = typeof params.rowId === 'string' && params.rowId.trim()
                ? params.rowId.trim()
                : toStringOrEmpty(ctx.activePlan?.ID);
            if (!rowID) throw new Error('请先用 schedule.select 选中一条计划，或传 rowId');
            if (!ctx.rows.some((row) => toStringOrEmpty(row.ID) === rowID)) {
                throw new Error(`rowId ${rowID} 不在当前排产结果里`);
            }
            return execCtx.approved ? ctx.deletePlanDirect(rowID) : ctx.deletePlan(rowID);
        },
        'query.set': async (params) => {
            const ctx = read();
            const patch = patchOf(params, ctx);
            if (Object.keys(patch).length === 0) {
                throw new Error('没有可设置的参数：只认 planGroup / planServer / planSize / batchInit / mergeResult');
            }
            const next = {...ctx.query, ...patch};
            await ctx.applyQuery(next);
            return patch.planGroup !== undefined
                ? `已切换到机型 ${next.planGroup}，并重新查询排产数据`
                : '排产参数已更新';
        },
    };

    read().commands.forEach((item) => {
        if (!item.onClick) return;
        handlers[item.key] = (params, execCtx) => {
            const latest = read().commands.find((command) => command.key === item.key) ?? item;
            if (latest.disabled) return `「${latest.label}」现在不可用：${commandReason(latest) ?? '请稍后重试'}`;
            return runCommandItem(latest, {...execCtx, params});
        };
    });

    return {
        snapshot,
        handlers,
        approval: (actionId, params) => {
            if (actionId !== 'schedule.delete') {
                return approvalForCommand(read().commands, actionId, params);
            }
            const ctx = read();
            const rowID = typeof params?.rowId === 'string' && params.rowId.trim()
                ? params.rowId.trim()
                : toStringOrEmpty(ctx.activePlan?.ID);
            const target = ctx.rows.find((row) => toStringOrEmpty(row.ID) === rowID) ?? ctx.activePlan;
            return scheduleDeleteApproval(rowID, target);
        },
    };
}
