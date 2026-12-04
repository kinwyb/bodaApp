import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import {flattenCommands} from '@/components/commands/flatten';
import type {UIColumn, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeExecContext, UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {ND_LIST, STEP_GROUPS} from '../../constants';
import type {SewProcessWorkFormApi, StepGroup, StepRow} from '../../types';

export type SewProcessWorkDetailBridgeContext = {
    view: string;
    title: string;
    detail: import('@/api').SewProcessWork | null;
    error: string;
    editing: boolean;
    commands: CommandItem[];
    form: () => SewProcessWorkFormApi | null;
};

const GUIDE: UIGuide = {
    summary: '一条缝制工序的详情：查看基本信息，编辑工艺名称与四组工序明细，保存或复制工序内容',
    steps: [
        'order 是当前工序单（只有一行）；steps 是分检 / 修剪 / 缝制 / 检验四组合并后的工序明细',
        '详情默认只读；先执行 edit 进入编辑态，改完再次执行 edit 保存',
        '工艺名称用 form.setMany 写 SewProcessWorkName',
        '工序用 steps.update / steps.add / steps.remove；rowId 取 steps.rows[].__key，group 取 FJStep / XJStep / SewStep / JYStep',
        '工序描述 WorkDesc 由所选工序档案带出，只读；不要把 WorkDesc 放进 steps.update',
        '改 ND 或 GJ 会自动重算 TestVal 与 WorkQty；保存时再统一按测试值重算标准产量',
        '「粘贴工序」按另一条工序的单据编码复制四组工序；「预览」把四组合并查看并导出',
    ],
    terms: {
        SewProcessWorkID: '缝制工序主键，也是详情页签的定位 ID',
        FJStep: '分检工序',
        XJStep: '修剪工序',
        SewStep: '缝制工序',
        JYStep: '检验工序',
        rowId: '工序行的 __key，不是屏幕行号',
        TestVal: '测试 S/PC；标准产量 WorkQty 由它反算',
    },
    cautions: [
        '工序序号 RowNo 由页面按四组顺序自动重排，不要写',
        '工序图片是浏览器文件上传，需要用户操作；桥不能注入本地图片',
        '删除已保存的工序会立即调用后端删除接口；新增行要保存工序单后才入库',
        '取消编辑会丢弃本次未保存的工艺名称与工序改动',
    ],
};

const ORDER_COLUMNS: UIColumn[] = [
    {field: 'SewProcessWorkID', title: '单据编码'},
    {field: 'SewProcessWorkName', title: '工艺名称'},
    {field: 'OrderCode', title: '订单号'},
    {field: 'StyleCode', title: '款号'},
    {field: 'ProductName', title: '款名称'},
    {field: 'TotalGs', title: '工时合计', type: 'number'},
    {field: 'TotalGj', title: '基础工价合计', type: 'number'},
    {field: 'WorkComplete', title: '工序是否完成', type: 'boolean'},
    {field: 'CostComplete', title: '报价是否完成', type: 'boolean'},
    {field: 'CreateTime', title: '创建时间'},
    {field: 'UpdateTime', title: '更新时间'},
];

const STEP_COLUMNS: UIColumn[] = [
    {field: '__group', title: '工序分组'},
    {field: 'RowNo', title: '序号', type: 'number'},
    {field: 'WorkName', title: '工序名称'},
    {field: 'WorkDesc', title: '工序描述'},
    {field: 'Memo', title: '操作要求'},
    {field: 'WorkGroup', title: '车种'},
    {field: 'ND', title: '难易度'},
    {field: 'PinSpec', title: '用针型号'},
    {field: 'PinWidth', title: '针距'},
    {field: 'TestVal', title: '测试S/PC'},
    {field: 'GJ', title: '报价工价', type: 'number'},
    {field: 'WorkQty', title: '标准产量'},
];

const STEP_WRITABLE_FIELDS = [
    'WorkName',
    'Memo',
    'WorkGroup',
    'ND',
    'PinSpec',
    'PinWidth',
    'TestVal',
    'GJ',
] as const;

const READONLY_REASON = '详情当前只读：先执行 edit 进入编辑态，改完再执行 edit 保存';

function parseValues(input: unknown): Record<string, unknown> | null {
    let source = input;
    if (typeof source === 'string') {
        try {
            source = JSON.parse(source) as unknown;
        } catch {
            return null;
        }
    }
    if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
    return source as Record<string, unknown>;
}

function table<T extends object>(
    name: string,
    rowKey: string,
    columns: UIColumn[],
    rows: readonly T[],
) {
    return {
        name,
        rowKey,
        total: rows.length,
        loaded: rows.length,
        columns,
        sorts: [],
        grouped: false,
        rows: rows as unknown as Array<Record<string, unknown>>,
        window: {offset: 0, limit: rows.length},
    };
}

function unreadableTable(name: string, rowKey: string, columns: UIColumn[], reason: string) {
    return {
        name,
        rowKey,
        readable: false,
        readableReason: reason,
        total: 0,
        loaded: 0,
        columns,
        sorts: [],
        grouped: false,
        rows: [],
        window: {offset: 0, limit: 0},
    };
}

function stepRows(form: SewProcessWorkFormApi | null): Array<StepRow & {__group: string}> {
    const state = form?.state();
    if (!state) return [];
    return STEP_GROUPS.flatMap((group) => state.steps[group.field].map((row) => ({
        ...row,
        __group: group.label,
    })));
}

function requireEditing(ctx: SewProcessWorkDetailBridgeContext): SewProcessWorkFormApi {
    if (!ctx.detail) throw new Error('详情数据还没加载');
    if (!ctx.editing) throw new Error(READONLY_REASON);
    const form = ctx.form();
    if (!form) throw new Error('详情表单还没渲染出来：稍后重试');
    return form;
}

function pickStepPatch(values: Record<string, unknown>): Partial<StepRow> {
    const patch: Record<string, unknown> = {};
    Object.entries(values).forEach(([field, raw]) => {
        if (!(STEP_WRITABLE_FIELDS as readonly string[]).includes(field)) {
            throw new Error(`工序行没有可写字段「${field}」。可写：${STEP_WRITABLE_FIELDS.join(' / ')}`);
        }
        if (field === 'ND') {
            const text = toStringOrEmpty(raw).trim();
            if (text && !ND_LIST.includes(text)) {
                throw new Error(`难易度只能是 ${ND_LIST.join(' / ')}，或空串`);
            }
            patch.ND = text;
            return;
        }
        if (field === 'GJ') {
            const text = toStringOrEmpty(raw).trim();
            if (!text) {
                patch.GJ = null;
                return;
            }
            const number = Number(text);
            if (!Number.isFinite(number)) throw new Error(`报价工价不是数字：${text}`);
            patch.GJ = number;
            return;
        }
        if (field === 'TestVal') {
            const text = toStringOrEmpty(raw).trim();
            if (text && !Number.isFinite(Number(text))) throw new Error(`测试S/PC 不是数字：${text}`);
            patch.TestVal = text;
            return;
        }
        patch[field] = toStringOrEmpty(raw);
    });
    return patch as Partial<StepRow>;
}

function commandState(ctx: SewProcessWorkDetailBridgeContext, item: CommandItem) {
    if (!ctx.detail) return {disabled: true, disabledReason: '详情数据还没加载'};
    if (item.disabled) return {disabled: true, disabledReason: '当前状态不满足这条命令的前置条件'};
    return {};
}

function writeDisabled(ctx: SewProcessWorkDetailBridgeContext) {
    if (!ctx.detail) return {disabled: true, disabledReason: '详情数据还没加载'};
    if (!ctx.editing) return {disabled: true, disabledReason: READONLY_REASON};
    return {};
}

function writeActions(ctx: SewProcessWorkDetailBridgeContext) {
    return [
        {
            id: 'form.setMany',
            label: '设置工艺名称',
            group: 'form' as const,
            ...writeDisabled(ctx),
            params: [{
                name: 'values',
                type: 'object' as const,
                required: true,
                hint: '可写字段 SewProcessWorkName，例如 {"SewProcessWorkName":"车缝-A"}',
            }],
        },
        {
            id: 'steps.update',
            label: '改工序行的若干格',
            group: 'form' as const,
            ...writeDisabled(ctx),
            params: [
                {name: 'rowId', type: 'text' as const, required: true, hint: '工序行的 __key'},
                {
                    name: 'values',
                    type: 'object' as const,
                    required: true,
                    hint: `字段 → 新值（对象或 JSON）。可写：${STEP_WRITABLE_FIELDS.join(' / ')}；改 ND / GJ 会重算 TestVal / WorkQty`,
                },
            ],
        },
        {
            id: 'steps.add',
            label: '新增一道空工序',
            group: 'form' as const,
            ...writeDisabled(ctx),
            params: [
                {
                    name: 'group',
                    type: 'select' as const,
                    required: true,
                    options: STEP_GROUPS.map((group) => group.field),
                    hint: '分检 FJStep / 修剪 XJStep / 缝制 SewStep / 检验 JYStep',
                },
                {name: 'afterRowId', type: 'text' as const, hint: '插在这一道工序后面；不传则加到该组末尾'},
            ],
        },
        {
            id: 'steps.remove',
            label: '删除一道工序',
            group: 'form' as const,
            danger: true,
            ...writeDisabled(ctx),
            params: [{name: 'rowId', type: 'text' as const, required: true, hint: '工序行的 __key'}],
        },
    ];
}

async function runLeaf(
    commands: CommandItem[],
    actionId: string,
    params: Record<string, unknown>,
    execCtx?: UIBridgeExecContext,
): Promise<unknown> {
    const latest = flattenCommands(commands).find((item) => item.key === actionId);
    if (!latest) throw new Error(`命令「${actionId}」当前不存在`);
    if (latest.disabled) throw new Error(`「${latest.label}」当前不可用`);
    if (execCtx?.approved || latest.waitConfirm) {
        return runCommandItem(latest, {...execCtx, params});
    }
    if (latest.execute) {
        return await latest.execute(params) ?? `已执行：${latest.label}`;
    }
    latest.onClick?.();
    return `已执行：${latest.label}`;
}

export function createSewProcessWorkDetailBridge(
    read: () => SewProcessWorkDetailBridgeContext,
): UIBridgeHost {
    const snapshot = (): UISnapshotData => {
        const ctx = read();
        const form = ctx.form();
        const reason = ctx.error || '详情数据尚未加载';
        return {
            view: ctx.view,
            title: `生产管理 > 缝制工序 > ${ctx.title}`,
            mode: 'detail',
            guide: GUIDE,
            actions: [
                ...flattenCommands(ctx.commands).map((item) => ({
                    id: item.key,
                    label: item.label,
                    group: 'toolbar' as const,
                    danger: item.danger,
                    waitConfirm: item.waitConfirm,
                    params: item.params,
                    ...commandState(ctx, item),
                })),
                ...writeActions(ctx),
            ],
            query: [],
            tables: [
                ctx.detail
                    ? table('order', 'SewProcessWorkID', ORDER_COLUMNS, [ctx.detail])
                    : unreadableTable('order', 'SewProcessWorkID', ORDER_COLUMNS, reason),
                ctx.detail
                    ? table('steps', '__key', STEP_COLUMNS, stepRows(form))
                    : unreadableTable('steps', '__key', STEP_COLUMNS, reason),
            ],
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {};
    flattenCommands(read().commands).forEach((item) => {
        handlers[item.key] = (params, execCtx) => runLeaf(read().commands, item.key, params, execCtx);
    });

    handlers['form.setMany'] = (params) => {
        const form = requireEditing(read());
        const values = parseValues(params.values);
        if (!values) throw new Error('需要 values：{"SewProcessWorkName":"工艺名称"}');
        const unknown = Object.keys(values).filter((key) => key !== 'SewProcessWorkName');
        if (unknown.length > 0) {
            throw new Error(`本页可写字段只有 SewProcessWorkName；不认识：${unknown.join('、')}`);
        }
        if (!('SewProcessWorkName' in values)) throw new Error('values 里缺少 SewProcessWorkName');
        const name = toStringOrEmpty(values.SewProcessWorkName).trim();
        if (!name) throw new Error('工艺名称不能为空');
        const current = form.state().name;
        if (current === name) return '工艺名称没有变化';
        form.setName(name);
        return `已设置工艺名称为 ${name}；执行 edit 保存`;
    };

    handlers['steps.update'] = (params) => {
        const form = requireEditing(read());
        const rowId = toStringOrEmpty(params.rowId).trim();
        if (!rowId) throw new Error('需要 rowId：取 steps.rows[].__key');
        const values = parseValues(params.values);
        if (!values) throw new Error('需要 values：{字段: 新值}（对象或 JSON）');
        if (Object.keys(values).length === 0) throw new Error('values 是空的，没有要改的格子');
        const patch = pickStepPatch(values);
        const row = form.updateStep(rowId, patch);
        if (!row) throw new Error(`没有 rowId=${rowId} 的工序行：先重读 steps`);
        return `已改工序 rowId=${rowId} 的 ${Object.keys(patch).join(' / ')}；执行 edit 保存`;
    };

    handlers['steps.add'] = (params) => {
        const form = requireEditing(read());
        const group = toStringOrEmpty(params.group).trim() as StepGroup;
        if (!STEP_GROUPS.some((item) => item.field === group)) {
            throw new Error(`group 只能是 ${STEP_GROUPS.map((item) => item.field).join(' / ')}`);
        }
        const afterRowId = toStringOrEmpty(params.afterRowId).trim();
        if (afterRowId) {
            const exists = stepRows(form).some((row) => row.__key === afterRowId);
            if (!exists) throw new Error(`afterRowId=${afterRowId} 不存在：现有 rowId 见 steps.rows[].__key`);
        }
        const rowId = form.addStep(group, afterRowId || undefined);
        if (!rowId) throw new Error(`在 ${group} 新增工序失败`);
        return `已新增工序 rowId=${rowId}（${group}）；用 steps.update 填写，最后 edit 保存`;
    };

    handlers['steps.remove'] = async (params) => {
        const form = requireEditing(read());
        const rowId = toStringOrEmpty(params.rowId).trim();
        if (!rowId) throw new Error('需要 rowId：取 steps.rows[].__key');
        if (!(await form.removeStep(rowId))) throw new Error(`删除工序 ${rowId} 失败`);
        return `已删除工序 rowId=${rowId}；执行 edit 保存工序单`;
    };

    return {
        snapshot,
        handlers,
        approval: (actionId, params) => approvalForCommand(
            flattenCommands(read().commands),
            actionId,
            params,
        ),
        ready: () => read().detail !== null || Boolean(read().error),
    };
}
