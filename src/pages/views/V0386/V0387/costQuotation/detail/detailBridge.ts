import type {QuotationMode} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {flattenCommands, flattenCommandsHandler} from '@/components/commands/flatten';
import type {UIColumn, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {createDyeRow, createKnitRow, createManagerRow, createOtherRow, createPackRow, createSewRow} from '../rows';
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
    commands: CommandItem[];
    error: string;
};

/** 可写入的明细表（单行表不支持增删，只在大表上开放 add / remove） */
const EDITABLE_TABLES = ['KnitCost', 'SewCost', 'PackCost', 'DyeCost', 'OtherCost', 'ManagerCost'] as const;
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
        '改明细用 items.update（table + rowId + values），加行 items.add，删行 items.remove；' +
            'rowId 是行里的 __key，不是屏幕行号',
        '材料成本 / 工资成本 / 制造成本 / 费用合计是算出来的列，不手填；改价格、用量、损耗就会跟着变',
        '销售报价改基本信息用 order.set；提交财务用命令 check，审核用 audit',
    ],
    terms: {
        rowId: '明细行的 __key（见各表 rows[].__key），排序或删除后不要沿用旧值',
        MaterialCode: '物料编码，是换物料的唯一入口；名称 / 单位 / 物料ID 由界面按 NC 物料档案带出',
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
                tableOf('order', 'CostID', ORDER_COLUMNS, [detail]),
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
            actions: flattenCommands(current.commands).map((item) => ({
                id: item.key,
                label: item.label,
                disabled: item.disabled ?? false,
            })),
            query: [],
            tables,
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {};
    flattenCommandsHandler(read().commands, handlers);

    handlers['items.update'] = async (params) => {
        const name = toStringOrEmpty(params.table).trim() as EditableTableName;
        const table = requireTable(name);
        const rowId = toStringOrEmpty(params.rowId).trim();
        if (!rowId) throw new Error('需要 rowId：行里的 __key');
        const values = parseValues(params.values);
        if (!values) throw new Error('需要 values：{字段: 新值}（对象或 JSON 字符串）');
        const patch = pickPatch(name, values);
        if (!table.applyRow(rowId, patch as never)) {
            throw new Error(`行 ${rowId} 已不在表里：重新读取 ${name}.rows 后再试`);
        }
        return `已改 ${name} 行 ${rowId} 共 ${Object.keys(patch).length} 个字段；改动只在编辑态里，执行 edit 保存才入库`;
    };

    handlers['items.add'] = async (params) => {
        const name = toStringOrEmpty(params.table).trim() as EditableTableName;
        const table = requireTable(name);
        if (!EDITABLE_TABLES.includes(name as never)) {
            throw new Error(`${name} 是单行表，不支持新增行`);
        }
        const values = parseValues(params.values) ?? {};
        if (Object.keys(values).length === 0) throw new Error('values 是空的：至少要给一个字段');
        const patch = pickPatch(name, values);
        const afterRowId = toStringOrEmpty(params.afterRowId).trim();
        if (afterRowId && !table.getRows().some((row) => row.__key === afterRowId)) {
            throw new Error(`afterRowId=${afterRowId} 这一行不存在：现有 rowId 见 ${name}.rows[].__key`);
        }
        const rowId = table.addRow(patch as never, afterRowId || undefined);
        return `已新增 ${name} 行 rowId ${rowId}；改动只在编辑态里，执行 edit 保存才入库`;
    };

    handlers['items.remove'] = async (params) => {
        const name = toStringOrEmpty(params.table).trim() as EditableTableName;
        const table = requireTable(name);
        if (!EDITABLE_TABLES.includes(name as never)) {
            throw new Error(`${name} 是单行表，不支持删除行`);
        }
        const rowId = toStringOrEmpty(params.rowId).trim();
        if (!rowId) throw new Error('需要 rowId：行里的 __key');
        if (!(await table.removeRow(rowId))) throw new Error(`删除 ${name} 行 ${rowId} 失败`);
        return `已删除 ${name} 行 ${rowId}；改动只在编辑态里，执行 edit 保存才入库`;
    };

    return {
        snapshot,
        handlers,
        ready: () => Boolean(read().detail),
    };
}

/** 行模板：桥新增行时若缺字段，用各表的默认值补齐（供后续扩展） */
export const QUOTATION_ROW_FACTORIES = {
    KnitCost: createKnitRow,
    SewCost: createSewRow,
    PackCost: createPackRow,
    DyeCost: createDyeRow,
    OtherCost: createOtherRow,
    ManagerCost: createManagerRow,
};

export {ORDER_FIELDS};
