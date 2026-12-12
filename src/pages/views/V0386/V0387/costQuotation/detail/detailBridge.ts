import type {QuotationMode} from '@/api';
import {ncBaseApi} from '@/api/modules/nc/base';
import {ncMaterialApi} from '@/api/modules/nc/material';
import {ErrorMessage} from '@/api/request';
import type {CommandItem} from '@/components/CommandBar';
import {flattenCommands, flattenCommandsHandler} from '@/components/commands/flatten';
import type {UIAction, UIActionParam, UIColumn, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {DYE_ITEMS, ND_LIST, OTHER_ITEMS} from '../constants';
import type {QuotationRows, QuotationTables} from '../types';

/**
 * 报价详情页签的界面桥（销售 / 财务共用）。
 *
 * 详情是独立页签（View = `<列表 View>_<CostID>`），这个文件不叫 `bridged.ts`：
 * 那个名字是目录级接桥标记，一个页面目录只能有一个。
 */

export type QuotationDetailBridgeContext = {
    view: string;
    mode: QuotationMode;
    detail: Record<string, unknown> | null;
    editing: boolean;
    rows: () => QuotationRows | null;
    tables: () => QuotationTables | null;
    /** 写基本信息（OrderCode / Weight / Gs / KnitND / OrderQty），由 QuotationForm 执行联动 */
    setOrder: (patch: Record<string, unknown>) => boolean;
    commands: CommandItem[];
    error: string;
};

/** 可写入的明细表（单行表不支持增删） */
const EDITABLE_TABLES = ['KnitCost', 'SewCost', 'PackCost', 'DyeCost', 'OtherCost', 'ManagerCost'] as const;
/** 可增删的明细表：经营费用行由后端固定，只允许改比例 / 备注 */
const ADDABLE_TABLES = ['KnitCost', 'SewCost', 'PackCost', 'DyeCost', 'OtherCost'] as const;
const SINGLE_TABLES = ['WorkerCost', 'RunCost'] as const;

type EditableTableName = typeof EDITABLE_TABLES[number] | typeof SINGLE_TABLES[number];

/** 各表 agent 可写的字段（与界面上的可编辑列对齐） */
const WRITABLE: Record<EditableTableName, readonly string[]> = {
    KnitCost: ['MaterialCode', 'NX', 'BatchNo', 'Productor', 'Qty', 'Rate', 'Sunhao', 'Price'],
    SewCost: ['MaterialCode', 'Color', 'Qty', 'Unit', 'Sunhao', 'Price', 'Memo'],
    PackCost: ['MaterialCode', 'Color', 'Qty', 'Unit', 'Sunhao', 'Price', 'Memo'],
    DyeCost: ['DyeName', 'Color', 'Price', 'Sunhao', 'Memo'],
    OtherCost: ['CostName', 'Cost', 'Memo'],
    ManagerCost: ['Value', 'Memo'],
    WorkerCost: ['Knit', 'SewPower', 'Sew', 'Pack', 'Check', 'Manage', 'Loss', 'Memo'],
    RunCost: ['Sum', 'Memo'],
};

const ORDER_FIELDS = ['OrderCode', 'Weight', 'Gs', 'KnitND', 'OrderQty'] as const;

const READONLY_REASON = '详情默认只读：先执行命令 edit 进入编辑态再改，改完再执行一次 edit 保存';

const ORDER_COLUMNS: UIColumn[] = [
    {field: 'CostID', title: '报价单ID'},
    {field: 'DesignStyleID', title: '来源单据号'},
    {field: 'StyleCode', title: '款号'},
    {field: 'ProductName', title: '款式名称'},
    {field: 'Customer', title: '客户'},
    {field: 'OrderCode', title: '订单号'},
    {field: 'DesignTypeName', title: '样品类别'},
    {field: 'ProductType', title: '产品类别'},
    {field: 'WorkPlace', title: '生产基地'},
    {field: 'Color', title: '颜色'},
    {field: 'Size', title: '报价尺码'},
    {field: 'Weight', title: '下机克重'},
    {field: 'Gs', title: '下机时间'},
    {field: 'KnitND', title: '难度系数'},
    {field: 'OrderQty', title: '订单总数'},
    {field: 'IsCheck', title: '是否提交'},
    {field: 'IsAudit', title: '是否审核'},
    {field: 'CreateUser', title: '创建人'},
    {field: 'CreateTime', title: '创建时间'},
    {field: 'BaseCost', title: '生产成本合计'},
];

const KNIT_COLUMNS: UIColumn[] = [
    {field: 'MaterialCode', title: '原料编码'},
    {field: 'MaterialName', title: '原料材料'},
    {field: 'NX', title: '捻向'},
    {field: 'BatchNo', title: '批号'},
    {field: 'Productor', title: '供应商'},
    {field: 'Qty', title: '克重'},
    {field: 'Rate', title: '比例'},
    {field: 'Sunhao', title: '损耗(%)'},
    {field: 'Price', title: '价格'},
    {field: 'Unit', title: '单位'},
    {field: 'Cost', title: '材料成本'},
];

const SEW_COLUMNS: UIColumn[] = [
    {field: 'MaterialCode', title: '物料编码'},
    {field: 'MaterialName', title: '缝制物料'},
    {field: 'Color', title: '颜色'},
    {field: 'Qty', title: '单件用量'},
    {field: 'Unit', title: '单位'},
    {field: 'Sunhao', title: '损耗(%)'},
    {field: 'Price', title: '价格'},
    {field: 'Cost', title: '材料成本'},
    {field: 'Memo', title: '备注'},
];

const PACK_COLUMNS: UIColumn[] = SEW_COLUMNS.map((column) => (
    column.field === 'MaterialName' ? {...column, title: '包装辅料'} : column
));

const DYE_COLUMNS: UIColumn[] = [
    {field: 'DyeName', title: '染色处理'},
    {field: 'Color', title: '颜色'},
    {field: 'Price', title: '单价'},
    {field: 'Weight', title: '克重(g)'},
    {field: 'Sunhao', title: '损耗(%)'},
    {field: 'Cost', title: '染色成本'},
    {field: 'Memo', title: '备注'},
];

const OTHER_COLUMNS: UIColumn[] = [
    {field: 'CostName', title: '其他项目'},
    {field: 'Cost', title: '金额'},
    {field: 'Memo', title: '备注'},
];

const WORKER_COLUMNS: UIColumn[] = [
    {field: 'Knit', title: '织造'},
    {field: 'SewPower', title: '缝制倍率'},
    {field: 'Sew', title: '缝制'},
    {field: 'Pack', title: '包装'},
    {field: 'Check', title: '检验'},
    {field: 'Manage', title: '生产管理费'},
    {field: 'Loss', title: '损耗%'},
    {field: 'Cost', title: '工资成本'},
    {field: 'Memo', title: '备注'},
];

const RUN_COLUMNS: UIColumn[] = [
    {field: 'ZJ', title: '折旧'},
    {field: 'Machine', title: '机物料'},
    {field: 'WatherPower', title: '水电'},
    {field: 'LYRate', title: '利用率'},
    {field: 'Sum', title: '小计'},
    {field: 'DayNum', title: '每天产量'},
    {field: 'Cost', title: '制造成本'},
    {field: 'Memo', title: '备注'},
];

const MANAGER_COLUMNS: UIColumn[] = [
    {field: 'ManagerName', title: '费用类型'},
    {field: 'Value', title: '比例(%)'},
    {field: 'Cost', title: '费用合计'},
    {field: 'Memo', title: '备注'},
];

const GUIDE: UIGuide = {
    summary: '一张销售/财务报价单的详情：基本信息 + 织造/缝制/包装/染色/其他费用/工序工资/制造费用/经营费用',
    steps: [
        'order 表是当前报价单（只有一行）；其余 8 张表是各段成本明细',
        '详情默认只读，先执行命令 edit 才允许改字段与明细；再执行一次 edit（此时按钮是「保存」）才入库',
        '编辑态另有命令 cancelEdit：丢弃本次未保存的改动，回到加载时的数据',
        '改明细用 items.update（table + rowId + values）；KnitCost / SewCost / PackCost / DyeCost / OtherCost ' +
            '还能 items.add / items.remove，经营费用（ManagerCost）行由后端固定、不支持增删；rowId 是 __key，不是屏幕行号',
        '材料成本 / 工资成本 / 制造成本 / 费用合计是算出来的列，不手填；改价格、用量、损耗就会跟着变',
        '改基本信息（OrderCode / Weight / Gs / KnitND / OrderQty）用 order.set；提交财务用命令 check，审核用 audit',
    ],
    terms: {
        rowId: '明细行的 __key（见各表 rows[].__key），排序或删除后不要沿用旧值',
        MaterialCode: '物料编码，是换物料的唯一入口；桥写它会按 NC 物料档案带出名称 / 单位 / 物料ID',
        Productor: '供应商名称或编码；桥写它会按 NC 供应商档案带出主键',
        'Sunhao': '损耗百分比，填 4 表示 4%',
        'Qty': '织造是克重、缝制/包装是单件用量',
        'DyeName': '染色处理项目，必须是染色项目候选里的名字',
        'CostName': '其他费用项目，必须是固定候选（预蒸定型 / 经费运费 / 测试费 / 验货费 / 其他）',
    },
    cautions: [
        '明细末尾的空白行不算数据，保存时会自动去掉',
        '销售报价提交（IsCheck）后不允许再保存；要改先收回提交',
        '财务报价由销售报价生成，没有提交/收回这一步',
        '成本列（Cost）不用传，界面按公式重算后随整单提交',
        '经营费用（ManagerCost）的「费用合计」按上一行计算值滚动；桥只允许改 Value / Memo',
        '导出取后端已保存的数据；编辑中尚未保存的改动不会进入导出文件',
        '已审核的报价不能提交或收回提交；未提交的报价不能审核',
    ],
};

function tableOf(name: string, rowKey: string, columns: UIColumn[], rows: readonly object[]) {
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

function parseValues(raw: unknown): Record<string, unknown> | null {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'object') return raw as Record<string, unknown>;
    try {
        const parsed = JSON.parse(String(raw));
        return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
    } catch {
        return null;
    }
}

function pickPatch(name: EditableTableName, values: Record<string, unknown>): Record<string, unknown> {
    const allowed = WRITABLE[name];
    const patch: Record<string, unknown> = {};
    const ignored: string[] = [];
    Object.entries(values).forEach(([field, value]) => {
        if (allowed.includes(field)) patch[field] = value;
        else ignored.push(field);
    });
    if (Object.keys(patch).length === 0) {
        throw new Error(`这一张表没有可写的字段：${ignored.join(' / ') || '（空）'}；可写：${allowed.join(' / ')}`);
    }
    return patch;
}

/** 只把 `order` 表声明的列投影出来，避免把整份 SaleCost（连嵌套明细）塞进快照 */
function pickOrderRow(detail: Record<string, unknown>): Record<string, unknown> {
    const row: Record<string, unknown> = {};
    ORDER_COLUMNS.forEach((column) => {
        row[column.field] = detail[column.field];
    });
    return row;
}

const text = (value: unknown): string => toStringOrEmpty(value).trim();

/** 按物料编码取 NC 物料档案，回填名称 / 单位 / 主键；空串表示清空该行物料 */
async function resolveMaterialFields(code: string): Promise<Record<string, unknown>> {
    if (!code) {
        return {MaterialCode: '', MaterialVID: '', MaterialName: '', Unit: ''};
    }
    let materials;
    try {
        materials = (await ncMaterialApi.query({code})).data ?? [];
    } catch (error) {
        throw new Error(ErrorMessage(error, '物料查询失败'));
    }
    const material = materials.find((item) => text(item.code) === code) ?? materials[0];
    if (!material) throw new Error(`未找到物料：${code}`);
    return {
        MaterialCode: material.code,
        MaterialVID: material.pk_material,
        MaterialName: material.name,
        Unit: material.measdoc,
    };
}

/** 供应商写名称或编码都行，主键由档案带出 */
async function resolveProductorFields(value: string): Promise<Record<string, unknown>> {
    if (!value) return {Productor: '', ProductorID: ''};
    let list;
    try {
        list = (await ncBaseApi.productor()).data ?? [];
    } catch (error) {
        throw new Error(ErrorMessage(error, '供应商查询失败'));
    }
    const matched = list.find((item) => text(item.code) === value || text(item.name) === value);
    if (!matched) throw new Error(`未找到供应商：${value}`);
    return {Productor: matched.name, ProductorID: matched.pk_defdoc};
}

const DYE_NAMES = [...new Set(DYE_ITEMS.map((item) => item.ProjectName))];

/** 染色项目必须是候选里的名字；选中后颜色 / 单价按界面规则带出 */
function resolveDyeFields(value: string): Record<string, unknown> {
    if (!value) return {DyeName: '', Color: '', Price: ''};
    const item = DYE_ITEMS.find((dye) => dye.ProjectName === value);
    if (!item) throw new Error(`染色处理只能是：${DYE_NAMES.join(' / ')}`);
    return {DyeName: item.ProjectName, Color: item.ColorRate, Price: String(item.Price)};
}

/** 其他费用项目是固定候选 */
function resolveOtherFields(value: string): Record<string, unknown> {
    if (!value) return {CostName: ''};
    if (!OTHER_ITEMS.includes(value)) throw new Error(`其他费用项目只能是：${OTHER_ITEMS.join(' / ')}`);
    return {CostName: value};
}

/**
 * 把 agent 的原始 values 补成「界面点一次会得到的完整行」。
 *
 * 物料 / 供应商 / 染色项 / 其他费用在界面上都是「选一个值，同时带出隐藏主键或价格」，
 * 只写可见字段会让保存按旧 MaterialVID 落库。这里按同一套规则解析；
 * 显式传了的字段最后覆盖解析结果（例如同时给 DyeName 和 Price，Price 以传入值为准）。
 */
async function resolveDerived(
    name: EditableTableName,
    patch: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    const derived: Record<string, unknown> = {};
    if ((name === 'KnitCost' || name === 'SewCost' || name === 'PackCost') && patch.MaterialCode !== undefined) {
        Object.assign(derived, await resolveMaterialFields(text(patch.MaterialCode)));
    }
    if (name === 'KnitCost' && patch.Productor !== undefined) {
        Object.assign(derived, await resolveProductorFields(text(patch.Productor)));
    }
    if (name === 'DyeCost' && patch.DyeName !== undefined) {
        Object.assign(derived, resolveDyeFields(text(patch.DyeName)));
    }
    if (name === 'OtherCost' && patch.CostName !== undefined) {
        Object.assign(derived, resolveOtherFields(text(patch.CostName)));
    }
    return {...derived, ...patch};
}

const ORDER_PARAMS: UIActionParam[] = [
    {name: 'OrderCode', type: 'text', hint: '订单号'},
    {name: 'Weight', type: 'number', hint: '下机克重'},
    {name: 'Gs', type: 'number', hint: '下机时间（秒）'},
    {name: 'KnitND', type: 'select', options: [...ND_LIST], hint: '难度系数'},
    {name: 'OrderQty', type: 'number', hint: '订单总数'},
];

/**
 * 明细写命令的目录。
 *
 * `handlers` 里注册了还不够：桥执行 `ui_act` 前会先在 `snapshot().actions` 里找命令，
 * 只写 handler 不写 action 的话模型永远调不到（见 ui-bridge/handler.ts 的动作查找）。
 */
function writeActions(current: QuotationDetailBridgeContext): UIAction[] {
    const editing = current.editing;
    const readonlyReason = editing ? undefined : READONLY_REASON;
    const saleChecked = current.mode === 'sale' && Boolean(current.detail?.IsCheck);
    return [
        {
            id: 'order.set',
            label: '修改报价单基本信息',
            group: 'form',
            effect: 'action',
            disabled: !editing || saleChecked,
            disabledReason: !editing ? READONLY_REASON : saleChecked ? '已提交，不可以编辑保存' : undefined,
            params: ORDER_PARAMS,
        },
        {
            id: 'items.update',
            label: '修改明细行的若干字段',
            group: 'form',
            effect: 'action',
            disabled: !editing,
            disabledReason: readonlyReason,
            params: [
                {
                    name: 'table',
                    type: 'select',
                    required: true,
                    options: [...EDITABLE_TABLES, ...SINGLE_TABLES],
                    hint: '明细表名；单行表（WorkerCost / RunCost）也支持改',
                },
                {name: 'rowId', type: 'text', required: true, hint: '行的 __key（见 <table>.rows[].__key），不是行号'},
                {
                    name: 'values',
                    type: 'object',
                    required: true,
                    hint: '字段 → 新值（对象或 JSON 字符串）。写 MaterialCode / Productor / DyeName / CostName 会按界面规则带出关联字段',
                },
            ],
        },
        {
            id: 'items.add',
            label: '新增明细行',
            group: 'form',
            effect: 'action',
            disabled: !editing,
            disabledReason: readonlyReason,
            params: [
                {
                    name: 'table',
                    type: 'select',
                    required: true,
                    options: [...ADDABLE_TABLES],
                    hint: '经营费用（ManagerCost）行由后端固定，不支持新增',
                },
                {name: 'values', type: 'object', required: true, hint: '新行字段（字段 → 新值）'},
                {name: 'afterRowId', type: 'text', hint: '插在这一行后面；不给就接在最后一条数据行后面'},
            ],
        },
        {
            id: 'items.remove',
            label: '删除明细行',
            group: 'form',
            effect: 'action',
            disabled: !editing,
            disabledReason: readonlyReason,
            params: [
                {
                    name: 'table',
                    type: 'select',
                    required: true,
                    options: [...ADDABLE_TABLES],
                    hint: '经营费用（ManagerCost）行由后端固定，不支持删除',
                },
                {name: 'rowId', type: 'text', required: true, hint: '行的 __key'},
            ],
        },
    ];
}

export function createQuotationDetailBridge(getContext: () => QuotationDetailBridgeContext): UIBridgeHost {
    // 每次读最新 context：commands / 明细行会随用户操作变化，桥本身只创建一次
    const read = getContext;

    const requireTable = (name: string) => {
        const ctx = read();
        if (!ctx.editing) throw new Error(READONLY_REASON);
        if (!EDITABLE_TABLES.includes(name as never) && !SINGLE_TABLES.includes(name as never)) {
            throw new Error(`没有这张明细表：${name}`);
        }
        const tables = ctx.tables();
        if (!tables) throw new Error('表单还没加载完');
        const api = tables[name as EditableTableName];
        if (!api) throw new Error(`${name} 表还没挂载`);
        return api;
    };

    const snapshot = (): UISnapshotData => {
        const current = read();
        const detail = current.detail;
        const rows = current.rows();
        const reason = current.error || '详情数据尚未加载';
        const tables = detail && rows
            ? [
                tableOf('order', 'CostID', ORDER_COLUMNS, [pickOrderRow(detail)]),
                tableOf('KnitCost', '__key', KNIT_COLUMNS, rows.KnitCost),
                tableOf('SewCost', '__key', SEW_COLUMNS, rows.SewCost),
                tableOf('PackCost', '__key', PACK_COLUMNS, rows.PackCost),
                tableOf('DyeCost', '__key', DYE_COLUMNS, rows.DyeCost),
                tableOf('OtherCost', '__key', OTHER_COLUMNS, rows.OtherCost),
                tableOf('WorkerCost', '__key', WORKER_COLUMNS, [rows.WorkerCost]),
                tableOf('RunCost', '__key', RUN_COLUMNS, [rows.RunCost]),
                tableOf('ManagerCost', '__key', MANAGER_COLUMNS, rows.ManagerCost),
            ]
            : [
                unreadableTable('order', 'CostID', ORDER_COLUMNS, reason),
                unreadableTable('KnitCost', '__key', KNIT_COLUMNS, reason),
                unreadableTable('SewCost', '__key', SEW_COLUMNS, reason),
                unreadableTable('PackCost', '__key', PACK_COLUMNS, reason),
                unreadableTable('DyeCost', '__key', DYE_COLUMNS, reason),
                unreadableTable('OtherCost', '__key', OTHER_COLUMNS, reason),
                unreadableTable('WorkerCost', '__key', WORKER_COLUMNS, reason),
                unreadableTable('RunCost', '__key', RUN_COLUMNS, reason),
                unreadableTable('ManagerCost', '__key', MANAGER_COLUMNS, reason),
            ];
        return {
            view: current.view,
            title: `${current.mode === 'sale' ? '销售报价' : '财务报价'} ${toStringOrEmpty(detail?.CostID)}`,
            mode: 'detail',
            guide: GUIDE,
            actions: [
                ...flattenCommands(current.commands).map((item) => ({
                    id: item.key,
                    label: item.label,
                    group: 'toolbar' as const,
                    danger: item.danger,
                    waitConfirm: item.waitConfirm,
                    disabled: item.disabled ?? false,
                })),
                ...writeActions(current),
            ],
            query: [],
            tables,
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {};
    flattenCommandsHandler(read().commands, handlers);

    handlers['order.set'] = async (params) => {
        const ctx = read();
        if (!ctx.editing) throw new Error(READONLY_REASON);
        if (ctx.mode === 'sale' && Boolean(ctx.detail?.IsCheck)) throw new Error('已提交，不可以编辑保存');
        const patch: Record<string, unknown> = {};
        ORDER_FIELDS.forEach((field) => {
            const raw = params[field];
            if (raw === undefined) return;
            if (field === 'KnitND') {
                const value = toStringOrEmpty(raw).trim();
                if (value && !ND_LIST.includes(value)) throw new Error(`难度系数只能是：${ND_LIST.join(' / ')}`);
                patch[field] = value;
                return;
            }
            patch[field] = field === 'OrderCode' ? toStringOrEmpty(raw).trim() : raw;
        });
        if (Object.keys(patch).length === 0) {
            throw new Error(`需要至少一个字段：${ORDER_FIELDS.join(' / ')}`);
        }
        if (!ctx.setOrder(patch)) throw new Error('表单还没加载完');
        return `已修改基本信息：${Object.keys(patch).join(' / ')}；改动只在编辑态里，执行 edit 保存才入库`;
    };

    handlers['items.update'] = async (params) => {
        const name = toStringOrEmpty(params.table).trim() as EditableTableName;
        const table = requireTable(name);
        const rowId = toStringOrEmpty(params.rowId).trim();
        if (!rowId) throw new Error('需要 rowId：行里的 __key');
        const values = parseValues(params.values);
        if (!values) throw new Error('需要 values：{字段: 新值}（对象或 JSON 字符串）');
        const patch = pickPatch(name, values);
        if (name === 'ManagerCost' && patch.Value !== undefined) {
            const row = table.getRows().find((item) => item.__key === rowId) as
                | {ManagerName?: unknown}
                | undefined;
            if (row && toStringOrEmpty(row.ManagerName) === '生产成本合计') {
                throw new Error('「生产成本合计」是汇总行，不能改比例');
            }
        }
        const resolved = await resolveDerived(name, patch);
        if (!table.applyRow(rowId, resolved as never)) {
            throw new Error(`行 ${rowId} 已不在表里：重新读取 ${name}.rows 后再试`);
        }
        return `已改 ${name} 行 ${rowId} 共 ${Object.keys(patch).length} 个字段；改动只在编辑态里，执行 edit 保存才入库`;
    };

    handlers['items.add'] = async (params) => {
        const name = toStringOrEmpty(params.table).trim() as EditableTableName;
        const table = requireTable(name);
        if (!ADDABLE_TABLES.includes(name as never)) {
            throw new Error(`${name} 不支持新增行（单行表 / 经营费用由后端固定）`);
        }
        const values = parseValues(params.values) ?? {};
        if (Object.keys(values).length === 0) throw new Error('values 是空的：至少要给一个字段');
        const patch = pickPatch(name, values);
        const resolved = await resolveDerived(name, patch);
        const afterRowId = toStringOrEmpty(params.afterRowId).trim();
        if (afterRowId && !table.getRows().some((row) => row.__key === afterRowId)) {
            throw new Error(`afterRowId=${afterRowId} 这一行不存在：现有 rowId 见 ${name}.rows[].__key`);
        }
        const rowId = table.addRow(resolved as never, afterRowId || undefined);
        if (!rowId) throw new Error(`新增 ${name} 行失败：该表没有提供可新增的行对象`);
        return `已新增 ${name} 行 rowId ${rowId}；改动只在编辑态里，执行 edit 保存才入库`;
    };

    handlers['items.remove'] = async (params) => {
        const name = toStringOrEmpty(params.table).trim() as EditableTableName;
        const table = requireTable(name);
        if (!ADDABLE_TABLES.includes(name as never)) {
            throw new Error(`${name} 不支持删除行（单行表 / 经营费用由后端固定）`);
        }
        const rowId = toStringOrEmpty(params.rowId).trim();
        if (!rowId) throw new Error('需要 rowId：行里的 __key');
        if (!(await table.removeRow(rowId))) throw new Error(`删除 ${name} 行 ${rowId} 失败`);
        return `已删除 ${name} 行 ${rowId}；改动只在编辑态里，执行 edit 保存才入库`;
    };

    return {snapshot, handlers};
}
