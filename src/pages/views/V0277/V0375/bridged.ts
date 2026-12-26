/**
 * V0277_V0375（工艺包 BOM 矩阵）的界面桥声明。
 *
 * **这个文件存在本身就是「本页接入了界面桥」的标记**：工作台的导航清单靠它判定。
 *
 * 这一页是「两级主从 + 矩阵明细」：
 * - packs（工艺包列表，左上）选中一行 → materials（工艺包物料，右上）换成这个包的物料；
 * - materials 选中一行 → 下方矩阵三张表（items / colors / sizes）换成这份物料转出来的 BOM；
 * - 查询条按款号查工艺包（必填），query.set 会重新查库。
 *
 * 三条写法约束（与 V0354 的 bridged.ts 一致）：只放常量与纯函数，不导出组件、不调 hook；
 * 页面把「怎么取当前状态」以取值函数传进来；列定义与视图共用 ./columns 与共享组件那份。
 */

import type {CommandItem} from '@/components/CommandBar';
import type {GridTableApi} from '@/components/grid-table';
import type {FilterTableApi} from '@/components/grid-table';
import type {TableReadApi, UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {UIAction, UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {PackBomMatrix} from '@/api/schemas/nc/bomMatrix.ts';
import type {ProcessPackListReq} from '@/api/modules/plm/processPack.ts';
import {buildColorColumns, buildSizeColumns, ITEM_COLUMNS} from '@/components/nc/bomMatrix/columns.ts';
import {
    BOM_MATRIX_SECTIONS,
    type BomMatrixSection,
    bomMatrixSectionLabel,
    isBomMatrixSection,
} from '@/components/nc/bomMatrix/sections.ts';
import {toStringOrEmpty} from '@/utils';
import {MATERIAL_COLUMNS, PACK_COLUMNS} from './columns';

/** 本页自述：告诉 agent 这一页该怎么操作（不写命令清单、不从页面数据生成） */
const GUIDE: UIGuide = {
    summary: '工艺包 BOM 矩阵：按款号查工艺包，选工艺包看物料，选物料看它转出来的 BOM 矩阵（子项物料 / 配色 / 配码）',
    steps: [
        '先用 query.set 传 StyleCode（款号，必填）查工艺包：不存款号查不了，会报「款号不能为空」',
        'packs 是工艺包列表：用 packs.page 按显示行号取行，packs.select 传 rowId（ProcessPackID）选中一行',
        '**选中工艺包之后，materials 才是这个包的物料**：在此之前它装的是上一个包的物料',
        'materials 是工艺包物料：materials.select 传 rowId（StyleMaterialID）选中一行，下方矩阵随之切换',
        '**选中物料之后，下方三张表才是这份物料的 BOM 矩阵**：矩阵由工艺转换而来，可能还没保存（没有主键）',
        '三张明细表是同一批子项行的三种看法，界面同一时刻只渲染一个标签页：要读哪一张先 tab.switch 切过去',
        '取数各用各的前缀：子项物料 items.page、配色 colors.page、配码 sizes.page（行号从 0 起）',
        '编辑 / 发布在顶部命令条：编辑打开矩阵弹窗，发布打开「BOM矩阵明细」弹窗（真正的推送要在弹窗里由用户确认）',
    ],
    terms: {
        工艺包: 'packs，一行一个工艺包版本（ProcessPackID），选中哪一行决定右侧物料看哪个包',
        工艺包物料: 'materials，一行一个款式物料（StyleMaterialID），MaterialType 1=织造 2=染色 3=缝制',
        成衣: 'MaterialType=3 的缝制物料，部件名称（Part）显示为「成衣」',
        子项物料: 'items，BOM 矩阵的明细行，一行一个物料',
        配色: 'colors，每列一个颜色，格子里是该颜色下这个物料的色号',
        配码: 'sizes，每个尺码三列：损耗数量 / 尺码系数 / 尺码用量',
        标签页: '三个 tab，key 分别是 items / colors / sizes',
        矩阵: '选中物料后由 convertBom 转出来的那份 BOM（有 BomMatrixID 表示已保存）',
    },
    cautions: [
        '款号必填：query.set 不传 StyleCode 或传空串会被拒绝（与原系统一致）',
        '两级从属：选工艺包 → 物料表换；选物料 → 矩阵换。选中命令的回执会等下一级落地；如果回执说没等到，稍后用对应表的 page 再试',
        '发布只打开「BOM矩阵明细」弹窗，真正的发布 / 取消发布 / 更新要在弹窗里点，而且会推送到下游 NC —— 由用户在界面上确认，不要替用户做',
        '矩阵可能还没保存（没有主键）：此时发布按钮禁用，编辑弹窗里保存后才有主键',
        'readable 为 false 的表，total 是 0 但意思是「不知道」——别回答「这一页没有数据」，先 tab.switch',
        '配色 / 配码的列随矩阵变（有几个颜色 / 尺码就有几列），换一份矩阵后列目录会整份刷新',
    ],
};

/** 一次工艺包查询的结果（query.set 要等请求真的回来才回执） */
export type PackListResult = {
    ok: boolean;
    rows: number;
};

/** 页面交给桥的东西：只有状态与能力，没有桥的结构 */
export type ProcessPackBomBridgeContext = {
    view: string;
    /** 当前查询条件（款号） */
    query: ProcessPackListReq;
    /** 按新款号重新查库，等请求落地再把结果交出来 */
    reloadList: (query: ProcessPackListReq) => Promise<PackListResult>;
    /** 工艺包列表的加载时刻（ms）；列表数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
    /** 工艺包表实例 */
    readPacksTable: () => GridTableApi | null;
    /** 物料表实例 */
    readMaterialsTable: () => FilterTableApi | null;
    /** 当前矩阵（focusedBom 的视图形态）：配色 / 配码的列跟着它走 */
    bomMatrix: PackBomMatrix;
    /** 最新矩阵（ref 版）：命令 handler 在 await 中途读它才拿得到最新值 */
    readMatrix: () => PackBomMatrix;
    activeKey: string;
    setActiveKey: (key: string) => void;
    /** 取某张明细表实例；没渲染过就是 null */
    readTable: (section: BomMatrixSection) => TableReadApi | null;
    /** 当前物料表属于哪个工艺包（落地标记，ref）：packs.select 等它 */
    materialsLandID: () => string;
    /** 当前矩阵属于哪个物料（落地标记，ref）：materials.select 等它 */
    matrixLandID: () => string;
    /** 顶部命令条（编辑 / 发布）：动作表直接由它生成 */
    commands: CommandItem[];
};

const PACKS_UNREADABLE = '工艺包列表还没渲染（先按款号查询）：用 query.set 传 StyleCode';
const MATERIALS_UNREADABLE = '工艺包物料表还没渲染：先在 packs 选中一个工艺包';

/** 命令条上「要对当前矩阵动手」的按钮为什么点不动 */
const NEED_MATRIX_REASON = '需要先选中物料并等矩阵加载出来：packs.select 选工艺包 → materials.select 选物料';

const PACKS_KEY_FIELDS = ['DesignStyleID', 'DesignType', 'OrderCode', 'StyleCode', 'ProductName', 'Version'];
const PACKS_COLUMN_HINTS: Record<string, string> = {
    StyleCode: '款号：查询条件 query.set 的 StyleCode 就是它',
    Version: '版本号：同一款号可能有多个工艺包版本',
    DesignStyleID: '打样单号',
};

const MATERIALS_KEY_FIELDS = ['Part', 'MaterialCode', 'MaterialName'];
const MATERIALS_COLUMN_HINTS: Record<string, string> = {
    Part: '部件名称：MaterialType=3（缝制）的行显示为「成衣」',
    MaterialCode: '物料编码',
    MaterialName: '物料名称',
};

const ITEM_KEY_FIELDS = [
    'VRowNo', 'MaterialCode', 'MaterialName', 'MaterialSpec', 'Nitemnum', 'CMeasure', 'Ndissipationum', 'Productor', 'Fitemsource',
];
const ITEM_COLUMN_HINTS: Record<string, string> = {
    VRowNo: '行号：三张表共用这一套行号，跨表对行用它',
    Ndissipationum: '损耗系数，小数形式（0.03 = 3%）',
    Fitemsource: '备料来源：1=备料 2=领料 3=传输',
    Fbackflushtype: '倒冲方式：1=不倒冲 2=自动倒冲 3=交互式倒冲',
    ProjectMaterial: '项目专用料（勾选 = 只用于本项目）',
    Nitemnum: '子项数量',
    Ibasenum: '底数（与换算率一起决定单位换算）',
};

/** 动态列的业务提示（配色 / 配码的列名是拼出来的） */
function dynamicColumnHints(bomMatrix: PackBomMatrix): Record<string, string> {
    const hints: Record<string, string> = {VRowNo: '行号：与子项物料表同一套'};
    (bomMatrix.ColorSort ?? []).forEach((color) => {
        if (color) hints[color] = `${color} 色下的色号`;
    });
    (bomMatrix.SizeSort ?? []).forEach((size) => {
        if (!size) return;
        hints[`Sunhao${size}`] = `${size} 码的损耗数量`;
        hints[`S${size}`] = `${size} 码的尺码系数`;
        hints[`N${size}`] = `${size} 码的尺码用量`;
    });
    return hints;
}

function unreadableReason(ctx: ProcessPackBomBridgeContext, section: BomMatrixSection): string {
    const title = bomMatrixSectionLabel(section);
    return ctx.activeKey === section
        ? `「${title}」正在渲染，稍后重试，或重新 ui_observe`
        : `「${title}」此刻没打开：先用 tab.switch 把 key 设为 ${section}`;
}

function nextFrame(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 16));
}

