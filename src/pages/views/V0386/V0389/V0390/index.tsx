import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Checkbox, Form, Input, Select} from 'antd';
import {SearchOutlined} from '@ant-design/icons';
import type {KnitProcessQuery, KnitProcess} from '@/api';
import {knitProcessApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi, type GridTableSelectedRowChangeInfo} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {fetchEmployeesByRole} from '@/services/employee';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import {stableStringify, toStringOrEmpty} from '@/utils';
import type {KnitProcessViewParams, SearchValues} from './types';
import {toQuery} from './types';
import {buildKnitProcessColumns} from './columns';
import {useKnitProcessCommands} from './command/list';
import type {KnitProcessListContext} from './command/types';
import {createKnitProcessBridge, type KnitProcessBridgeContext} from './bridged';
import {KnitProcessDetailPage} from './models/detail/KnitProcessDetailPage';

/** 桥的 query.set 最多等多久：超时先回执，避免 agent 一直挂住 */
const QUERY_TIMEOUT_MS = 12000;

/**
 * V0386_V0389_V0390 生产管理 > 织造工艺。
 *
 * 迁自旧站 `#/bangjiePLM/PLMdayang/weavingProcess`。旧站双击行是在列表页里切到页签视图，
 * 这里和打样单一样**新开独立页签**：View = `V0386_V0389_V0390_<工艺ID>`，
 * `registry.resolveViewPath` 会解析回本目录，所以列表 / 详情是两个独立页面实例。
 */
