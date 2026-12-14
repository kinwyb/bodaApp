import type {NCDefdoc, Style} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand} from '@/components/commandItem';
import {flattenCommands, flattenCommandsHandler} from '@/components/commands/flatten';
import type {EditableTableApi} from '@/components/editable-table';
import type {UIColumn, UIAction, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createFormWriter, toObjectParam, type FormFieldSpec} from '@/pages/agent/ui-bridge/form';
import {toStringOrEmpty} from '@/utils';
import {
    colorSizeWritableFields,
    resolveColorSizePatch,
    STYLE_SEASONS,
    STYLE_TYPES,
    type ColorSizeTableName,
    type ColorSizeRow,
    type StyleFormValues,
} from './types';

/**
 * 款式详情的界面桥（详情是独立页签，与列表桥分开）。
 *
 * 详情页不是弹窗，但形态与弹窗一致：一张主表单（基本信息）+ 两张明细表（颜色 / 尺码）。
 * 颜色 / 尺码是 `EditableTable`，桥通过 ref 走 `items.update / items.add / items.remove`，
 * 与 V0387 报价详情同一套「行由页面 state 管、桥写本地行、editSave 后整单提交」约定。
 */
export type StyleDetailBridgeContext = {
    view: string;
    detail: Style | null;
    loading: boolean;
    editing: boolean;
    saving: boolean;
    commands: CommandItem[];
    colors: ColorSizeRow[];
    sizes: ColorSizeRow[];
    /** 档案字典：桥按编码 / 名称回填隐藏主键，与界面的失焦回填同规则 */
    colorDict: NCDefdoc[];
    sizeDict: NCDefdoc[];
    /** 两张可编辑表的命令式 API；未挂载时对应项为 null */
    readTables: () => Record<ColorSizeTableName, EditableTableApi<ColorSizeRow> | null>;
    activeTab: 'color' | 'size';
    setActiveTab: (tab: 'color' | 'size') => void;
    /** 当前表单值（编辑中的未保存改动以它为准） */
    readValues: () => StyleFormValues;
    setField: (patch: Partial<StyleFormValues>) => void;
    startEdit: () => void;
    save: () => Promise<void>;
    back: () => void;
};

const FIELDS: FormFieldSpec[] = [
    {id: 'StyleCode', label: '款号', type: 'text', required: true},
    {id: 'StyleName', label: '款式名称', type: 'text'},
    {
        id: 'MaterialClassName',
        label: '款式分类',
        type: 'text',
        readOnly: true,
        readOnlyReason: '分类名称与分类主键要一起写，只能由用户在界面上用放大镜选择',
    },
    /** 客户简称是自由文本：模型可直接写；界面放大镜只是给人用的 NC 查询入口 */
    {id: 'Customer', label: '客户简称', type: 'text', required: true},
    {id: 'StyleType', label: '产品类型', type: 'select', options: [...STYLE_TYPES]},
    {id: 'StyleTag', label: '季节', type: 'select', options: [...STYLE_SEASONS]},
    {id: 'Measdoc', label: '计量单位', type: 'text'},
    {id: 'Ywy', label: '业务员', type: 'text'},
    {id: 'CostPrice', label: '参考成本', type: 'number'},
    {id: 'CustMinPrice', label: '客户底价', type: 'number'},
];

const COMMON_COLUMNS: UIColumn[] = [
    {field: 'Code', title: '编码'},
    {field: 'Name', title: '名称'},
    {field: 'Enable', title: '是否启用', type: 'boolean'},
    {field: 'CreateUser', title: '创建人'},
    {field: 'CreateTime', title: '创建时间', type: 'date'},
    {field: 'UpdateUser', title: '修改人'},
    {field: 'UpdateTime', title: '修改时间', type: 'date'},
];

/** 列顺序与 ColorSizeTable 一致：NC颜色紧跟在名称后面 */
const COLOR_COLUMNS: UIColumn[] = [
    COMMON_COLUMNS[0],
    COMMON_COLUMNS[1],
    {field: 'NCName', title: 'NC颜色(本厂)', hint: '档案里的颜色名称；写入时会按名称带出 NCID'},
    ...COMMON_COLUMNS.slice(2),
];
const SIZE_COLUMNS: UIColumn[] = COMMON_COLUMNS;

function tableOf(
    name: ColorSizeTableName,
    columns: UIColumn[],
    rows: ColorSizeRow[],
    visible: boolean,
) {
    return {
        name,
        rowKey: '__key',
        total: rows.length,
        loaded: rows.length,
        columns,
        sorts: [],
        grouped: false,
        visible,
        readable: true,
        rows: rows as unknown as Array<Record<string, unknown>>,
        window: {offset: 0, limit: rows.length},
    };
}

