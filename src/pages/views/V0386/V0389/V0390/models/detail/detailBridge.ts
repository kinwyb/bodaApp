import type {KnitProcess} from '@/api';
import {ncBaseApi} from '@/api/modules/nc/base';
import {ncMaterialApi} from '@/api/modules/nc/material';
import type {NCProductor} from '@/api/schemas/nc/NCBase';
import type {NCMaterial, NCMaterialVFree} from '@/api/schemas/nc/NCMaterial';
import {type CommandItem} from '@/components/CommandBar';
import type {UIAction, UIColumn, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {flattenCommands, flattenCommandsHandler} from "@/components/commands/flatten.ts";
import type {MaterialRow, SizeSpecRow} from '../../types';
import type {EditableTableApi} from '@/components/editable-table';
import {findPartByKeyword} from './partDirectory';
import {createMaterialRow} from './rows';

/**
 * 织造工艺「详情页签」的界面桥。
 *
 * 详情是独立页签（View = `V0386_V0389_V0390_<工艺ID>`），不是列表里的 if 分支；
 * 这个文件不叫 `bridged.ts`，因为那个名字是目录级接桥标记，一个目录只能有一个。
 */
export type KnitProcessDetailBridgeContext = {
    view: string;
    title: string;
    detail: KnitProcess | null;
    /** 明细行从表单组件实时取（它在内部 state 里维护末尾空白行与 __key） */
    sizeSpecs: () => SizeSpecRow[];
    materials: () => MaterialRow[];
    /** 当前是否处于编辑态：明细写入只在编辑态开放 */
    editing: boolean;
    sizeSpecTable: () => EditableTableApi<SizeSpecRow> | null;
    materialTable: () => EditableTableApi<MaterialRow> | null;
    error: string;
    commands: CommandItem[];
};

const GUIDE: UIGuide = {
    summary: '一张织造工艺单的详情：基本信息、尺寸规格、BOM 与织造参数，可在此保存或复制到别的款号',
    steps: [
        'order 表是当前工艺（只有一行），sizeSpecs 与 materials 是两张明细表',
        '详情默认只读，先点命令条的「编辑」才允许改字段与明细；再点一次（此时是「保存」）才入库',
        '编辑态另有「取消编辑」：会丢弃本次未保存的字段与明细改动，回到加载时的数据',
        '编辑态的明细表右键可复制 / 插入 / 上移 / 下移，移动后序号列按当前行序自动重排',
        '改明细用 sizeSpecs.update / materials.update，按 rowId（表里的 __key）定位；' +
            '加行用 sizeSpecs.add / materials.add，删行用 sizeSpecs.remove / materials.remove',
        'BOM 换物料只写 MaterialCode：名称、物料ID、规格、型号、单位由桥按 NC 物料档案一起带出；' +
            '辅助属性写名称或编码，主键自动补；供应商写编码或名称，名称与主键一起写',
        '尺寸规格写 SpecID / SpecName 任意一个时，另一个按部位档案（PartType=2）匹配后一起带出' +
            '（编码 / 名称精确优先，唯一包含也算）；匹配不到就只写所给字段',
        '「复制工艺」先按款号查候选工艺，选一条后把它的参数覆盖到当前工艺（款号 / 款名 / 部件 / 尺码 / 工艺名保留）',
    ],
    terms: {
        rowId: '明细行的 __key（见 sizeSpecs.rows / materials.rows），不是屏幕行号；排序或删除后不要沿用旧值',
        'SpecID / SpecName':
            '尺寸规格的部位编码 / 名称；只写一个时另一个按部位档案自动补（精确优先，唯一包含也算），两个都写按给定值',
        MaterialCode: 'BOM 的物料编码，是换物料的唯一入口；MaterialName / MaterialVID 等由它带出',
        'VFreeXName': 'BOM 的辅助属性列（VFree4 / 6 / 7 / 8），值必须来自这一行物料的 NC 辅助属性字典',
        Productor: '生产厂商，写编码或名称都行；ProductorID 由桥一起补',
        'Tension / ComponentVal': '张力 / 成分比，都是数字列；空值表示没填',
    },
    cautions: [
        '尺寸规格与 BOM 的末尾空白行不算数据，保存时会自动去掉',
        '物料名称 MaterialName 不可写，由 MaterialCode 带出；不要传 MaterialVID / VFreeX / ProductorID 这类内部主键',
        '辅助属性要先有物料：没有 MaterialCode 时写 VFree4Name 等会被拒绝',
        '部位档案匹配不到不会阻断保存，但编码 / 名称可能不同步；要完整回填请使用档案里存在的编码或名称',
        '明细改动只在编辑态有效，且要点「保存」（再执行一次 edit）才入库；保存时先删掉本次移除的明细，再提交主单',
        '启停 / 删除 / 同步工艺在列表页做，详情页只有编辑 / 保存 / 复制工艺 / 返回列表',
    ],
};

const ORDER_COLUMNS: UIColumn[] = [
    {field: 'KnitProcessID', title: '工艺ID'},
    {field: 'StyleCode', title: '款号'},
    {field: 'ProductName', title: '款式名称'},
    {field: 'PartName', title: '部件'},
    {field: 'PartSize', title: '尺码'},
    {field: 'KnitProcessName', title: '工艺名称'},
    {field: 'ProgramName', title: '程序名'},
    {field: 'MachineType', title: '机型'},
    {field: 'MachineSize', title: '筒径'},
    {field: 'MachinePin', title: '针数'},
    {field: 'YLRatio', title: '原料配比'},
    {field: 'OutMachineWeight', title: '下机克重'},
    {field: 'WeightAllowance', title: '克重公差值'},
    {field: 'Colors', title: '几种颜色'},
    {field: 'CustomerProductCode', title: '客款号'},
    {field: 'RouteMemo', title: '穿线要求'},
    {field: 'WorkMemo', title: '注意事项'},
    {field: 'DebugProgramName', title: '调机程序'},
    {field: 'DebugProgramWeight', title: '调机克重'},
    {field: 'OffMachineTimeVal', title: '下机时间'},
    {field: 'MachineRunSpeed', title: '机器转速'},
    {field: 'BoreSize', title: '生克罩内径'},
    {field: 'SquareWeight', title: '平方克重'},
    {field: 'SPProcess', title: '毛坯工艺'},
    {field: 'ProductColor', title: '大货颜色'},
    {field: 'Temperature', title: '温度'},
    {field: 'Humidity', title: '湿度'},
    {field: 'ProductLoss', title: '产品损耗'},
    {field: 'ND', title: '织造难度系数'},
    {field: 'Memo', title: '备注'},
];

const SIZE_COLUMNS: UIColumn[] = [
    {field: 'SpecID', title: '部位编码'},
    {field: 'SpecName', title: '部位名称'},
    {field: 'HotDownSize', title: '热下机'},
    {field: 'DyeBackSize', title: '回染尺寸'},
    {field: 'CompSize', title: '定型尺寸'},
    {field: 'Memo', title: '备注'},
    {field: 'EndProduct', title: '成品尺寸'},
    {field: 'Allowance', title: '公差'},
];

const MATERIAL_COLUMNS: UIColumn[] = [
    {field: 'MaterialCode', title: '原料编码'},
    {field: 'MaterialName', title: '原材料'},
    {field: 'VFree4Name', title: '批号/规格'},
    {field: 'VFree6Name', title: '颜色'},
    {field: 'VFree7Name', title: '捻向'},
    {field: 'VFree8Name', title: '特性'},
    {field: 'Productor', title: '生产厂商'},
    {field: 'Tension', title: '张力'},
    {field: 'ComponentVal', title: '成分比(%)'},
];

/** 尺寸规格行里 agent 可写的列；序号由表格重排，主键 / 时间戳不可写 */
const SIZE_WRITABLE_FIELDS = [
    'SpecID',
    'SpecName',
    'HotDownSize',
    'DyeBackSize',
    'CompSize',
    'Memo',
    'EndProduct',
    'Allowance',
] as const;

const SIZE_PART_HINT =
    'SpecID / SpecName 只写一个时，另一个按部位档案自动补（精确优先，唯一包含也算）；两个都写按给定值';

/** BOM 行里 agent 可写的列；MaterialName 与各类主键由桥带出 */
const MATERIAL_WRITABLE_FIELDS = [
    'MaterialCode',
    'VFree4Name',
    'VFree6Name',
    'VFree7Name',
    'VFree8Name',
    'Productor',
    'Tension',
    'ComponentVal',
] as const;

/** 辅助属性列 → NC 字典字段名（与 MaterialTable 的编辑器同一口径） */
const MATERIAL_VFREE_FIELDS: Record<string, string> = {
    VFree4Name: 'vfree4',
    VFree6Name: 'vfree6',
    VFree7Name: 'vfree7',
    VFree8Name: 'vfree8',
};

/** 换物料时旧物料的辅助属性全部失效 */
const MATERIAL_VFREE_CLEAR: Partial<MaterialRow> = {
    VFree4Name: '',
    VFree4: '',
    VFree6Name: '',
    VFree6: '',
    VFree7Name: '',
    VFree7: '',
    VFree8Name: '',
    VFree8: '',
};

/** BOM 里的数字列（schema 仍按字符串提交，但不接受非数字） */
const MATERIAL_NUMERIC_FIELDS = new Set(['Tension', 'ComponentVal']);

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

function describeOptions(names: string[]): string {
    if (names.length === 0) return '（当前没有候选）';
    return names.length <= 20 ? names.join(' / ') : `${names.slice(0, 20).join(' / ')} 等 ${names.length} 个`;
}

function requireSizeTable(ctx: KnitProcessDetailBridgeContext): EditableTableApi<SizeSpecRow> {
    if (!ctx.detail) throw new Error('详情数据还没加载');
    if (!ctx.editing) throw new Error(READONLY_REASON);
    const table = ctx.sizeSpecTable();
    if (!table) throw new Error('尺寸规格表还没渲染出来：稍后重试');
    return table;
}

function requireMaterialTable(ctx: KnitProcessDetailBridgeContext): EditableTableApi<MaterialRow> {
    if (!ctx.detail) throw new Error('详情数据还没加载');
    if (!ctx.editing) throw new Error(READONLY_REASON);
    const table = ctx.materialTable();
    if (!table) throw new Error('BOM 表还没渲染出来：稍后重试');
    return table;
}

function requireRow<TRow extends {__key: string}>(
    table: EditableTableApi<TRow>,
    rowId: unknown,
): TRow {
    const key = toStringOrEmpty(rowId).trim();
    if (!key) throw new Error('需要 rowId：取表 rows[].__key（不是行号）');
    const rows = table.getRows();
    const row = rows.find((item) => item.__key === key);
    if (!row) {
        throw new Error(
            `没有 rowId=${key} 的行。现有 rowId：${rows.map((item) => item.__key).join('、') || '（这张表还没有数据行）'}`,
        );
    }
    return row;
}

function pickSizePatch(values: Record<string, unknown>): Partial<SizeSpecRow> {
    const patch: Record<string, string> = {};
    Object.entries(values).forEach(([field, value]) => {
        if (!(SIZE_WRITABLE_FIELDS as readonly string[]).includes(field)) {
            throw new Error(
                `尺寸规格里没有可写的列「${field}」。可写：${SIZE_WRITABLE_FIELDS.join(' / ')}`,
            );
        }
        patch[field] = toStringOrEmpty(value);
    });
    return patch as Partial<SizeSpecRow>;
}

/** 尺寸规格写部位编码或名称时，按部位档案把另一个字段一起补上；匹配不到保留原值 */
async function resolveSizePartPatch(
    patch: Partial<SizeSpecRow>,
): Promise<{patch: Partial<SizeSpecRow>; note?: string}> {
    const code = toStringOrEmpty(patch.SpecID).trim();
    const name = toStringOrEmpty(patch.SpecName).trim();
    // 两个字段都给了明确值，尊重调用方；只给一个时才查档案补另一个
    if (code && name) return {patch};
    const keyword = code || name;
    if (!keyword) return {patch};
    const hit = await findPartByKeyword(keyword).catch(() => {
        throw new Error(`部位「${keyword}」查库失败（网络 / 后端），稍后重试`);
    });
    if (!hit) return {patch, note: `未找到部位「${keyword}」，只写入所给字段`};
    return {
        patch: {
            ...patch,
            SpecID: toStringOrEmpty(hit.Code),
            SpecName: toStringOrEmpty(hit.Name),
        },
        note: `已按部位档案带出编码「${toStringOrEmpty(hit.Code)}」与名称「${toStringOrEmpty(hit.Name)}」`,
    };
}

/** 物料档案 → 行上要一起换的整套字段 */
function materialFields(material: NCMaterial): Partial<MaterialRow> {
    return {
        MaterialCode: toStringOrEmpty(material.code),
        MaterialVID: toStringOrEmpty(material.pk_material),
        MaterialName: toStringOrEmpty(material.name),
        MaterialSpec: toStringOrEmpty(material.materialspec),
        MaterialType: toStringOrEmpty(material.materialtype),
        Unit: toStringOrEmpty(material.measdoc),
        UnitID: toStringOrEmpty(material.pk_measdoc),
    };
}

/** 辅助属性：名称换成「名称 + 字典主键」两列 */
async function resolveVFree(
    row: Record<string, unknown>,
    field: string,
    value: unknown,
): Promise<Partial<MaterialRow>> {
    const idField = field.replace(/Name$/, '');
    const keyword = toStringOrEmpty(value).trim();
    if (!keyword) return {[field]: '', [idField]: ''} as Partial<MaterialRow>;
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
    } as Partial<MaterialRow>;
}

