/**
 * V0386_V0389_V0419 工艺包查询（PLM）。
 *
 * 布局：顶部款号查询条 → 上方左右分栏（左「工艺包」列表 / 右「工艺包历史记录」）
 * → 下方详情标签页（物料列表 / 织造工艺列表 / 染色工艺表 / 缝制工艺表）。
 *
 * 三级从属，每一级换数据都清掉下一级：
 * 1. 按款号查工艺包：`/plm/design/processPack/list`，`AllVersion=false`（每个打样单一条）；
 * 2. 选工艺包 → 按它的打样单（DesignStyleID）再查一次，`AllVersion=true` 取全部版本；
 * 3. 选历史版本 → `/plm/design/processPack/info` 取详情，四个标签页各看一段数组。
 *
 * 左侧列表是**前端分页**：接口返回数组、没有总数，用 page/pageSize 反而算不出总条数，
 * 所以一次取全量、按页切片喂给表格（筛选 / 搜索只作用于当前页，与 FilterTable 的约定一致）。
 *
 * 界面桥声明全在 ./bridged.ts；本文件只把当前状态与表格实例交出去。
 */

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Form, Input, Splitter, Tabs, type TabsProps} from 'antd';
import {SearchOutlined} from '@ant-design/icons';
import type {ViewPageProps} from '@/pages/types.ts';
import {PageBreadcrumb} from '@/components/PageBreadcrumb.tsx';
import {
    FilterTable,
    type FilterTableApi,
    GridTable,
    type GridTableApi,
    type GridTableSelectedRowChangeInfo
} from '@/components/grid-table';
import {type ProcessPack, type ProcessPackMatch, type StyleMaterial} from '@/api/schemas/plm/processPack.ts';
import {processPackApi} from '@/api/modules/plm/processPack.ts';
import {ErrorMessage} from '@/api/request.ts';
import {toStringOrEmpty} from '@/utils';
import {usePageI18n} from '@/i18n/context';
import {emitActiveUIEvent, useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {HISTORY_COLUMNS, PACK_COLUMNS} from './columns';
import {
    createProcessPackBridge,
    DETAIL_TABS,
    type DetailTab,
    type PackListResult,
    type ProcessPackBridgeContext,
} from './bridged';
import './index.css';

/** 左侧列表每页条数（前端分页） */
const DEFAULT_PAGE_SIZE = 30;
/** 等一次列表请求落地的兜底时长（桥的 query.set 用） */
const LIST_REQUEST_TIMEOUT_MS = 12000;

/** 四个标签页的表格实例：key 与 DETAIL_TABS 一致（裸 GridTable，只读展示） */
type TabTableRefs = Record<DetailTab, GridTableApi | null>;

const EMPTY_TAB_TABLES: TabTableRefs = {materials: null, knit: null, dye: null, sew: null};

const ProcessPackPage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message} = App.useApp();
    const {t} = usePageI18n(view);

    // ---- 查询与工艺包列表（左上）----
    const [form] = Form.useForm<{ StyleCode?: string }>();
    const [query, setQuery] = useState<{ StyleCode: string } | null>(null);
    const [packs, setPacks] = useState<ProcessPack[]>([]);
    const [packsLoading, setPacksLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
    const packsTableRef = useRef<FilterTableApi | null>(null);
    const selectedPackRef = useRef<ProcessPack | null>(null);
    /** 列表请求序号：快速改款号时只认最后一次 */
    const packsSeqRef = useRef(0);
    const loadedAtRef = useRef<number | undefined>(undefined);
    /** 查询落地后要不要自动选中第一行（翻页不选） */
    const autoSelectPackRef = useRef(false);
    /** 桥的 query.set 等这次请求落地再回执 */
    const pendingQueryRef = useRef<{
        styleCode: string;
        resolve: (result: PackListResult) => void;
    } | null>(null);

    // ---- 工艺包历史记录（右上）----
    const [history, setHistory] = useState<ProcessPack[]>([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    /** 裸 GridTable：历史版本不做筛选 / 搜索，顺序（最新在前）就是它要表达的东西 */
    const historyTableRef = useRef<GridTableApi | null>(null);
    const historySeqRef = useRef(0);
    /** 当前历史数据属于哪个打样单（落地标记，桥的 packs.select 等它） */
    const historyLandIDRef = useRef('');

    // ---- 工艺包详情（下方四个标签页）----
    const [detail, setDetail] = useState<ProcessPack | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [activeTab, setActiveTab] = useState<DetailTab>('materials');
    const tabTableRefs = useRef<TabTableRefs>({...EMPTY_TAB_TABLES});
    const detailSeqRef = useRef(0);
    /** 当前详情属于哪个工艺包（落地标记，桥的 history.select 等它） */
    const detailLandIDRef = useRef('');

    /** 只结算同一款号的等待者：期间换成别的查询时，旧回执不能冒领新结果 */
    const settleQuery = useCallback((styleCode: string, result: PackListResult) => {
        const pending = pendingQueryRef.current;
        if (!pending || pending.styleCode !== styleCode) return;
        pendingQueryRef.current = null;
        pending.resolve(result);
    }, []);

    /** 新的查询压掉旧的等待者：旧调用立即拿到「已被替代」，不会一直悬着 */
    const supersedePendingQuery = useCallback(() => {
        const pending = pendingQueryRef.current;
        if (!pending) return;
        pendingQueryRef.current = null;
        pending.resolve({ok: false, rows: 0, superseded: true});
    }, []);

    /**
     * 清掉右侧与下方：换了一批工艺包 / 翻页之后，上一批的选中与详情都不再对应当前屏幕。
     * 同时把在途请求的序号推后，让它们落地时自己作废。
     */
    const resetDownstream = useCallback(() => {
        historySeqRef.current += 1;
        detailSeqRef.current += 1;
        setHistory([]);
        setHistoryLoading(false);
        setDetail(null);
        setDetailLoading(false);
        selectedPackRef.current = null;
        historyLandIDRef.current = '';
        detailLandIDRef.current = '';
        packsTableRef.current?.clearSelection();
        historyTableRef.current?.clearSelection();
    }, []);

    /**
     * 查工艺包列表（AllVersion=false）。
     * 款号可以不填：空款号查全部（后端把空的 StyleCode 当「不过滤」）。
     */
    const loadPacks = useCallback(async (styleCode: string) => {
        const code = styleCode.trim();
        const seq = ++packsSeqRef.current;
        let snapshot: PackListResult = {ok: true, rows: 0};
        setPacksLoading(true);
        try {
            const result = await processPackApi.list({StyleCode: code || undefined, AllVersion: false});
            if (seq !== packsSeqRef.current) return;
            const rows = result.data ?? [];
            snapshot = {ok: true, rows: rows.length};
            setPacks(rows);
            // 工艺包列表真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            setPage(1);
            resetDownstream();
            autoSelectPackRef.current = true;
        } catch (err) {
            if (seq !== packsSeqRef.current) return;
            snapshot = {ok: false, rows: 0};
            setPacks([]);
            resetDownstream();
            void message.error(ErrorMessage(err, t('数据加载失败')));
        } finally {
            if (seq === packsSeqRef.current) {
                setPacksLoading(false);
                settleQuery(code, snapshot);
            }
        }
    }, [message, resetDownstream, settleQuery, t]);

    /*
     * 查询由「点查询 / 桥的 query.set」直接触发，不走 `useEffect` 监听 query：
     * 那样会被 oxlint 判成 effect 里同步 setState（级联渲染），而且同一个款号
     * 连点两次查询时，引用变化的 effect 会多跑一趟。
     * 款号可以不填（空 = 查全部），这里不做非空拦截。
     */
    const runQuery = useCallback((styleCode: string) => {
        const code = styleCode.trim();
        if (pendingQueryRef.current && pendingQueryRef.current.styleCode !== code) {
            supersedePendingQuery();
        }
        setQuery({StyleCode: code});
        void loadPacks(code);
    }, [loadPacks, supersedePendingQuery]);

    /** 左侧当前页数据（前端切片） */
    const pagedPacks = useMemo(
        () => packs.slice((page - 1) * pageSize, page * pageSize),
        [packs, page, pageSize],
    );

    /** 查询落地后选中第一行（右侧历史跟着换）；翻页不触发 */
    useEffect(() => {
        if (!autoSelectPackRef.current) return;
        autoSelectPackRef.current = false;
        const key = toStringOrEmpty(pagedPacks[0]?.ProcessPackID);
        if (key) packsTableRef.current?.selectRowsByKeys([key]);
    }, [pagedPacks]);

    /**
     * 查某打样单的全部版本（AllVersion=true）。
     *
     * 同时带 StyleCode 与 DesignStyleID：后端两个条件都是「非空才参与过滤」，
     * 只传打样单在个别接口实现下会查不到（旧客户端也是两个都带）；
     * 两者一起传 = 该打样单的版本，范围最小也最准。
     */
    const loadHistory = useCallback(async (pack: ProcessPack) => {
        const designStyleID = toStringOrEmpty(pack.DesignStyleID).trim();
        const styleCode = toStringOrEmpty(pack.StyleCode).trim();
        const seq = ++historySeqRef.current;
        detailSeqRef.current += 1;
        setDetail(null);
        setDetailLoading(false);
        detailLandIDRef.current = '';
        if (!designStyleID && !styleCode) {
            setHistory([]);
            setHistoryLoading(false);
            historyLandIDRef.current = '';
            return;
        }
        setHistoryLoading(true);
        try {
            const result = await processPackApi.list({
                DesignStyleID: designStyleID || undefined,
                StyleCode: styleCode || undefined,
                AllVersion: true,
            });
            if (seq !== historySeqRef.current) return;
            setHistory(result.data ?? []);
            historyLandIDRef.current = designStyleID;
        } catch (err) {
            if (seq !== historySeqRef.current) return;
            setHistory([]);
            historyLandIDRef.current = '';
            void message.error(ErrorMessage(err, t('数据加载失败')));
        } finally {
            if (seq === historySeqRef.current) setHistoryLoading(false);
        }
    }, [message, t]);

    /** 历史数据落地后选中第一行（默认看最新版本） */
    useEffect(() => {
        if (history.length === 0) return;
        const key = toStringOrEmpty(history[0]?.ProcessPackID);
        if (key) historyTableRef.current?.selectRowsByKeys([key]);
    }, [history]);

    /** 查工艺包详情（四个标签页的数据都在这份响应里） */
    const loadDetail = useCallback(async (processPackID: string) => {
        const id = processPackID.trim();
        if (!id) return;
        const seq = ++detailSeqRef.current;
        setDetailLoading(true);
        try {
            const result = await processPackApi.info(id);
            if (seq !== detailSeqRef.current) return;
            setDetail(result.data ?? null);
            detailLandIDRef.current = id;
        } catch (err) {
            if (seq !== detailSeqRef.current) return;
            setDetail(null);
            detailLandIDRef.current = '';
            void message.error(ErrorMessage(err, t('工艺包详情加载失败')));
        } finally {
            if (seq === detailSeqRef.current) setDetailLoading(false);
        }
    }, [message, t]);

    const handlePackSelected = useCallback((info: GridTableSelectedRowChangeInfo) => {
        const record = info.record ? (info.record as ProcessPack) : null;
        selectedPackRef.current = record;
        emitActiveUIEvent('selection.change', {table: 'packs', rowId: toStringOrEmpty(record?.ProcessPackID) || null});
        if (!record) {
            historySeqRef.current += 1;
            detailSeqRef.current += 1;
            setHistory([]);
            setHistoryLoading(false);
            setDetail(null);
            setDetailLoading(false);
            historyLandIDRef.current = '';
            detailLandIDRef.current = '';
            historyTableRef.current?.clearSelection();
            return;
        }
        void loadHistory(record);
    }, [loadHistory]);

    const handleHistorySelected = useCallback((info: GridTableSelectedRowChangeInfo) => {
        const record = info.record ? (info.record as ProcessPack) : null;
        emitActiveUIEvent('selection.change', {
            table: 'history',
            rowId: toStringOrEmpty(record?.ProcessPackID) || null
        });
        if (!record) {
            detailSeqRef.current += 1;
            setDetail(null);
            setDetailLoading(false);
            detailLandIDRef.current = '';
            return;
        }
        void loadDetail(toStringOrEmpty(record.ProcessPackID));
    }, [loadDetail]);

    /** 翻页：换页后当前页没有选中行，右侧与下方一起清掉 */
    const handlePageChange = useCallback((nextPage: number, nextPageSize: number) => {
        setPage(nextPage);
        setPageSize(nextPageSize);
        resetDownstream();
    }, [resetDownstream]);

    const handleActiveTabChange = useCallback((key: string) => {
        const next = DETAIL_TABS.some((tab) => tab.key === key) ? (key as DetailTab) : 'materials';
        setActiveTab(next);
        emitActiveUIEvent('tab.change', {section: next});
    }, []);

    /**
     * 标签页数据：四段数组各自铺成普通对象。
     * 工艺行没有单一主键（ProcessID / 物料 / 部件 / 颜色 / 尺码 组合），
     * 这里补一个只用于表格行标识的 `__rowKey`（不显示、不进列目录）。
     */
    const tabRows = useMemo<Record<DetailTab, Array<Record<string, unknown>>>>(() => {
        const withRowKey = (rows: ProcessPackMatch[] | null | undefined) =>
            (rows ?? []).map((row, index) => ({...row, __rowKey: `row-${index}`}));
        return {
            materials: (detail?.StyleMaterials ?? []).map((row: StyleMaterial) => ({
                ...row,
                'Status': row.MaterialCode?.startsWith('D') ? '未绑定' : '已绑定',
                'Part': row.Part ? row.Part : row.MaterialCode?.startsWith("3") ? '成品' : ''
            })),
            knit: withRowKey(detail?.KnitProcess),
            dye: withRowKey(detail?.DyeProcess),
            sew: withRowKey(detail?.SewProcess),
        };
    }, [detail]);

    const tabItems = useMemo<TabsProps['items']>(
        () => DETAIL_TABS.map((tab) => ({
            key: tab.key,
            label: t(tab.label),
            children: (
                /*
                 * 包一层 flex 列：tabpane 是块级元素（高度由 `.ant-tabs-content > *` 的
                 * height:100% 给到），GridTable 根节点的 `flex:1` 在块级父级里不生效，
                 * 不包这层表格会按内容算高度、canvas 量不到可用高度（表现：tab 里一片空白）。
                 */
                <div style={{height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0}}>
                    {/* 裸 GridTable：四段工艺明细只读展示，不做筛选 / 搜索 */}
                    <GridTable
                        ref={(api) => {
                            tabTableRefs.current[tab.key] = api;
                        }}
                        columns={tab.columns}
                        records={tabRows[tab.key]}
                        rowKey={tab.key === 'materials' ? 'StyleMaterialID' : '__rowKey'}
                        widthMode={'autoWidth'}
                        loading={detailLoading}
                        emptyTip={detailLoading ? t('加载中…') : t('暂无数据')}
                    />
                </div>
            ),
        })),
        [detailLoading, t, tabRows],
    );

    /** 桥的 query.set：改款号重新查库，等请求落地再回执 */
    const applyQuery = useCallback((styleCode: string): Promise<PackListResult> =>
        new Promise<PackListResult>((resolve) => {
            supersedePendingQuery();
            pendingQueryRef.current = {styleCode, resolve};
            form.setFieldsValue({StyleCode: styleCode});
            runQuery(styleCode);
            window.setTimeout(() => {
                if (pendingQueryRef.current?.resolve !== resolve) return;
                pendingQueryRef.current = null;
                resolve({ok: false, rows: 0});
            }, LIST_REQUEST_TIMEOUT_MS);
        }), [form, runQuery, supersedePendingQuery]);

    const bridgeContext = useMemo<ProcessPackBridgeContext>(() => ({
        view,
        query,
        applyQuery,
        readPacksTable: () => packsTableRef.current,
        readHistoryTable: () => historyTableRef.current,
        readTabTable: (tab: DetailTab) => tabTableRefs.current[tab],
        activePack: () => selectedPackRef.current,
        detail,
        activeTab,
        setActiveTab: (tab: DetailTab) => handleActiveTabChange(tab),
        historyLandID: () => historyLandIDRef.current,
        detailLandID: () => detailLandIDRef.current,
        loadedAt: () => loadedAtRef.current,
    }), [view, query, applyQuery, detail, activeTab, handleActiveTabChange]);

    const bridge = useMemo(() => createProcessPackBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    /** ProcessPack 是递归生成的 interface（无隐式索引签名），铺成普通对象交给表格 */
    const pagedPackRows = useMemo(() => pagedPacks.map((item) => ({...item})), [pagedPacks]);
    const historyRows = useMemo(() => history.map((item) => ({...item})), [history]);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <Form
                className="page-search"
                form={form}
                layout="inline"
                style={{marginTop: 20}}
                onFinish={(values: { StyleCode?: string }) => {
                    runQuery(toStringOrEmpty(values.StyleCode));
                }}
            >
                <div className="preorder-form-toolbar">
                    <span className="pf-label">{t('款号:')}</span>
                    <Form.Item name="StyleCode">
                        <Input allowClear/>
                    </Form.Item>
                    <Form.Item>
                        <Button type="primary" htmlType="submit" icon={<SearchOutlined/>}>{t('查询')}</Button>
                    </Form.Item>
                </div>
            </Form>
            <div style={{
                flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
                padding: 5, border: '1px solid rgba(0, 0, 0, 0.1)', borderRadius: 10, overflow: 'hidden',
            }}>
                <Splitter vertical style={{flex: 1, minHeight: 0, height: 'auto'}}>
                    {/* 上方：左工艺包 / 右工艺包历史记录 */}
                    <Splitter.Panel className="splitter-pane-body" defaultSize="45%"
                                    style={{paddingBottom: 10, overflow: 'hidden'}}>
                        <Splitter style={{flex: 1, minHeight: 0, height: 'auto'}}>
                            <Splitter.Panel className="splitter-pane-body" defaultSize="52%"
                                            style={{paddingRight: 10, overflow: 'hidden'}}>
                                <div className="v0419-table-group">
                                    <div className="v0419-table-group-title">{t('工艺包')}</div>
                                    <div className="v0419-table-group-body">
                                        <FilterTable ref={packsTableRef} columns={PACK_COLUMNS} records={pagedPackRows}
                                                     rowKey={'ProcessPackID'} widthMode={'autoWidth'}
                                                     onSelectedChange={handlePackSelected} loading={packsLoading}
                                                     total={packs.length} page={page} pageSize={pageSize}
                                                     onPageChange={handlePageChange}
                                                     emptyTip={packsLoading ? t('加载中…') : t('按款号查询后显示工艺包')}/>
                                    </div>
                                </div>
                            </Splitter.Panel>
                            <Splitter.Panel className="splitter-pane-body" style={{overflow: 'hidden'}}>
                                <div className="v0419-table-group">
                                    <div className="v0419-table-group-title">{t('工艺包历史记录')}</div>
                                    <div className="v0419-table-group-body">
                                        {/* 裸 GridTable：历史版本不做筛选 / 搜索，只按顺序挑版本 */}
                                        <GridTable ref={historyTableRef} columns={HISTORY_COLUMNS} records={historyRows}
                                                   rowKey={'ProcessPackID'} widthMode={'autoWidth'}
                                                   onSelectedChange={handleHistorySelected} loading={historyLoading}
                                                   emptyTip={historyLoading ? t('加载中…') : t('选中左侧工艺包后显示历史版本')}/>
                                    </div>
                                </div>
                            </Splitter.Panel>
                        </Splitter>
                    </Splitter.Panel>
                    {/* 下方：详情四个标签页 */}
                    <Splitter.Panel className="splitter-pane-body" style={{overflow: 'hidden'}}>
                        <Tabs className="grid-table-expand-tabs page-tabs-fill"
                              size={'small'}
                              activeKey={activeTab}
                              onChange={handleActiveTabChange}
                              items={tabItems}/>
                    </Splitter.Panel>
                </Splitter>
            </div>
        </div>
    );
};

export default ProcessPackPage;