/** 数据没加载完时的占位表：让模型知道「读不到」而不是「没有颜色 / 尺码」 */
function unreadableTable(name: ColorSizeTableName, columns: UIColumn[], reason: string) {
    return {
        name,
        rowKey: '__key',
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

const GUIDE: UIGuide = {
    summary: 'PLM款式详情：看/改一条款式的基本信息、图片、客户资料包与颜色/尺码，可保存或复制成新款式',
    steps: [
        '页面默认只读；要改先执行 editSave（此时按钮是「编辑」），或直接看下图 form 段',
        '改基本字段用 form.setMany（一次可写多个）：款号 StyleCode、名称 StyleName、客户简称 Customer、产品类型 StyleType、季节 StyleTag、计量单位 Measdoc、业务员 Ywy、参考成本 CostPrice、客户底价 CustMinPrice',
        '写完执行 editSave（编辑态下「编辑/保存」是同一个按钮：只读态调它等于进入编辑，编辑态调它才是保存）',
        '客户简称 Customer 可以用 form.setMany 直接写任意简称：没有固定下拉候选，也不要求先查 NC 客户档案；界面放大镜只是给用户查档用的',
        '颜色 / 尺码是 `tables` 里的 colors / sizes（rows 带 __key，作为 rowId）：改行用 items.update，加行用 items.add，删行用 items.remove',
        'items.update / items.add / items.remove 只改编辑态里的本地行，必须再执行 editSave 才入库',
        '复制执行 copy：清掉主键后进入编辑态，再 editSave 会生成一条新款式',
        '返回列表执行 back',
    ],
    terms: {
        StyleID: '款式主键；为空表示还没保存（新建或复制中）',
        StyleCode: '款号，不能包含中文；以 AFS 开头时保存会自动把产品类型置为 OBM',
        MaterialClass: '款式分类主键，与 MaterialClassName 成对；桥只读，界面用分类树选择',
        Colors: '颜色表 colors：Code / Name / Enable / NCName(NC颜色)；写 Code / Name 会按档案带出 CodeID，写 NCName 会带出 NCID',
        Sizes: '尺码表 sizes：Code / Name / Enable；写 Code / Name 会按尺码档案带出 CodeID',
        ExtendFiles: '客户资料包（附件），界面上传 / 删除，桥只读',
    },
    cautions: [
        '只读态下 form.setMany 会被拒绝：先执行 editSave 进入编辑',
        '保存前会校验：款号不能含中文、客户简称不能为空；校验不过时 editSave 会报原因，改完再存',
        '颜色 / 尺码是整单提交：items.* 改的是本地行，保存前都不会入库',
        'items.* 的 table 只能是 colors / sizes；rowId 用 tables[].rows[].__key，不要用行号',
        '复制后当前页签仍是「复制款式」，保存成功会另开一条新款的详情页签',
    ],
};

export function createStyleDetailBridge(getContext: () => StyleDetailBridgeContext): UIBridgeHost {
    const read = getContext;

    /** 颜色 / 尺码共用的表访问：只允许编辑态、表已挂载时写 */
    const requireTable = (raw: unknown) => {
        const name = toStringOrEmpty(raw).trim();
        if (name !== 'colors' && name !== 'sizes') {
            throw new Error('table 只能是 colors（颜色）或 sizes（尺码）');
        }
        const ctx = read();
        if (ctx.loading) throw new Error('款式详情正在加载，稍等片刻再改颜色 / 尺码');
        if (!ctx.editing) throw new Error('当前是只读态：先执行 editSave 进入编辑');
        const table = ctx.readTables()[name];
        if (!table) throw new Error(`${name} 表还没挂载，稍后再试`);
        return {
            name: name as ColorSizeTableName,
            table,
            dictionary: name === 'colors' ? ctx.colorDict : ctx.sizeDict,
        };
    };

    const writer = createFormWriter({
        fields: () => FIELDS,
        fieldLock: () => (read().editing ? null : '当前是只读态：先执行 editSave（按钮为「编辑」）'),
        write: (patch) => read().setField(patch as Partial<StyleFormValues>),
    });

    const handlers: Record<string, UIBridgeHandler> = {
        'form.setMany': (params) => writer.setMany(params),
        'items.update': (params) => {
            const {name, table, dictionary} = requireTable(params.table);
            const rowId = toStringOrEmpty(params.rowId).trim();
            if (!rowId) throw new Error('需要 rowId：行里的 __key（见 tables[].rows）');
            const values = toObjectParam(params.values);
            if (!values) throw new Error('需要 values：{字段: 新值}（对象或 JSON 字符串）');
            const current = table.getRows().find((row) => row.__key === rowId);
            if (!current) throw new Error(`行 ${rowId} 已不在表里：重新 observe 后再试`);
            const patch = resolveColorSizePatch(name, dictionary, current, values);
            if (Object.keys(patch).length === 0) {
                throw new Error(`values 里没有可写字段；可写：${colorSizeWritableFields(name).join(' / ')}`);
            }
            if (!table.applyRow(rowId, patch)) throw new Error(`写 ${name} 行 ${rowId} 失败`);
            return `已改 ${name} 行 ${rowId}；改动只在编辑态里，执行 editSave 保存才入库`;
        },
        'items.add': (params) => {
            const {name, table, dictionary} = requireTable(params.table);
            const values = toObjectParam(params.values);
            if (!values) throw new Error('需要 values：{字段: 新值}（对象或 JSON 字符串）');
            const afterRowId = toStringOrEmpty(params.afterRowId).trim();
            if (afterRowId && !table.getRows().some((row) => row.__key === afterRowId)) {
                throw new Error(`afterRowId=${afterRowId} 这一行不存在：现有 rowId 见 tables[].rows[].__key`);
            }
            const patch = resolveColorSizePatch(name, dictionary, undefined, values);
            if (!patch.Code && !patch.Name) throw new Error('新增行至少给 Code 或 Name');
            const rowId = table.addRow(patch, afterRowId || undefined);
            if (!rowId) throw new Error(`新增 ${name} 行失败：该表没有提供可新增的行对象`);
            return `已新增 ${name} 行 rowId ${rowId}；改动只在编辑态里，执行 editSave 保存才入库`;
        },
        'items.remove': async (params) => {
            const {name, table} = requireTable(params.table);
            const rowId = toStringOrEmpty(params.rowId).trim();
            if (!rowId) throw new Error('需要 rowId：行里的 __key（见 tables[].rows）');
            if (!(await table.removeRow(rowId))) throw new Error(`删除 ${name} 行 ${rowId} 失败`);
            return `已删除 ${name} 行 ${rowId}；改动只在编辑态里，执行 editSave 保存才入库`;
        },
        'tab.switch': (params) => {
            const ctx = read();
            if (params.tab !== undefined && params.tab !== 'color' && params.tab !== 'size') {
                throw new Error('tab 只能是 color（颜色）或 size（尺码）');
            }
            const tab = params.tab === 'size' ? 'size' : 'color';
            ctx.setActiveTab(tab);
            return `已切到${tab === 'color' ? '颜色' : '尺码'}标签页`;
        },
    };

    flattenCommandsHandler(read().commands, handlers);

    /**
     * 「编辑 / 保存」是同一个按钮：直接跑 `onClick` 只是 fire-and-forget，
     * 模型拿不到保存结果 —— 这里覆盖成能等接口的那一版。
     */
    handlers.editSave = async () => {
        const ctx = read();
        if (ctx.saving) return '正在保存，稍候';
        if (!ctx.editing) {
            ctx.startEdit();
            return '已切到编辑态（未保存）';
        }
        await ctx.save();
        return '已保存';
    };

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            const values = ctx.readValues();
            const styleID = toStringOrEmpty(ctx.detail?.StyleID);
            const actions: UIAction[] = [
                ...flattenCommands(ctx.commands).map((item) => ({
                    id: item.key,
                    label: item.label,
                    group: 'toolbar' as const,
                    danger: item.danger,
                    waitConfirm: item.waitConfirm,
                    // 返回 / 取消 / 复制都只改页面状态，不落库；editSave 才是业务写
                    effect: item.key === 'back' || item.key === 'cancelEdit' || item.key === 'copy'
                        ? ('state' as const)
                        : undefined,
                    disabled: item.disabled ?? false,
                })),
                {
                    id: 'form.setMany',
                    label: '批量填写字段',
                    group: 'form',
                    // 详情表单本身是写入口：分身 read 模式下必须不可用
                    effect: 'action',
                    disabled: ctx.loading || !ctx.editing,
                    disabledReason: ctx.loading
                        ? '款式详情正在加载，稍后再写'
                        : !ctx.editing ? '当前是只读态：先执行 editSave 进入编辑' : undefined,
                    params: FIELDS.map((field) => ({
                        name: field.id,
                        type: field.type,
                        required: field.required,
                        options: field.options,
                        hint: field.readOnly
                            ? `${field.label}（只读：${field.readOnlyReason ?? '只能由界面操作'}）`
                            : field.label,
                    })),
                },
                {
                    id: 'items.update',
                    label: '修改颜色 / 尺码行',
                    group: 'form',
                    effect: 'action',
                    disabled: ctx.loading || !ctx.editing,
                    disabledReason: ctx.loading
                        ? '款式详情正在加载'
                        : !ctx.editing ? '当前是只读态：先执行 editSave 进入编辑' : undefined,
                    params: [
                        {
                            name: 'table',
                            type: 'select',
                            required: true,
                            options: ['colors', 'sizes'],
                            hint: '颜色 / 尺码表',
                        },
                        {name: 'rowId', type: 'text', required: true, hint: '行的 __key（见 tables[].rows）'},
                        {
                            name: 'values',
                            type: 'object',
                            required: true,
                            hint: '字段 → 新值；colors 可写 Code / Name / Enable / NCName，sizes 可写 Code / Name / Enable',
                        },
                    ],
                },
                {
                    id: 'items.add',
                    label: '新增颜色 / 尺码行',
                    group: 'form',
                    effect: 'action',
                    disabled: ctx.loading || !ctx.editing,
                    disabledReason: ctx.loading
                        ? '款式详情正在加载'
                        : !ctx.editing ? '当前是只读态：先执行 editSave 进入编辑' : undefined,
                    params: [
                        {
                            name: 'table',
                            type: 'select',
                            required: true,
                            options: ['colors', 'sizes'],
                            hint: '颜色 / 尺码表',
                        },
                        {name: 'values', type: 'object', required: true, hint: '新行字段：Code / Name / Enable；colors 还可写 NCName'},
                        {name: 'afterRowId', type: 'text', hint: '插在这一行后面；不给就接在最后一条数据行后面'},
                    ],
                },
                {
                    id: 'items.remove',
                    label: '删除颜色 / 尺码行',
                    group: 'form',
                    effect: 'action',
                    disabled: ctx.loading || !ctx.editing,
                    disabledReason: ctx.loading
                        ? '款式详情正在加载'
                        : !ctx.editing ? '当前是只读态：先执行 editSave 进入编辑' : undefined,
                    params: [
                        {
                            name: 'table',
                            type: 'select',
                            required: true,
                            options: ['colors', 'sizes'],
                            hint: '颜色 / 尺码表',
                        },
                        {name: 'rowId', type: 'text', required: true, hint: '行的 __key（见 tables[].rows）'},
                    ],
                },
                {
                    id: 'tab.switch',
                    label: '切换颜色/尺码标签页',
                    group: 'toolbar',
                    effect: 'state',
                    params: [{name: 'tab', type: 'text', hint: 'color / size'}],
                },
            ];
            const tables = ctx.loading
                ? [
                    unreadableTable('colors', COLOR_COLUMNS, '款式详情正在加载'),
                    unreadableTable('sizes', SIZE_COLUMNS, '款式详情正在加载'),
                ]
                : [
                    tableOf('colors', COLOR_COLUMNS, ctx.colors, ctx.activeTab === 'color'),
                    tableOf('sizes', SIZE_COLUMNS, ctx.sizes, ctx.activeTab === 'size'),
                ];
            return {
                view: ctx.view,
                title: styleID ? `款式 ${toStringOrEmpty(ctx.detail?.StyleCode)}` : '创建款式',
                mode: 'detail',
                guide: GUIDE,
                actions,
                query: [],
                tables,
                form: {
                    id: 'style',
                    title: '款式基本信息',
                    mode: ctx.editing ? (styleID ? 'edit' : 'add') : 'view',
                    recordId: styleID || null,
                    fields: FIELDS.map((field) => {
                        const value = (values as Record<string, unknown>)[field.id];
                        return {
                            id: field.id,
                            label: field.label,
                            type: field.type,
                            value: value ?? '',
                            options: field.options,
                            required: field.required,
                            readOnly: field.readOnly,
                            hint: field.readOnlyReason,
                        };
                    }),
                    errors: [],
                },
            };
        },
        handlers,
        approval: (actionId, params) => approvalForCommand(
            flattenCommands(read().commands),
            actionId,
            params,
        ),
        // 详情字段值来自异步接口：没加载完时 form 段是空的，先别让导航回执说页面已就绪
        ready: () => !read().loading,
    };
}