const KnitProcessListPage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {openView} = useTabs();
    const [form] = Form.useForm<SearchValues>();
    const tableRef = useRef<FilterTableApi | null>(null);
    const loadedAtRef = useRef<number | undefined>(undefined);

    const [rows, setRows] = useState<KnitProcess[]>([]);
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(100);
    const [total, setTotal] = useState(0);
    const [query, setQuery] = useState<KnitProcessQuery>(() => toQuery({}));
    const [activeRow, setActiveRow] = useState<KnitProcess | null>(null);
    const activeRowRef = useRef<KnitProcess | null>(null);
    const [dyUsers, setDyUsers] = useState<string[]>([]);

    /** 请求序号：连点查询 / 翻页时只认最后一次响应 */
    const seqRef = useRef(0);
    /** 桥的 query.set 等这次条件的新数据真正落到表格再回执 */
    const pendingQueryRef = useRef<{key: string; resolve: (landed: boolean) => void} | null>(null);
    /** 最近一次加载结果；等 React 把新 records 提交到表格后，effect 里再兑现 query.set */
    const [loadOutcome, setLoadOutcome] = useState<{key: string; ok: boolean} | null>(null);

    useEffect(() => {
        if (!loadOutcome) return;
        const pending = pendingQueryRef.current;
        if (!pending || pending.key !== loadOutcome.key) return;
        pendingQueryRef.current = null;
        pending.resolve(loadOutcome.ok);
    }, [loadOutcome]);

    /** 新查询压掉旧的等待者：旧调用立即拿到「未落地」回执，不会一直悬着 */
    const supersedeQuery = useCallback(() => {
        const pending = pendingQueryRef.current;
        if (!pending) return;
        pendingQueryRef.current = null;
        pending.resolve(false);
    }, []);

    const columns = useMemo(() => buildKnitProcessColumns(), []);

    const loadData = useCallback(async () => {
        const seq = ++seqRef.current;
        const queryKey = stableStringify(query);
        setLoading(true);
        try {
            const res = await knitProcessApi.list(query, {page, pageSize});
            if (seq !== seqRef.current) return;
            setRows(res.data ?? []);
            setTotal(res.page?.total ?? res.data?.length ?? 0);
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            tableRef.current?.clearSelection();
            activeRowRef.current = null;
            setActiveRow(null);
            if (pendingQueryRef.current) setLoadOutcome({key: queryKey, ok: true});
        } catch (error) {
            if (seq !== seqRef.current) return;
            // 当前条件没查出来就不能继续展示上一批行，否则界面和桥都会把旧数据当成新结果
            setRows([]);
            setTotal(0);
            tableRef.current?.clearSelection();
            activeRowRef.current = null;
            setActiveRow(null);
            if (pendingQueryRef.current) setLoadOutcome({key: queryKey, ok: false});
            void message.error(ErrorMessage(error, t('加载织造工艺失败')));
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, [message, query, page, pageSize, t]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    /**
     * 数据进表后按内容量一遍列宽：列定义写死了 width，VTable 在 setRecords 时
     * 只会把「比定义宽」的内容撑开，不会收缩；双击列边界虽然是 forceCompute，
     * 但要点在分隔线上才生效。这里在每次加载完成后主动跑一次，和双击同一套度量。
     */
    useEffect(() => {
        if (rows.length > 0) tableRef.current?.autoFitColumns();
    }, [rows]);

    useReloadOnTabActivate(loadData);

    /** 打样师候选：服务层有会话缓存，不必在每次查询时重拉 */
    useEffect(() => {
        void fetchEmployeesByRole('D')
            .then((list) => setDyUsers(list.map((item) => item.employee)))
            .catch(() => setDyUsers([]));
    }, []);

    /**
     * 桥改的是 state，Form 的 store 不会跟着变；逐字段回写，避免界面停在旧条件。
     *
     * 返回的 Promise 要等**这次条件的新数据真正画进表格**才兑现：
     * query.set 的回执补丁是从表格读行数的，提前返回就会把上一次查询的行
     * 当成新条件的查询结果。
     */
    const applyQuery = useCallback((next: KnitProcessQuery): Promise<boolean> =>
        new Promise<boolean>((resolve) => {
            form.setFieldsValue({
                StyleCode: next.StyleCode ?? '',
                ProgramName: next.ProgramName ?? '',
                ProductName: next.ProductName ?? '',
                CreateUser: next.CreateUser ?? '',
                disabled: next.Enable === -1,
            });
            const queryKey = stableStringify(next);
            supersedeQuery();
            // 作废还在飞的旧请求：它的响应不能落到新条件上，也不能兑现新的等待者
            seqRef.current += 1;
            pendingQueryRef.current = {key: queryKey, resolve};
            if (stableStringify(query) === queryKey && page === 1) {
                // state 不变时 effect 不会重跑，直接按当前条件再查一次
                void loadData();
            } else {
                setQuery(next);
                setPage(1);
            }
            window.setTimeout(() => {
                if (pendingQueryRef.current?.resolve !== resolve) return;
                pendingQueryRef.current = null;
                resolve(false);
            }, QUERY_TIMEOUT_MS);
        }), [form, loadData, page, query, supersedeQuery]);

    const openDetail = useCallback((row: KnitProcess) => {
        const processID = String(row.KnitProcessID ?? '');
        if (!processID) {
            void message.warning(t('这一行没有工艺ID，打不开详情'));
            return;
        }
        const params: KnitProcessViewParams = {
            knitProcessID: processID,
            styleCode: toStringOrEmpty(row.StyleCode),
            programName: toStringOrEmpty(row.ProgramName),
        };
        openView(
            `${view}_${processID}`,
            params,
            {title: `${params.styleCode || processID} ${t('织造工艺')}`, tabKey: processID},
        );
    }, [message, openView, t, view]);

    const setEnabled = useCallback(async (isEnable: 0 | 1) => {
        const selected = (tableRef.current?.getSelection().rows ?? []) as KnitProcess[];
        const ids = selected.map((row) => String(row.KnitProcessID)).filter(Boolean);
        if (ids.length === 0) {
            void message.warning(t('请先勾选工艺'));
            return;
        }
        try {
            for (const id of ids) await knitProcessApi.enableChange(id, isEnable);
            void message.success(isEnable === 1 ? t('启用成功') : t('停用成功'));
            await loadData();
        } catch (error) {
            void message.error(ErrorMessage(error, t('操作失败')));
        }
    }, [loadData, message, t]);

    const handleSelectedChange = useCallback((info: GridTableSelectedRowChangeInfo) => {
        const record = !info.record || info.isSummaryRow ? null : info.record as KnitProcess;
        activeRowRef.current = record;
        setActiveRow(record);
    }, []);

    const waitSelected = useCallback(async (rowId: string) => {
        for (let i = 0; i < 20; i += 1) {
            if (activeRowRef.current && String(activeRowRef.current.KnitProcessID) === rowId) return true;
            await new Promise((resolve) => window.setTimeout(resolve, 50));
        }
        return false;
    }, []);

    const getSelectedRows = useCallback(
        () => (tableRef.current?.getSelection().rows ?? []) as KnitProcess[],
        [],
    );

    const commandContext = useMemo<KnitProcessListContext>(
        () => ({
            message,
            modal,
            tableRef,
            activeRow,
            hasSelection: Boolean(activeRow),
            getSelectedRows,
            rows,
            reload: loadData,
            openDetail,
            setEnabled,
        }),
        [message, modal, activeRow, getSelectedRows, rows, loadData, openDetail, setEnabled],
    );

    const commands = useKnitProcessCommands(commandContext);

    const bridgeContext = useMemo<KnitProcessBridgeContext>(
        () => ({
            view,
            query,
            loading,
            commands,
            activeRow,
            columns,
            readTable: () => tableRef.current,
            applyQuery,
            dyUsers,
            openDetail,
            waitSelected,
            loadedAt: () => loadedAtRef.current,
        }),
        [view, query, loading, commands, activeRow, columns, applyQuery, dyUsers, openDetail, waitSelected],
    );
    const bridge = useMemo(() => createKnitProcessBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
            <Form
                className="page-search"
                layout="inline"
                form={form}
                initialValues={{disabled: false}}
                onFinish={(values) => applyQuery(toQuery(values))}
                style={{marginTop: 10, marginBottom: 8}}
            >
                <Form.Item name="StyleCode" label={t('款号')}>
                    <Input placeholder={t('款号')} allowClear onPressEnter={() => form.submit()}/>
                </Form.Item>
                <Form.Item name="ProgramName" label={t('程序名')}>
                    <Input placeholder={t('程序名')} allowClear onPressEnter={() => form.submit()}/>
                </Form.Item>
                <Form.Item name="ProductName" label={t('物料名称')}>
                    <Input placeholder={t('物料名称')} allowClear onPressEnter={() => form.submit()}/>
                </Form.Item>
                <Form.Item name="CreateUser" label={t('打样师')}>
                    <Select
                        placeholder={t('选打样师')}
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        style={{width: 150}}
                        options={dyUsers.map((name) => ({label: name, value: name}))}
                    />
                </Form.Item>
                <Form.Item name="disabled" valuePropName="checked">
                    <Checkbox>{t('停用')}</Checkbox>
                </Form.Item>
                <Form.Item>
                    <Button type="primary" icon={<SearchOutlined/>} onClick={() => form.submit()}>
                        {t('查询')}
                    </Button>
                </Form.Item>
            </Form>
            <div style={{flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column'}}>
                <FilterTable
                    ref={tableRef}
                    columns={columns}
                    records={rows}
                    rowKey="KnitProcessID"
                    multiSelect
                    loading={loading}
                    exportName={t('织造工艺')}
                    total={total}
                    page={page}
                    pageSize={pageSize}
                    pageSizeOptions={[100, 200, 300, 400, 500]}
                    onPageChange={(nextPage, nextSize) => {
                        setPage(nextPage);
                        setPageSize(nextSize);
                    }}
                    onSelectedChange={handleSelectedChange}
                    onCellDblClick={(info) => {
                        // 表头 / 汇总行没有业务记录：双击列边界调列宽时 VTable 也会派发
                        // dblclick_cell，这里不能顺手去开详情，否则报错打断自适应
                        if (info.isSummaryRow || !info.record) return;
                        openDetail(info.record as KnitProcess);
                    }}
                />
            </div>
        </div>
    );
};

/** 列表页 / 详情页签的分派：带 knitProcessID 参数的就是详情 */
export const KnitProcessPage: React.FC<ViewPageProps> = (props) => {
    const params = props.params as KnitProcessViewParams | undefined;
    return params?.knitProcessID
        ? <KnitProcessDetailPage {...props} params={params}/>
        : <KnitProcessListPage {...props}/>;
};

export default KnitProcessPage;