/** 供应商：名称 + 基础档案主键一起写 */
async function resolveProductor(value: unknown): Promise<Partial<MaterialRow>> {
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

/**
 * BOM 行的一批改动 → 真正要写的字段。
 *
 * 物料先解析：辅助属性挂在这一行的物料上，同一批里既换物料又改 VFree 时必须按新物料查字典。
 */
async function buildMaterialPatch(
    values: Record<string, unknown>,
    baseRow: Record<string, unknown>,
): Promise<{fields: Partial<MaterialRow>; notes: string[]}> {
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
                '（物料名称由 MaterialCode 带出）',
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
            if (toStringOrEmpty(baseRow.MaterialVID) && toStringOrEmpty(baseRow.MaterialVID) !== toStringOrEmpty(material.pk_material)) {
                Object.assign(fields, MATERIAL_VFREE_CLEAR);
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
        if (MATERIAL_NUMERIC_FIELDS.has(field)) {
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
    return {fields: fields as Partial<MaterialRow>, notes};
}

function writeActionState(ctx: KnitProcessDetailBridgeContext): Pick<UIAction, 'disabled' | 'disabledReason'> {
    if (!ctx.detail) return {disabled: true, disabledReason: '详情数据还没加载'};
    if (!ctx.editing) return {disabled: true, disabledReason: READONLY_REASON};
    return {};
}

/** 两张明细表的写入命令；只读时也列出来，让模型知道需要先进入编辑态 */
function detailWriteActions(ctx: KnitProcessDetailBridgeContext): UIAction[] {
    const state = writeActionState(ctx);
    return [
        {
            id: 'sizeSpecs.update',
            label: '改尺寸规格行的若干格',
            group: 'form',
            ...state,
            params: [
                {name: 'rowId', type: 'text', required: true, hint: '行的 __key（见 sizeSpecs.rows[].__key），不是行号'},
                {
                    name: 'values',
                    type: 'object',
                    required: true,
                    hint:
                        `字段 → 新值（对象或 JSON 字符串）。可写：${SIZE_WRITABLE_FIELDS.join(' / ')}。` +
                        SIZE_PART_HINT,
                },
            ],
        },
        {
            id: 'sizeSpecs.add',
            label: '新增尺寸规格行',
            group: 'form',
            ...state,
            params: [
                {
                    name: 'values',
                    type: 'object',
                    hint: `新行字段。可写：${SIZE_WRITABLE_FIELDS.join(' / ')}。${SIZE_PART_HINT}`,
                },
                {name: 'afterRowId', type: 'text', hint: '插在这一行后面；不给就接在最后一条数据行后面'},
            ],
        },
        {
            id: 'sizeSpecs.remove',
            label: '删除尺寸规格行',
            group: 'form',
            ...state,
            params: [{name: 'rowId', type: 'text', required: true, hint: '行的 __key'}],
        },
        {
            id: 'materials.update',
            label: '改 BOM 行的若干格',
            group: 'form',
            ...state,
            params: [
                {name: 'rowId', type: 'text', required: true, hint: '行的 __key（见 materials.rows[].__key），不是行号'},
                {
                    name: 'values',
                    type: 'object',
                    required: true,
                    hint:
                        `字段 → 新值（对象或 JSON 字符串）。可写：${MATERIAL_WRITABLE_FIELDS.join(' / ')}。` +
                        '写 MaterialCode 会按物料档案带出名称 / ID / 规格 / 单位；' +
                        'VFreeXName 写名称或编码，主键自动补；Productor 写供应商编码或名称，主键自动补；' +
                        'Tension / ComponentVal 只接受数字',
                },
            ],
        },
        {
            id: 'materials.add',
            label: '新增 BOM 行',
            group: 'form',
            ...state,
            params: [
                {
                    name: 'values',
                    type: 'object',
                    hint: `新行字段。可写：${MATERIAL_WRITABLE_FIELDS.join(' / ')}；只给 MaterialCode 也会带出其余物料字段`,
                },
                {name: 'afterRowId', type: 'text', hint: '插在这一行后面；不给就接在最后一条数据行后面'},
            ],
        },
        {
            id: 'materials.remove',
            label: '删除 BOM 行',
            group: 'form',
            ...state,
            params: [{name: 'rowId', type: 'text', required: true, hint: '行的 __key'}],
        },
    ];
}

function table<T extends object>(name: string, rowKey: string, columns: UIColumn[], rows: readonly T[]) {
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

/** 数据没到时的占位表：让模型知道「读不到」而不是「这张单没有明细」 */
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

export function createKnitProcessDetailBridge(getContext: () => KnitProcessDetailBridgeContext): UIBridgeHost {
    // 必须每次读最新 context：commands / 明细行会随用户操作变化，桥本身只创建一次
    const read = getContext;

    const snapshot = (): UISnapshotData => {
        const current = read();
        const detail = current.detail;
        const reason = current.error || '详情数据尚未加载';
        return {
            view: current.view,
            title: current.title,
            mode: 'detail',
            guide: GUIDE,
            actions: [
                ...flattenCommands(current.commands).map((item) => ({
                    id: item.key,
                    label: item.label,
                    disabled: item.disabled ?? false,
                })),
                ...detailWriteActions(current),
            ],
            query: [],
            tables: [
                detail
                    ? table('order', 'KnitProcessID', ORDER_COLUMNS, [detail])
                    : unreadableTable('order', 'KnitProcessID', ORDER_COLUMNS, reason),
                detail
                    ? table('sizeSpecs', '__key', SIZE_COLUMNS, current.sizeSpecs())
                    : unreadableTable('sizeSpecs', '__key', SIZE_COLUMNS, reason),
                detail
                    ? table('materials', '__key', MATERIAL_COLUMNS, current.materials())
                    : unreadableTable('materials', '__key', MATERIAL_COLUMNS, reason),
            ],
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {};
    flattenCommandsHandler(read().commands, handlers);

    handlers['sizeSpecs.update'] = async (params) => {
        const ctx = read();
        const table = requireSizeTable(ctx);
        const row = requireRow(table, params.rowId);
        const values = parseValues(params.values);
        if (!values) throw new Error('需要 values：{字段: 新值}（对象或 JSON 字符串）');
        const patch = pickSizePatch(values);
        if (Object.keys(patch).length === 0) throw new Error('values 是空的，没有要改的格子');
        const resolved = await resolveSizePartPatch(patch);
        if (!read().editing) throw new Error(READONLY_REASON);
        if (!table.applyRow(row.__key, resolved.patch)) {
            throw new Error(`尺寸规格行 ${row.__key} 已不在表里：重新读取 rows 后再试`);
        }
        return [
            `已改尺寸规格行 rowId ${row.__key} 共 ${Object.keys(resolved.patch).length} 个字段`,
            resolved.note,
            '改动只在编辑态里，执行 edit 保存才入库',
        ].filter((part): part is string => Boolean(part)).join('；');
    };

    handlers['sizeSpecs.add'] = async (params) => {
        const ctx = read();
        const table = requireSizeTable(ctx);
        const values = parseValues(params.values) ?? {};
        if (Object.keys(values).length === 0) throw new Error('values 是空的：至少要给一个字段');
        const afterRowId = toStringOrEmpty(params.afterRowId).trim();
        if (afterRowId && !table.getRows().some((row) => row.__key === afterRowId)) {
            throw new Error(`afterRowId=${afterRowId} 这一行不存在：现有 rowId 见 sizeSpecs.rows[].__key`);
        }
        const resolved = await resolveSizePartPatch(pickSizePatch(values));
        if (!read().editing) throw new Error(READONLY_REASON);
        const rowId = table.addRow(resolved.patch, afterRowId || undefined);
        return [
            `已新增尺寸规格行 rowId ${rowId}`,
            resolved.note,
            '改动只在编辑态里，执行 edit 保存才入库',
        ].filter((part): part is string => Boolean(part)).join('；');
    };

    handlers['sizeSpecs.remove'] = async (params) => {
        const ctx = read();
        const table = requireSizeTable(ctx);
        const row = requireRow(table, params.rowId);
        if (!(await table.removeRow(row.__key))) throw new Error(`删除尺寸规格行 ${row.__key} 失败`);
        return `已删除尺寸规格行 rowId ${row.__key}；改动只在编辑态里，执行 edit 保存才入库`;
    };

    handlers['materials.update'] = async (params) => {
        const ctx = read();
        const table = requireMaterialTable(ctx);
        const row = requireRow(table, params.rowId);
        const values = parseValues(params.values);
        if (!values) throw new Error('需要 values：{字段: 新值}（对象或 JSON 字符串）');
        if (Object.keys(values).length === 0) throw new Error('values 是空的，没有要改的格子');
        const {fields, notes} = await buildMaterialPatch(values, row);
        if (Object.keys(fields).length === 0) return '没有要改的格子';
        table.applyRow(row.__key, fields);
        return [
            `已改 BOM 行 rowId ${row.__key} 共 ${Object.keys(fields).length} 个字段`,
            ...notes,
            '改动只在编辑态里，执行 edit 保存才入库',
        ].join('；');
    };

    handlers['materials.add'] = async (params) => {
        const ctx = read();
        const table = requireMaterialTable(ctx);
        const values = parseValues(params.values) ?? {};
        if (Object.keys(values).length === 0) throw new Error('values 是空的：至少要给一个字段');
        const afterRowId = toStringOrEmpty(params.afterRowId).trim();
        if (afterRowId && !table.getRows().some((row) => row.__key === afterRowId)) {
            throw new Error(`afterRowId=${afterRowId} 这一行不存在：现有 rowId 见 materials.rows[].__key`);
        }
        const {fields, notes} = await buildMaterialPatch(values, createMaterialRow('draft'));
        const rowId = table.addRow(fields, afterRowId || undefined);
        return [
            `已新增 BOM 行 rowId ${rowId}`,
            ...notes,
            '改动只在编辑态里，执行 edit 保存才入库',
        ].join('；');
    };

    handlers['materials.remove'] = async (params) => {
        const ctx = read();
        const table = requireMaterialTable(ctx);
        const row = requireRow(table, params.rowId);
        if (!(await table.removeRow(row.__key))) throw new Error(`删除 BOM 行 ${row.__key} 失败`);
        return `已删除 BOM 行 rowId ${row.__key}；改动只在编辑态里，执行 edit 保存才入库`;
    };

    return {snapshot, handlers, ready: () => read().detail !== null};
}
