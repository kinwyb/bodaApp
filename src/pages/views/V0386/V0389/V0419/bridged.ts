/**
 * V0386_V0389_V0419（工艺包查询）的界面桥声明。
 *
 * **这个文件存在本身就是「本页接入了界面桥」的标记**：工作台的导航清单靠它判定。
 *
 * 这一页是「三级从属」：
 * - packs（左上工艺包，AllVersion=false）选中一行 → history（右上历史版本，AllVersion=true）换成这个打样单的全部版本；
 * - history 选中一行 → 下方详情（info）换成这个版本的物料 / 织造 / 染色 / 缝制四段数组；
 * - 四个标签页是同一份详情的四种看法，同一时刻只渲染一个（antd Tabs 懒挂载）。
 *
 * 三条写法约束（与 V0375 的 bridged.ts 一致）：只放常量与纯函数，不导出组件、不调 hook；
 * 页面把「怎么取当前状态」以取值函数传进来；列定义与视图共用 ./columns 那一份。
 */

import type {AppColumnDef, FilterTableApi, GridTableApi} from '@/components/grid-table';
import type {ProcessPack} from '@/api/schemas/plm/processPack.ts';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {UIAction, UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import {toStringOrEmpty} from '@/utils';
import {
    DYE_PROCESS_COLUMNS,
    HISTORY_COLUMNS,
    KNIT_PROCESS_COLUMNS,
    MATERIAL_COLUMNS,
    PACK_COLUMNS,
    SEW_PROCESS_COLUMNS
} from './columns';

/** 下方四个标签页的 key */
export type DetailTab = 'materials' | 'knit' | 'dye' | 'sew';

/**
 * 标签页目录：页面按它渲染 Tabs，桥按它建四张表的读命令。
 * 加一个标签页只改这里 + 详情里那段数组，页面与桥都不用跟着改。
 */
export const DETAIL_TABS: ReadonlyArray<{ key: DetailTab; label: string; columns: AppColumnDef[] }> = [
    {key: 'materials', label: '物料列表', columns: MATERIAL_COLUMNS},
    {key: 'knit', label: '织造工艺列表', columns: KNIT_PROCESS_COLUMNS},
    {key: 'dye', label: '染色工艺表', columns: DYE_PROCESS_COLUMNS},
    {key: 'sew', label: '缝制工艺表', columns: SEW_PROCESS_COLUMNS},
];

function detailTabLabel(tab: DetailTab): string {
    return DETAIL_TABS.find((item) => item.key === tab)?.label ?? tab;
}

function isDetailTab(value: unknown): value is DetailTab {
    return DETAIL_TABS.some((item) => item.key === value);
}

/** 本页自述：告诉 agent 这一页该怎么操作 */
const GUIDE: UIGuide = {
    summary: 'PLM工艺包查询：按款号（可不填）查工艺包，选工艺包看它全部历史版本，选版本看物料 / 织造 / 染色 / 缝制四段工艺',
    steps: [
        '用 query.set 传 StyleCode（款号）查工艺包：**款号可以不传或传空**，等于查全部（数据量大，能填就填）',
        'packs 是工艺包列表（AllVersion=false，每个打样单一条）：用 packs.page 按显示行号取行，packs.select 传 rowId（ProcessPackID）选中',
        '**选中工艺包之后，history 才是这个打样单的全部版本**（AllVersion=true）：在此之前它装的是上一个打样单的版本',
        'history.select 传 rowId（ProcessPackID）选中一个版本，下方详情随之切换（默认自动选中最新版本）',
        '详情有四个标签页，界面同一时刻只渲染一个：要读哪一张先 tab.switch 切过去',
        '取数各用各的前缀：物料列表 materials.page、织造 knit.page、染色 dye.page、缝制 sew.page（行号从 0 起）',
    ],
    terms: {
        工艺包: 'packs，一行一个打样单的当前工艺包（ProcessPackID），AllVersion=false 时每个打样单只有一条',
        历史记录: 'history，同一打样单的全部版本（AllVersion=true），按最新在前排列；选中哪个版本决定下方详情',
        物料列表: 'materials，详情里的 StyleMaterials，一行一个款式物料（MaterialType 1=织造 2=染色 3=缝制）',
        织造工艺: 'knit，详情里的 KnitProcess，比染色 / 缝制多一列色纱色',
        染色工艺: 'dye，详情里的 DyeProcess',
        缝制工艺: 'sew，详情里的 SewProcess',
        标签页: '四个 tab，key 分别是 materials / knit / dye / sew',
    },
    cautions: [
        '款号可以不填：query.set 不传 / 传空串 = 查全部工艺包（量大时先填款号收窄）',
        '三级从属：选工艺包 → 历史版本换；选版本 → 详情换。选中命令的回执会等下一级落地；回执说没等到时，稍后用对应表的 page 再试',
        '左侧列表是前端分页：page 只影响当前屏幕显示的行，筛选 / 搜索也只作用于当前页，不是重新查库',
        'history 是裸表格，没有筛选 / 搜索命令：历史版本按最新在前排列，直接按行号取即可',
        '详情四张表也是裸表格（没有筛选 / 搜索命令）：直接按行号取，不要去找 materials.filter 这类命令',
        'readable 为 false 的表，total 是 0 但意思是「不知道」——别回答「这一页没有数据」，先 tab.switch',
        '详情四张表只读，没有编辑 / 保存入口',
    ],
};

/** 一次工艺包查询的结果（query.set 要等请求真的回来才回执） */
export type PackListResult = {
    ok: boolean;
    rows: number;
    /** 期间又发起了新的查询，这次回执已经不能代表当前页面 */
    superseded?: boolean;
};

/** 页面交给桥的东西：只有状态与能力，没有桥的结构 */
export type ProcessPackBridgeContext = {
    view: string;
    /** 当前查询条件（款号）；还没查过是 null */
    query: { StyleCode: string } | null;
    /** 按新款号重新查库，等请求落地再把结果交出来 */
    applyQuery: (styleCode: string) => Promise<PackListResult>;
    /** 左上工艺包表实例 */
    readPacksTable: () => FilterTableApi | null;
    /** 右上历史记录表实例（裸 GridTable：没有筛选 / 搜索，只有行与选中） */
    readHistoryTable: () => GridTableApi | null;
    /** 取某个详情标签页的表格实例（裸 GridTable）；没渲染过（没切过去）就是 null */
    readTabTable: (tab: DetailTab) => GridTableApi | null;
    /** 最新选中的工艺包（ref 版）：packs.select 等历史落地时要用它的打样单号 */
    activePack: () => ProcessPack | null;
    /** 当前详情（视图形态） */
    detail: ProcessPack | null;
    activeTab: DetailTab;
    setActiveTab: (tab: DetailTab) => void;
    /** 当前历史数据属于哪个打样单（落地标记，ref） */
    historyLandID: () => string;
    /** 当前详情属于哪个工艺包（落地标记，ref） */
    detailLandID: () => string;
    /** 工艺包列表的加载时刻（ms）；列表数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

const PACKS_UNREADABLE = '工艺包列表还没渲染：用 query.set 查询（款号可留空）';
const HISTORY_UNREADABLE = '工艺包历史记录还没出来：先在 packs 选中一个工艺包（packs.select）';

function nextFrame(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 16));
}

/** 轮询落地标记：页面把「下一级已经换成这一条」写进 ref，桥等它对上再回执 */
async function waitForLanding(read: () => string, expect: string, timeoutMs = 3000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (read() === expect) return true;
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return read() === expect;
}

function tabUnreadableReason(ctx: ProcessPackBridgeContext, tab: DetailTab): string {
    const label = detailTabLabel(tab);
    return ctx.activeTab === tab
        ? `「${label}」正在渲染，稍后重试，或重新 ui_observe`
        : `「${label}」此刻没打开：先用 tab.switch 把 key 设为 ${tab}`;
}

export function createProcessPackBridge(getContext: () => ProcessPackBridgeContext): UIBridgeHost {
    const read = getContext;

    const packs = createTableBridge({
        name: 'packs',
        columns: PACK_COLUMNS,
        rowKey: 'ProcessPackID',
        readTable: () => read().readPacksTable(),
        unreadableReason: () => PACKS_UNREADABLE,
        keyFields: ['DesignStyleID', 'DesignType', 'OrderCode', 'StyleCode', 'ProductName', 'Version'],
        columnHints: {
            DesignStyleID: '打样单号：右侧历史记录按它查（同一打样单的全部版本）',
            Version: '版本号',
            StyleCode: '款号：查询条件 query.set 的 StyleCode 就是它',
        },
        // 选中工艺包后页面会按打样单重查历史：等历史数据换成这个打样单的再回执
        waitSelected: async (rowId) => {
            const pack = read().activePack();
            if (!pack || toStringOrEmpty(pack.ProcessPackID) !== rowId) return false;
            const designStyleID = toStringOrEmpty(pack.DesignStyleID);
            if (!designStyleID) return true;
            return waitForLanding(() => read().historyLandID(), designStyleID);
        },
        readLoadedAt: () => read().loadedAt(),
        refresh: async () => {
            const result = await read().applyQuery(read().query?.StyleCode ?? '');
            if (!result.ok) throw new Error('重新查询工艺包列表失败');
        },
    });

    const history = createTableBridge({
        name: 'history',
        columns: HISTORY_COLUMNS,
        rowKey: 'ProcessPackID',
        readTable: () => read().readHistoryTable(),
        unreadableReason: () => HISTORY_UNREADABLE,
        keyFields: ['Version', 'CreateUser', 'CreateTime', 'UpdateUser', 'UpdateTime'],
        columnHints: {
            Version: '版本号：同一打样单的多个工艺包版本，默认选中最新一条',
            CreateTime: '创建时间',
            UpdateTime: '更新时间',
        },
        // 选中版本后页面会拉详情：等 detail 落地再回执
        waitSelected: (rowId) => waitForLanding(() => read().detailLandID(), rowId),
    });

    /** 四个详情表：同一份详情的四段数组，只有当前标签页可读 */
    const tabBridges = DETAIL_TABS.map((tab) => createTableBridge({
        name: tab.key,
        columns: tab.columns,
        rowKey: tab.key === 'materials' ? 'StyleMaterialID' : '__rowKey',
        readTable: () => read().readTabTable(tab.key),
        unreadableReason: () => tabUnreadableReason(read(), tab.key),
        keyFields: tab.key === 'materials'
            ? ['Part', 'MaterialCode', 'MaterialName', 'MaterialSpec', 'MaterialTypeVal', 'Measdoc']
            : ['ProcessName', 'Part', 'PartSize', 'Color', 'Size', 'MaterialCode', 'MaterialName', 'Dishu', 'UseNum'],
        columnHints: tab.key === 'materials'
            ? {Part: '部件名称', MaterialCode: '物料编码', Measdoc: '单位'}
            : {
                ProcessName: '工艺名称',
                Part: '部件',
                PartSize: '部件尺码',
                Color: '颜色',
                KnitColor: '色纱色（只有织造工艺有）',
                Dishu: '底数',
                UseNum: '子项用量',
            },
    }));

    const queryFields = (): UIField[] => [
        {id: 'StyleCode', label: '款号', type: 'text', value: toStringOrEmpty(read().query?.StyleCode)},
    ];

    const querySetAction = (): UIAction => ({
        id: 'query.set',
        label: '按款号查询工艺包',
        group: 'filter',
        params: [{name: 'StyleCode', type: 'text', hint: '款号：可以不传或传空，等于查全部'}],
    });

    const actions = (): UIAction[] => [
        ...packs.actions(),
        ...history.actions(),
        ...tabBridges.flatMap((bridge) => bridge.actions()),
        querySetAction(),
    ];

    const snapshot = (): UISnapshotData => {
        const ctx = read();
        return {
            view: ctx.view,
            title: '工艺包查询',
            mode: 'list',
            guide: GUIDE,
            actions: actions(),
            query: queryFields(),
            tables: [
                packs.data(),
                history.data(),
                ...DETAIL_TABS.map((tab, index) => tabBridges[index].data({
                    visible: ctx.activeTab === tab.key,
                })),
            ],
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...packs.handlers,
        ...history.handlers,
        ...tabBridges.reduce<Record<string, UIBridgeHandler>>(
            (all, bridge) => ({...all, ...bridge.handlers}),
            {},
        ),

        'query.set': async (params) => {
            const styleCode = toStringOrEmpty(params.StyleCode).trim();
            const result = await read().applyQuery(styleCode);
            const scope = styleCode === '' ? '全部款号' : `款号「${styleCode}」`;
            if (!result.ok) {
                if (result.superseded) {
                    return `已按${scope}发起查询，但期间又发起了新的查询，这次回执作废；请以最新查询结果为准`;
                }
                return `已按${scope}发起查询，但请求失败或超时（列表还是原来的样子）：先确认网络 / 后端，再重试一次`;
            }
            if (result.rows === 0) {
                return `已按${scope}重新查询：没有匹配的工艺包`;
            }
            return `已按${scope}重新查询：${result.rows} 个工艺包。用 packs.page 取行、packs.select 选中（右侧历史会自动切到这个打样单的全部版本）`;
        },

        'tab.switch': async (params) => {
            const key = params.key;
            if (!isDetailTab(key)) {
                throw new Error(`未知的标签页：${String(key)}。可选 ${DETAIL_TABS.map((item) => item.key).join(' / ')}`);
            }
            const ctx = read();
            if (ctx.activeTab === key) {
                const total = ctx.readTabTable(key)?.getDisplayInfo().rowCount ?? 0;
                return `已经在「${detailTabLabel(key)}」这一页（${total} 行）`;
            }
            ctx.setActiveTab(key);
            await nextFrame();
            const table = read().readTabTable(key);
            if (!table) {
                return `已切到「${detailTabLabel(key)}」，但表格还没渲染出来：稍后用 ${key}.page 读一次`;
            }
            const total = table.getDisplayInfo().rowCount;
            if (total === 0) {
                return `已切到「${detailTabLabel(key)}」，表格当前 0 行（可能还在渲染，也可能这个版本没有这段工艺）：用 ${key}.page 读一次确认`;
            }
            return `已切到「${detailTabLabel(key)}」（${total} 行），用 ${key}.page 取行`;
        },
    };

    return {
        snapshot,
        handlers,
        events: [
            {
                id: 'selection.change',
                label: '工艺包 / 历史版本选中变化',
                mergeBy: ['table'],
                payload: [{name: 'table', type: 'text', required: true}, {name: 'rowId', type: 'text'}],
                hint: '用户选中工艺包或历史版本行时上报，连续变化只保留最后一次',
            },
            {
                id: 'tab.change',
                label: '详情标签切换',
                mergeBy: ['section'],
                payload: [{name: 'section', type: 'text', required: true}],
                hint: '用户切换详情标签页时上报，同一标签只保留最后一次',
            },
        ],
    };
}
