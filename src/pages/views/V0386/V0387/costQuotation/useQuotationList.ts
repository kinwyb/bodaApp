import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Form} from 'antd';
import dayjs from 'dayjs';
import type {DesignCostList, QuotationMode, QuotationQuery} from '@/api';
import {quotationApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {AppColumnDef, FilterTableApi, GridTableSelectedRowChangeInfo} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import {now, stableStringify, toStringOrEmpty} from '@/utils';
import {useQuotationListCommands} from './listCommands';
import type {QuotationListBridgeContext} from './listBridge';
import {toQuery, type QuotationListContext, type QuotationSearchValues, type QuotationViewParams} from './types';

const PAGE_SIZES = [100, 200, 300, 400, 500];
/** 桥的 query.set 最多等多久：超时先回执，避免 agent 一直挂住 */
const QUERY_TIMEOUT_MS = 12000;

/**
 * 报价列表的状态与动作（销售 / 财务共用）。
 *
 * 只负责「查、选、翻页、打开弹窗」，桥与 JSX 由页面目录组装 ——
 * 桥宿主必须在页面 `index.tsx` 里注册（工作台按页面目录判断有没有接桥）。
 */
export function useQuotationList(mode: QuotationMode, view: string, columns: AppColumnDef[]) {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {openView} = useTabs();
    const [form] = Form.useForm<QuotationSearchValues>();
    const tableRef = useRef<FilterTableApi | null>(null);

    const [rows, setRows] = useState<DesignCostList[]>([]);
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(100);
    const [total, setTotal] = useState(0);
    const [query, setQuery] = useState<QuotationQuery>(() => toQuery({}));
    const [activeRow, setActiveRow] = useState<DesignCostList | null>(null);
    const [createOpen, setCreateOpen] = useState(false);
    const [createVariant, setCreateVariant] = useState<'custom' | 'copy'>('custom');

    /** 请求序号：连点查询 / 翻页时只认最后一次响应 */
    const seqRef = useRef(0);
    const loadedAtRef = useRef<number | undefined>(undefined);
    /**
     * 桥的 query.set 在等这次查询真正落到表格再回执。
     *
     * `key` 是发起查询时的条件指纹：只有对应条件的请求落地才算数，
     * 否则旧请求一回来就会把新查询的 Promise 提前兑现，补丁里又成了旧数据。
     */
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

    const loadData = useCallback(async () => {
        const seq = ++seqRef.current;
        const queryKey = stableStringify(query);
        setLoading(true);
        try {
            const res = await quotationApi.list(mode, query, {page, pageSize});
            if (seq !== seqRef.current) return;
            setRows(res.data);
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            setTotal(res.page.total);
            tableRef.current?.clearSelection();
            setActiveRow(null);
            if (pendingQueryRef.current) setLoadOutcome({key: queryKey, ok: true});
        } catch (error) {
            if (seq !== seqRef.current) return;
            // 当前条件没查出来就不能继续展示上一批行，否则界面和桥都会把旧数据当成新结果
            setRows([]);
            setTotal(0);
            tableRef.current?.clearSelection();
            setActiveRow(null);
            if (pendingQueryRef.current) setLoadOutcome({key: queryKey, ok: false});
            void message.error(ErrorMessage(error, t('加载报价列表失败')));
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, [message, mode, page, pageSize, query, t]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    useReloadOnTabActivate(loadData);

    /**
     * 桥改的是 state，Form 的 store 不会跟着变；逐字段回写，避免界面停在旧条件。
     *
     * 返回的 Promise 要等**这次条件的新数据真正画进表格**才兑现：
     * query.set 的回执补丁是从表格读行数的，提前返回就会把上一次查询的 100 条
     * 当成新条件的查询结果。
     */
    const applyQuery = useCallback((next: QuotationQuery): Promise<boolean> =>
        new Promise<boolean>((resolve) => {
            const end = now();
            const start = end.subtract(1, 'month');
            const normalized: QuotationQuery = {
                ...next,
                CreateStartDate: next.CreateStartDate || start.format('YYYY-MM-DD'),
                CreateEndDate: next.CreateEndDate || end.format('YYYY-MM-DD'),
            };
            form.setFieldsValue({
                range: [dayjs(normalized.CreateStartDate), dayjs(normalized.CreateEndDate)],
                StyleCode: normalized.StyleCode ?? '',
                OrderCode: normalized.OrderCode ?? '',
                IsCheck: normalized.IsCheck || undefined,
                IsAudit: normalized.IsAudit || undefined,
            });
            const queryKey = stableStringify(normalized);
            supersedeQuery();
            // 作废还在飞的旧请求：它的响应不能落到新条件上，也不能兑现新的等待者
            seqRef.current += 1;
            pendingQueryRef.current = {key: queryKey, resolve};
            if (stableStringify(query) === queryKey && page === 1) {
                // state 不变时 effect 不会重跑，直接按当前条件再查一次
                void loadData();
            } else {
                setQuery(normalized);
                setPage(1);
            }
            window.setTimeout(() => {
                if (pendingQueryRef.current?.resolve !== resolve) return;
                pendingQueryRef.current = null;
                resolve(false);
            }, QUERY_TIMEOUT_MS);
        }), [form, loadData, page, query, supersedeQuery]);

    const openDetail = useCallback((row: DesignCostList) => {
        const costID = String(row.CostID ?? '');
        if (!costID) {
            void message.warning(t('这一行没有报价单 ID，打不开详情'));
            return;
        }
        const params: QuotationViewParams = {costID};
        const label = mode === 'sale' ? t('销售报价') : t('财务报价');
        openView(`${view}_${costID}`, params, {
            title: `${toStringOrEmpty(row.StyleCode) || costID} ${label}`,
            tabKey: costID,
        });
    }, [message, mode, openView, t, view]);

    const openCreate = useCallback((kind: 'custom' | 'copy') => {
        setCreateVariant(kind);
        setCreateOpen(true);
    }, []);

    const handleSelectedChange = useCallback((info: GridTableSelectedRowChangeInfo) => {
        setActiveRow(!info.record || info.isSummaryRow ? null : info.record as DesignCostList);
    }, []);

    const commandContext = useMemo<QuotationListContext>(() => ({
        message,
        modal,
        tableRef,
        mode,
        query,
        activeRow,
        reload: loadData,
        openDetail,
        openCreate,
    }), [activeRow, loadData, message, modal, mode, openCreate, openDetail, query]);

    const commands = useQuotationListCommands(commandContext);

    const bridgeContext = useMemo<QuotationListBridgeContext>(() => ({
        view,
        mode,
        query,
        loading,
        commands,
        activeRow,
        columns,
        readTable: () => tableRef.current,
        applyQuery,
        openDetail,
        openCreate,
        loadedAt: () => loadedAtRef.current,
    }), [activeRow, applyQuery, columns, commands, loading, mode, openCreate, openDetail, query, view]);

    return {
        form,
        tableRef,
        rows,
        loading,
        page,
        pageSize,
        total,
        query,
        activeRow,
        commands,
        bridgeContext,
        createOpen,
        createVariant,
        loadData,
        openDetail,
        handleSelectedChange,
        setPage,
        setPageSize,
        setQuery,
        setCreateOpen,
        pageSizeOptions: PAGE_SIZES,
    };
}

export type QuotationListState = ReturnType<typeof useQuotationList>;
