import {ncBaseApi} from '@/api/modules/nc/base';
import {ncMaterialApi} from '@/api/modules/nc/material';
import type {NCProductor} from '@/api/schemas/nc/NCBase';
import type {NCMaterial, NCMaterialVFree} from '@/api/schemas/nc/NCMaterial';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import {flattenCommands} from '@/components/commands/flatten';
import type {UIColumn, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeExecContext, UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import type {BomRow, SewProcessDetail, SewProcessFormApi, StepRow} from '../../types';
import type {BomTableApi} from './BomTable';
import {createBomRow} from './rows';

export type SewProcessDetailBridgeContext = {
    view: string;
    title: string;
    detail: SewProcessDetail | null;
    error: string;
    editing: boolean;
    commands: CommandItem[];
    form: () => SewProcessFormApi | null;
};

const GUIDE: UIGuide = {
    summary: '一张缝制工艺单的详情：查看基本信息与工艺路线工序，编辑工艺路线和缝制 BOM 后保存',
    steps: [
        'order 是当前工艺（只有一行）；materials 是缝制 BOM；steps 是当前工艺路线带出的只读工序',
        '详情默认只读；先执行 edit 进入编辑态，改完再次执行 edit 保存',
        '工艺路线用 form.setMany 设置 SewProcessWorkID；改完会同步重载 steps',
        'BOM 用 materials.update / materials.add / materials.remove；rowId 取 materials.rows[].__key',
        'BOM 换物料先写 MaterialCode，名称、物料ID、规格、型号、单位会由 NC 物料档案一起带出',
        '「复制工艺」先打开弹窗查同款工艺，选来源后把来源 BOM 套到当前表单；仍需 edit 保存才入库',
    ],
    terms: {
        SewProcessID: '缝制工艺主键，也是详情页签的定位 ID',
        SewProcessWorkID: '工艺路线 ID；界面显示的是工艺路线名称',
        rowId: 'BOM 行的 __key，不是屏幕行号',
        MaterialCode: '物料编码，是换物料的唯一入口',
    },
    cautions: [
        '工序明细在本页只读，内容来自所选工艺路线，不在工艺单上直接修改',
        'BOM 末尾空白行不算数据，保存时不会提交',
        '缝制图片是浏览器文件上传，需要用户操作；桥不能注入本地图片',
        '取消编辑会丢弃本次未保存的 BOM 与工艺路线改动',
    ],
};

const ORDER_COLUMNS: UIColumn[] = [
    {field: 'SewProcessID', title: '缝制工艺ID'},
    {field: 'OrderCode', title: '订单号'},
    {field: 'StyleCode', title: '款号'},
    {field: 'ProductName', title: '款式名称'},
    {field: 'ProductType', title: '样品类型'},
    {field: 'Customer', title: '客户'},
    {field: 'SewProcessName', title: '工艺名称'},
    {field: 'SewProcessWorkID', title: '工艺路线ID'},
    {field: 'SewProcessWorkName', title: '工艺路线名称'},
    {field: 'Color', title: '颜色'},
    {field: 'Size', title: '尺码'},
    {field: 'WorkPlace', title: '生产基地'},
    {field: 'PlanEndDate', title: '样品交期'},
    {field: 'SewMemo', title: '缝制备注'},
    {field: 'CreateTime', title: '创建时间'},
    {field: 'UpdateTime', title: '更新时间'},
];

const MATERIAL_COLUMNS: UIColumn[] = [
    {field: 'SortNo', title: '序号', type: 'number'},
    {field: 'MaterialCode', title: '物料编码'},
    {field: 'MaterialName', title: '物料名称'},
    {field: 'MaterialSpec', title: '规格'},
    {field: 'MaterialType', title: '型号'},
    {field: 'VFree1Name', title: '款号'},
    {field: 'VFree4Name', title: '批号'},
    {field: 'VFree6Name', title: '颜色'},
    {field: 'VFree7Name', title: '尺码'},
    {field: 'Num', title: '单件用量'},
    {field: 'Unit', title: '单位'},
    {field: 'Productor', title: '生产厂商'},
    {field: 'Loss', title: '损耗'},
    {field: 'Memo', title: '备注'},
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
    {field: 'GS', title: '标准时间', type: 'number'},
    {field: 'GJ', title: '标准工价', type: 'number'},
    {field: 'BM', title: 'BM时间', type: 'number'},
    {field: 'WorkQty', title: '标准产量'},
];

const MATERIAL_WRITABLE_FIELDS = [
    'MaterialCode',
    'VFree1Name',
    'VFree4Name',
    'VFree6Name',
    'VFree7Name',
    'Num',
    'Unit',
    'Productor',
    'Loss',
    'Memo',
] as const;

const MATERIAL_VFREE_FIELDS: Record<string, string> = {
    VFree1Name: 'vfree1',
    VFree4Name: 'vfree4',
    VFree6Name: 'vfree6',
    VFree7Name: 'vfree7',
};

const MATERIAL_VFREE_CLEAR: Partial<BomRow> = {
    VFree1: '',
    VFree1Name: '',
    VFree4: '',
    VFree4Name: '',
    VFree5: '',
    VFree5Name: '',
    VFree6: '',
    VFree6Name: '',
    VFree7: '',
    VFree7Name: '',
    VFree8: '',
    VFree8Name: '',
    VFree9: '',
    VFree9Name: '',
    Productor: '',
    ProductorID: '',
};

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

function requireEditing(ctx: SewProcessDetailBridgeContext): SewProcessFormApi {
    if (!ctx.detail) throw new Error('详情数据还没加载');
    if (!ctx.editing) throw new Error(READONLY_REASON);
    const form = ctx.form();
    if (!form) throw new Error('详情表单还没渲染出来：稍后重试');
    return form;
}

function requireBomTable(ctx: SewProcessDetailBridgeContext): BomTableApi {
    requireEditing(ctx);
    const table = ctx.form()?.bomTable();
    if (!table) throw new Error('缝制 BOM 表还没渲染出来：稍后重试');
    return table;
}

function requireRow(table: BomTableApi, rowId: unknown): BomRow {
    const key = toStringOrEmpty(rowId).trim();
    if (!key) throw new Error('需要 rowId：取 materials.rows[].__key，不是行号');
    const row = table.getRows().find((item) => item.__key === key);
    if (!row) {
        throw new Error(
            `没有 rowId=${key} 的 BOM 行。现有 rowId：${table.getRows().map((item) => item.__key).join('、') || '（没有数据行）'}`,
        );
    }
    return row;
}

function describeOptions(names: string[]): string {
    if (names.length === 0) return '（当前没有候选）';
    return names.length <= 20 ? names.join(' / ') : `${names.slice(0, 20).join(' / ')} 等 ${names.length} 个`;
}

function materialFields(material: NCMaterial): Partial<BomRow> {
    return {
        MaterialCode: toStringOrEmpty(material.code),
        MaterialVID: toStringOrEmpty(material.pk_material),
        MaterialName: toStringOrEmpty(material.name),
        MaterialSpec: toStringOrEmpty(material.materialspec),
        MaterialType: toStringOrEmpty(material.materialtype),
        Unit: toStringOrEmpty(material.measdoc),
        UnitID: toStringOrEmpty(material.pk_measdoc),
        VFree4: toStringOrEmpty(material.def10),
        VFree4Name: toStringOrEmpty(material.def11),
    };
}

async function resolveVFree(
    row: Record<string, unknown>,
    field: string,
    value: unknown,
): Promise<Partial<BomRow>> {
    const idField = field.replace(/Name$/, '');
    const keyword = toStringOrEmpty(value).trim();
    if (!keyword) return {[field]: '', [idField]: ''} as Partial<BomRow>;
    const materialVID = toStringOrEmpty(row.MaterialVID);
    if (!materialVID) {
        throw new Error(`「${field}」要先有物料：这一行还没有 MaterialCode，先写物料编码`);
    }
    const vfreeField = MATERIAL_VFREE_FIELDS[field];
    let items: NCMaterialVFree[] = [];
    try {
        items = (await ncMaterialApi.vfree({fieldName: vfreeField, pkMaterial: materialVID})).data ?? [];
    } catch {
        throw new Error(`「${field}」字典查询失败（网络 / 后端），稍后重试`);
    }
    const hit = items.find((item) =>
        toStringOrEmpty(item.name).trim() === keyword || toStringOrEmpty(item.code).trim() === keyword,
    );
    if (!hit) {
        const names = items.map((item) => toStringOrEmpty(item.name).trim()).filter(Boolean);
        throw new Error(`「${keyword}」不在这个物料的 ${vfreeField} 字典里：可选 ${describeOptions(names)}`);
    }
    return {
        [field]: toStringOrEmpty(hit.name),
        [idField]: toStringOrEmpty(hit.pk_defdoc),
    } as Partial<BomRow>;
}

async function resolveProductor(value: unknown): Promise<Partial<BomRow>> {
    const keyword = toStringOrEmpty(value).trim();
    if (!keyword) return {Productor: '', ProductorID: ''};
    let list: NCProductor[] = [];
    try {
        list = (await ncBaseApi.productor()).data ?? [];
    } catch {
        throw new Error(`生产厂商「${keyword}」查库失败（网络 / 后端），稍后重试`);
    }
    const hit = list.find((item) =>
        toStringOrEmpty(item.code).trim() === keyword || toStringOrEmpty(item.name).trim() === keyword,
    );
    if (!hit) {
        throw new Error(
            `查不到生产厂商「${keyword}」：可选 ${describeOptions(list.slice(0, 20).map((item) => toStringOrEmpty(item.name)))}`,
        );
    }
    return {
        Productor: toStringOrEmpty(hit.name),
        ProductorID: toStringOrEmpty(hit.pk_defdoc),
    };
}

async function buildMaterialPatch(
    values: Record<string, unknown>,
    baseRow: Record<string, unknown>,
): Promise<{fields: Partial<BomRow>; notes: string[]}> {
    const fields: Record<string, unknown> = {};
    const notes: string[] = [];
    const effective = () => ({...baseRow, ...fields});
    const ordered = [
        ...Object.entries(values).filter(([field]) => field === 'MaterialCode'),
        ...Object.entries(values).filter(([field]) => field !== 'MaterialCode'),
    ];

    for (const [field, raw] of ordered) {
        if (!(MATERIAL_WRITABLE_FIELDS as readonly string[]).includes(field)) {
            throw new Error(
                `BOM 里没有可写的列「${field}」。可写：${MATERIAL_WRITABLE_FIELDS.join(' / ')}` +
                '（物料名称、规格、单位由 MaterialCode 带出）',
            );
        }
        if (field === 'MaterialCode') {
            const code = toStringOrEmpty(raw).trim();
            if (!code) throw new Error('物料编码不能是空串：要清空物料请让用户在界面上操作');
            let materials: NCMaterial[] = [];
            try {
                materials = (await ncMaterialApi.query({code})).data ?? [];
            } catch {
                throw new Error(`物料编码「${code}」查库失败（网络 / 后端），稍后重试`);
            }
            const material = materials.find((item) => toStringOrEmpty(item.code) === code) ?? materials[0];
            if (!material) throw new Error(`查不到物料编码「${code}」：确认编码，或让用户在界面上选`);
            Object.assign(fields, materialFields(material));
            if (
                toStringOrEmpty(baseRow.MaterialVID)
                && toStringOrEmpty(baseRow.MaterialVID) !== toStringOrEmpty(material.pk_material)
            ) {
                Object.assign(fields, MATERIAL_VFREE_CLEAR);
                Object.assign(fields, materialFields(material));
            }
            notes.push(`物料换成 ${code}（${toStringOrEmpty(material.name)}），名称 / 规格 / 单位一并带出`);
            continue;
        }
        if (MATERIAL_VFREE_FIELDS[field]) {
            Object.assign(fields, await resolveVFree(effective(), field, raw));
            continue;
        }
        if (field === 'Productor') {
            Object.assign(fields, await resolveProductor(raw));
            continue;
        }
        if (field === 'Num' || field === 'Loss') {
            const text = toStringOrEmpty(raw).trim();
            if (!text) {
                fields[field] = '';
                continue;
            }
            const number = Number(text);
            if (!Number.isFinite(number)) throw new Error(`「${field}」不是数字：${text}`);
            fields[field] = String(number);
            continue;
        }
        fields[field] = toStringOrEmpty(raw);
    }
    return {fields: fields as Partial<BomRow>, notes};
}

function commandState(ctx: SewProcessDetailBridgeContext, item: CommandItem) {
    if (!ctx.detail) return {disabled: true, disabledReason: '详情数据还没加载'};
    if (item.disabled) return {disabled: true, disabledReason: '当前状态不满足这条命令的前置条件'};
    return {};
}

function detailWriteActions(ctx: SewProcessDetailBridgeContext) {
    const state = ctx.form()?.state();
    const writeDisabled = !ctx.detail
        ? {disabled: true, disabledReason: '详情数据还没加载'}
        : !ctx.editing
            ? {disabled: true, disabledReason: READONLY_REASON}
            : {};
    const routeOptions = state?.workOptions.map((item) => item.value) ?? [];
    const routeHint = state?.workOptions.length
        ? state.workOptions.slice(0, 20).map((item) => `${item.label}=${item.value}`).join(' / ')
        : '（当前没有工艺路线候选）';
    return [
        {
            id: 'form.setMany',
            label: '设置工艺路线',
            group: 'form' as const,
            ...writeDisabled,
            params: [{
                name: 'values',
                type: 'object' as const,
                required: true,
                hint: `可设 SewProcessWorkID（工艺路线 ID）。候选：${routeHint}`,
                options: routeOptions,
            }],
        },
        {
            id: 'materials.update',
            label: '改 BOM 行的若干格',
            group: 'form' as const,
            ...writeDisabled,
            params: [
                {name: 'rowId', type: 'text' as const, required: true, hint: 'BOM 行的 __key'},
                {
                    name: 'values',
                    type: 'object' as const,
                    required: true,
                    hint: `字段 → 新值（对象或 JSON）。可写：${MATERIAL_WRITABLE_FIELDS.join(' / ')}`,
                },
            ],
        },
        {
            id: 'materials.add',
            label: '新增 BOM 行',
            group: 'form' as const,
            ...writeDisabled,
            params: [
                {
                    name: 'values',
                    type: 'object' as const,
                    hint: `新行字段。可写：${MATERIAL_WRITABLE_FIELDS.join(' / ')}；给 MaterialCode 会自动带出其余物料字段`,
                },
                {name: 'afterRowId', type: 'text' as const, hint: '插在这一行后面；不传则接在最后一条数据行后'},
            ],
        },
        {
            id: 'materials.remove',
            label: '删除 BOM 行',
            group: 'form' as const,
            danger: true,
            ...writeDisabled,
            params: [{name: 'rowId', type: 'text' as const, required: true, hint: 'BOM 行的 __key'}],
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

export function createSewProcessDetailBridge(
    read: () => SewProcessDetailBridgeContext,
): UIBridgeHost {
    const snapshot = (): UISnapshotData => {
        const ctx = read();
        const formState = ctx.form()?.state();
        const reason = ctx.error || '详情数据尚未加载';
        return {
            view: ctx.view,
            title: `生产管理 > 缝制工艺 > ${ctx.title}`,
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
                ...detailWriteActions(ctx),
            ],
            query: [],
            tables: [
                ctx.detail
                    ? table('order', 'SewProcessID', ORDER_COLUMNS, [ctx.detail])
                    : unreadableTable('order', 'SewProcessID', ORDER_COLUMNS, reason),
                ctx.detail
                    ? table('materials', '__key', MATERIAL_COLUMNS, formState?.materials ?? [])
                    : unreadableTable('materials', '__key', MATERIAL_COLUMNS, reason),
                ctx.detail
                    ? table('steps', '__key', STEP_COLUMNS, formState?.steps ?? [] as StepRow[])
                    : unreadableTable('steps', '__key', STEP_COLUMNS, reason),
            ],
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {};
    flattenCommands(read().commands).forEach((item) => {
        handlers[item.key] = (params, execCtx) => runLeaf(read().commands, item.key, params, execCtx);
    });

    handlers['form.setMany'] = (params) => {
        const ctx = read();
        const form = requireEditing(ctx);
        const values = parseValues(params.values);
        if (!values) throw new Error('需要 values：{"SewProcessWorkID":"工艺路线ID"}（对象或 JSON）');
        const unknown = Object.keys(values).filter((key) => key !== 'SewProcessWorkID');
        if (unknown.length > 0) {
            throw new Error(`本页可写字段只有 SewProcessWorkID；不认识：${unknown.join('、')}`);
        }
        if (!('SewProcessWorkID' in values)) throw new Error('values 里缺少 SewProcessWorkID');
        const next = toStringOrEmpty(values.SewProcessWorkID).trim();
        const state = form.state();
        if (next && !state.workOptions.some((item) => item.value === next)) {
            throw new Error(
                `工艺路线 ${next} 不在候选里。可选：${
                    state.workOptions.map((item) => `${item.label}=${item.value}`).join(' / ') || '（当前没有候选）'
                }`,
            );
        }
        form.setWorkID(next);
        return next
            ? `已切换工艺路线 ${next}，工序明细正在同步；改完执行 edit 保存`
            : '已清空工艺路线，工序明细回到工艺自身保存的内容；改完执行 edit 保存';
    };

    handlers['materials.update'] = async (params) => {
        const ctx = read();
        const bom = requireBomTable(ctx);
        const row = requireRow(bom, params.rowId);
        const values = parseValues(params.values);
        if (!values) throw new Error('需要 values：{字段: 新值}（对象或 JSON）');
        if (Object.keys(values).length === 0) throw new Error('values 是空的，没有要改的格子');
        const {fields, notes} = await buildMaterialPatch(values, row);
        if (!bom.applyRow(row.__key, fields)) throw new Error(`改 BOM 行 ${row.__key} 失败`);
        return [
            `已改 BOM 行 rowId ${row.__key} 共 ${Object.keys(fields).length} 个字段`,
            ...notes,
            '改动只在编辑态，执行 edit 保存才入库',
        ].join('；');
    };

    handlers['materials.add'] = async (params) => {
        const ctx = read();
        const bom = requireBomTable(ctx);
        const values = parseValues(params.values) ?? {};
        if (Object.keys(values).length === 0) throw new Error('values 是空的：至少给一个字段');
        const afterRowId = toStringOrEmpty(params.afterRowId).trim();
        if (afterRowId && !bom.getRows().some((row) => row.__key === afterRowId)) {
            throw new Error(`afterRowId=${afterRowId} 不存在：现有 rowId 见 materials.rows[].__key`);
        }
        const {fields, notes} = await buildMaterialPatch(values, createBomRow('draft'));
        const rowId = bom.addRow(fields, afterRowId || undefined);
        return [
            `已新增 BOM 行 rowId ${rowId}`,
            ...notes,
            '改动只在编辑态，执行 edit 保存才入库',
        ].join('；');
    };

    handlers['materials.remove'] = async (params) => {
        const bom = requireBomTable(read());
        const row = requireRow(bom, params.rowId);
        if (!(await bom.removeRow(row.__key))) throw new Error(`删除 BOM 行 ${row.__key} 失败`);
        return `已删除 BOM 行 rowId ${row.__key}；改动只在编辑态，执行 edit 保存才入库`;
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