/** 等工艺包选中后物料表真的换成这个包的（落地标记对上） */
async function waitForMaterials(read: () => ProcessPackBomBridgeContext, packID: string, timeoutMs = 2500): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (read().materialsLandID() === packID) {
            await nextFrame();
            return true;
        }
        await nextFrame();
    }
    return read().materialsLandID() === packID;
}

/** 等物料选中后矩阵真的换成这份物料的（落地标记对上） */
async function waitForMatrix(read: () => ProcessPackBomBridgeContext, materialID: string, timeoutMs = 3000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (read().matrixLandID() === materialID) {
            await nextFrame();
            return true;
        }
        await nextFrame();
    }
    return read().matrixLandID() === materialID;
}

/** 等工艺包表把新数据渲染进表格 */
async function waitForPacksRows(read: () => ProcessPackBomBridgeContext, expected: number, timeoutMs = 800): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const table = read().readPacksTable();
        if (table && table.getDisplayInfo().rowCount === expected) return true;
        await nextFrame();
    }
    return false;
}

/** 页面级查询条件（款号） */
function currentQuery(query: ProcessPackListReq): UIField[] {
    return [
        {
            id: 'StyleCode',
            label: '款号',
            type: 'text',
            value: query.StyleCode ?? '',
            hint: '按款号查工艺包（必填，带全部版本）。改完会重新查库',
        },
    ];
}

