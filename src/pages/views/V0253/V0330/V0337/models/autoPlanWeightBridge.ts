import type {UIDialogHost, UIBridgeHandler} from '@/pages/agent/ui-bridge';
import {toNumberOrZero} from '@/utils';
import type {AutoPlanWeightDraft, MachineMode} from '../types';

export type WeightLevel = 'High' | 'Medium' | 'Low';

export const WEIGHT_ITEMS: Array<{
    title: string;
    kind: '惩罚' | '奖励';
    kindColor: string;
}> = [
    {title: '没有被安排在指定机型上', kind: '惩罚', kindColor: '#ff4d4f'},
    {title: '相同计划被分配多于3台的机器上', kind: '惩罚', kindColor: '#ff4d4f'},
    {title: '任务结束时间超出最大允许天数, 每天', kind: '惩罚', kindColor: '#ff4d4f'},
    {title: '相同任务排在一起', kind: '奖励', kindColor: '#237804'},
    {title: '相同款式排序在一起', kind: '奖励', kindColor: '#237804'},
    {title: '结束时间超出计划结束, 每天', kind: '惩罚', kindColor: '#ff4d4f'},
];

export function weightFieldID(index: number, level: WeightLevel): string {
    return `Score${index + 1}${level}`;
}

type WeightField = {
    id: string;
    label: string;
    type: 'number' | 'switch' | 'select';
    value: unknown;
    options?: string[];
    hint?: string;
};

function fieldsOf(draft: AutoPlanWeightDraft): WeightField[] {
    const fields: WeightField[] = [
        {
            id: 'OrderMaxOutDay',
            label: '允许超期的最大天数',
            type: 'number',
            value: draft.OrderMaxOutDay,
            hint: '整数天数',
        },
        {
            id: 'MaxMachineCount',
            label: '同任务允许最多机台数',
            type: 'number',
            value: draft.MaxMachineCount,
            hint: '整数台数',
        },
        {
            id: 'SkipSunday',
            label: '跳过星期天',
            type: 'switch',
            value: draft.SkipSunday,
        },
        {
            id: 'UseMaxMachines',
            label: '机器模式',
            type: 'select',
            value: String(draft.UseMaxMachines),
            options: ['0=不限', '-1=尽量少', '1=尽量多'],
        },
    ];
    WEIGHT_ITEMS.forEach((item, index) => {
        const weight = draft.ScoresWeight[index] ?? [0, 0, 0];
        (['High', 'Medium', 'Low'] as WeightLevel[]).forEach((level, levelIndex) => {
            fields.push({
                id: weightFieldID(index, level),
                label: `${item.title}（${level === 'High' ? '高' : level === 'Medium' ? '中' : '低'}）`,
                type: 'number',
                value: weight[levelIndex] ?? 0,
                hint: `${item.kind}权重，整数`,
            });
        });
    });
    return fields;
}

function parsePatch(
    params: Record<string, unknown>,
    draft: AutoPlanWeightDraft,
): Partial<AutoPlanWeightDraft> {
    const source = typeof params.fields === 'string'
        ? JSON.parse(params.fields) as Record<string, unknown>
        : params.fields && typeof params.fields === 'object' && !Array.isArray(params.fields)
            ? params.fields as Record<string, unknown>
            : params;

    const nextWeights: Record<number, number[]> = {};
    Object.entries(draft.ScoresWeight).forEach(([key, values]) => {
        nextWeights[Number(key)] = values.slice();
    });

    const patch: Partial<AutoPlanWeightDraft> = {};
    if (source.OrderMaxOutDay !== undefined) {
        patch.OrderMaxOutDay = toNumberOrZero(source.OrderMaxOutDay);
    }
    if (source.MaxMachineCount !== undefined) {
        patch.MaxMachineCount = toNumberOrZero(source.MaxMachineCount);
    }
    if (source.SkipSunday !== undefined) {
        patch.SkipSunday = source.SkipSunday === true || source.SkipSunday === 'true' || source.SkipSunday === 1;
    }
    if (source.UseMaxMachines !== undefined) {
        const mode = Number(source.UseMaxMachines);
        if (mode === 0 || mode === -1 || mode === 1) patch.UseMaxMachines = mode as MachineMode;
    }

    let touchedWeight = false;
    WEIGHT_ITEMS.forEach((_, index) => {
        (['High', 'Medium', 'Low'] as WeightLevel[]).forEach((level, levelIndex) => {
            const id = weightFieldID(index, level);
            if (source[id] === undefined) return;
            nextWeights[index] ??= [0, 0, 0];
            nextWeights[index][levelIndex] = toNumberOrZero(source[id]);
            touchedWeight = true;
        });
    });
    if (touchedWeight) patch.ScoresWeight = nextWeights;
    return patch;
}

export type AutoPlanWeightBridgeContext = {
    draft: AutoPlanWeightDraft;
    error?: string;
    applyPatch: (patch: Partial<AutoPlanWeightDraft>) => void;
    submit: () => Promise<void>;
    close: () => void;
};

export function createAutoPlanWeightBridge(read: () => AutoPlanWeightBridgeContext): UIDialogHost {
    const handlers: Record<string, UIBridgeHandler> = {
        'form.setMany': (params) => {
            const ctx = read();
            const patch = parsePatch(params, ctx.draft);
            if (Object.keys(patch).length === 0) {
                throw new Error('没有可写入的字段：请传 OrderMaxOutDay / MaxMachineCount / SkipSunday / UseMaxMachines 或 Score1High 这类权重字段');
            }
            ctx.applyPatch(patch);
            return '计划权重已更新，点 form.submit 保存到本次自动排产参数';
        },
        'form.submit': async () => {
            await read().submit();
            return '计划权重已保存';
        },
        'form.cancel': () => {
            read().close();
            return '已关闭计划权重';
        },
    };

    return {
        snapshot: () => {
            const ctx = read();
            return {
                id: 'autoPlanWeight',
                title: '计划权重',
                mode: 'edit',
                recordId: null,
                fields: fieldsOf(ctx.draft),
                errors: ctx.error ? [ctx.error] : [],
                dirty: true,
            };
        },
        actions: () => [
            {
                id: 'form.setMany',
                label: '批量设置权重',
                group: 'form',
                params: [
                    {name: 'OrderMaxOutDay', type: 'number', hint: '允许超期的最大天数'},
                    {name: 'MaxMachineCount', type: 'number', hint: '同任务允许最多机台数'},
                    {name: 'SkipSunday', type: 'switch', hint: 'true / false'},
                    {name: 'UseMaxMachines', type: 'select', hint: '0=不限 / -1=尽量少 / 1=尽量多'},
                    {name: 'Score1High', type: 'number', hint: '第 1 项「高」权重，Score1Medium / Score1Low 同理；Score1~Score6'},
                ],
            },
            {id: 'form.submit', label: '确认权重', group: 'form'},
            {id: 'form.cancel', label: '取消', group: 'form'},
        ],
        handlers,
        guide: {
            summary: '计划权重：设置自动排产六项偏好权重、最大超期天数、同任务最多机台数与星期天规则',
            steps: [
                '用 form.setMany 一次写入多个字段，字段名见快照 fields',
                '六项权重分别有高 / 中 / 低三档，字段名形如 Score1High、Score1Medium、Score1Low',
                '确认后用 form.submit 保存到页面上的本次自动排产参数（启动计算时才提交给后端）',
            ],
            cautions: ['权重只影响之后启动的自动排产，不会立即重排'],
        },
    };
}