/** 装配本页的界面桥宿主 */
export function createProcessPackBomBridge(read: () => ProcessPackBomBridgeContext): UIBridgeHost {
    const {bomMatrix} = read();
    const hints = dynamicColumnHints(bomMatrix);

    const packs = createTableBridge({
        name: 'packs',
        columns: PACK_COLUMNS,
        rowKey: 'ProcessPackID',
        readTable: () => read().readPacksTable(),
        unreadableReason: () => PACKS_UNREADABLE,
        keyFields: PACKS_KEY_FIELDS,
        columnHints: PACKS_COLUMN_HINTS,
        waitSelected: (rowId) => waitForMaterials(read, rowId),
        readLoadedAt: () => read().loadedAt(),
        refresh: async () => {
            const result = await read().reloadList(read().query);
            if (!result.ok) throw new Error('重新查询工艺包列表失败');
        },
    });

    const materials = createTableBridge({
        name: 'materials',
        columns: MATERIAL_COLUMNS,
        rowKey: 'StyleMaterialID',
        readTable: () => read().readMaterialsTable(),
        unreadableReason: () => MATERIALS_UNREADABLE,
        keyFields: MATERIALS_KEY_FIELDS,
        columnHints: MATERIALS_COLUMN_HINTS,
        waitSelected: (rowId) => waitForMatrix(read, rowId),
    });

    const items = createTableBridge({
        name: 'items',
        columns: ITEM_COLUMNS,
        rowKey: 'PackBomMatrixDetailID',
        readTable: () => read().readTable('items'),
        unreadableReason: () => unreadableReason(read(), 'items'),
        keyFields: ITEM_KEY_FIELDS,
        columnHints: ITEM_COLUMN_HINTS,
    });
    const colors = createTableBridge({
        name: 'colors',
        columns: buildColorColumns(bomMatrix),
        rowKey: 'PackBomMatrixDetailID',
        readTable: () => read().readTable('colors'),
        unreadableReason: () => unreadableReason(read(), 'colors'),
        columnHints: hints,
    });
    const sizes = createTableBridge({
        name: 'sizes',
        columns: buildSizeColumns(bomMatrix),
        rowKey: 'PackBomMatrixDetailID',
        readTable: () => read().readTable('sizes'),
        unreadableReason: () => unreadableReason(read(), 'sizes'),
        columnHints: hints,
    });

    const actions = (): UIAction[] => [
        ...read().commands.map((item) => ({
            id: item.key,
            label: item.label,
            group: 'toolbar' as const,
            danger: item.danger,
            waitConfirm: item.waitConfirm,
            disabled: item.disabled,
            disabledReason: item.disabled ? NEED_MATRIX_REASON : undefined,
        })),
        ...packs.actions(),
        ...materials.actions(),
        {
            id: 'query.set',
            label: '设置款号并查询工艺包',
            group: 'filter',
            params: [
                {name: 'StyleCode', type: 'text', required: true, hint: '款号（必填）：按它查工艺包，带全部版本'},
            ],
        },
        {
            id: 'tab.switch',
            label: '切换矩阵标签页',
            group: 'toolbar',
            params: [
                {
                    name: 'key',
                    type: 'select',
                    required: true,
                    options: BOM_MATRIX_SECTIONS.map((item) => item.key),
                    hint: `要切到哪一页：${BOM_MATRIX_SECTIONS.map((item) => `${item.key}=${item.label}`).join('、')}`,
                },
            ],
        },
        ...items.actions(),
        ...colors.actions(),
        ...sizes.actions(),
    ];

    const snapshot = (): UISnapshotData => {
        const ctx = read();
        const visibleOf = (section: BomMatrixSection) => ctx.activeKey === section;
        return {
            view: ctx.view,
            title: '工艺包 BOM 矩阵',
            mode: 'list',
            guide: GUIDE,
            actions: actions(),
            query: currentQuery(ctx.query),
            tables: [
                packs.data(),
                materials.data(),
                items.data({visible: visibleOf('items')}),
                colors.data({visible: visibleOf('colors')}),
                sizes.data({visible: visibleOf('sizes')}),
            ],
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...packs.handlers,
        ...materials.handlers,
        ...items.handlers,
        ...colors.handlers,
        ...sizes.handlers,

        'query.set': async (params) => {
            const code = toStringOrEmpty(params.StyleCode).trim();
            if (!code) {
                throw new Error('款号不能为空：query.set 必须传 StyleCode（与原系统一致）');
            }
            const ctx = read();
            const result = await ctx.reloadList({...ctx.query, StyleCode: code});
            if (!result.ok) {
                return `已按款号「${code}」发起查询，但请求失败了（列表还是原来的样子）：先确认网络 / 后端，再重试一次`;
            }
            const landed = await waitForPacksRows(read, result.rows);
            if (!landed) {
                return `已按款号「${code}」重新查询，但列表还没渲染出来：稍后用 packs.page 取行`;
            }
            if (result.rows === 0) return `已按款号「${code}」重新查询：没有匹配的工艺包`;
            return `已按款号「${code}」重新查询：${result.rows} 个工艺包。用 packs.page 取行、packs.select 选中（右侧物料会自动切到第一个包）`;
        },

        'tab.switch': async (params) => {
            const key = params.key;
            if (!isBomMatrixSection(key)) {
                throw new Error(`未知的标签页：${String(key)}。可选 ${BOM_MATRIX_SECTIONS.map((item) => item.key).join(' / ')}`);
            }
            const ctx = read();
            if (ctx.activeKey === key) {
                const table = ctx.readTable(key);
                const total = table?.getDisplayInfo().rowCount ?? 0;
                return `已经在「${bomMatrixSectionLabel(key)}」这一页（${total} 行）`;
            }
            ctx.setActiveKey(key);
            await nextFrame();
            const table = read().readTable(key);
            const total = table?.getDisplayInfo().rowCount ?? 0;
            if (!table) {
                return `已切到「${bomMatrixSectionLabel(key)}」，但表格还没渲染出来：稍后用 ${key}.page 读一次`;
            }
            if (total === 0) {
                return `已切到「${bomMatrixSectionLabel(key)}」，表格当前 0 行（可能还在渲染，也可能没有数据）：用 ${key}.page 读一次确认`;
            }
            return `已切到「${bomMatrixSectionLabel(key)}」（${total} 行），用 ${key}.page 取行`;
        },
    };

    // 命令条按钮直接用它自己的 onClick（与界面同源），包一层回人话回执
    read().commands.forEach((item) => {
        if (!item.onClick) return;
        handlers[item.key] = () => {
            const latest = read().commands.find((cmd) => cmd.key === item.key) ?? item;
            if (latest.disabled) return `「${latest.label}」现在不可用：${NEED_MATRIX_REASON}`;
            latest.onClick?.();
            if (latest.key === 'publish') {
                return '「发布」已触发，但还没有生效：界面上打开了「BOM矩阵明细」弹窗，真正的发布 / 取消 / 更新要由用户在弹窗里确认。不要重复调用';
            }
            if (latest.key === 'edit') {
                return '「编辑」已触发：界面上打开了矩阵编辑弹窗，接下来的读写走弹窗那一层（form.* / matrix.*）';
            }
            return `已执行：${latest.label}`;
        };
    });

    return {
        snapshot,
        handlers,
        events: [
            {
                id: 'selection.change',
                label: '工艺包 / 物料选中变化',
                mergeBy: ['table'],
                payload: [{name: 'table', type: 'text', required: true}, {name: 'rowId', type: 'text'}],
                hint: '用户选中工艺包或物料行时上报，连续变化只保留最后一次',
            },
            {
                id: 'tab.change',
                label: '矩阵标签切换',
                mergeBy: ['section'],
                payload: [{name: 'section', type: 'text', required: true}],
                hint: '用户切换矩阵标签页时上报，同一标签只保留最后一次',
            },
        ],
    };
}
