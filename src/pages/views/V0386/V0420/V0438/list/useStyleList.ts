import {useCallback, useEffect, useRef, useState} from 'react';
import {App} from 'antd';
import {styleApi, type Style} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {stableStringify} from '@/utils';
import {
    DEFAULT_PAGE_SIZE,
    defaultDateRange,
    toStyleQuery,
    type StyleListLoadResult,
    type StyleQuery,
} from '../types';

/** 等一次列表请求落地的兜底时长（桥的 query.set 用） */
const QUERY_TIMEOUT_MS = 12000;

/**
 * 款式库列表状态。
 *
 * 抽成 hook 是为了让页面只负责界面、桥只读状态；
 * 请求序号保证「快速翻页 / 连点查询」时只认最后一次响应。
 */
export type StyleListState = {
    rows: Style[];
    loading: boolean;
    page: number;
    pageSize: number;
    total: number;
    query: StyleQuery;
    /** 改查询条件并等请求落地（landed = true 时 count/total 是这次查询的真实结果） */
    applyQuery: (next: StyleQuery) => Promise<StyleListLoadResult>;
    /** 按当前条件重查 */
    reload: () => Promise<void>;
    setPage: (page: number, pageSize: number) => void;
    /** 翻页并等新一页落地（桥的 page.set 用） */
    goPage: (page: number, pageSize: number) => Promise<StyleListLoadResult>;
};

export function useStyleList(): StyleListState {
    const {message} = App.useApp();
    const {t} = usePageI18n();

    const [rows, setRows] = useState<Style[]>([]);
    const [loading, setLoading] = useState(false);
    const [page, setPageState] = useState(1);
    const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
    const [total, setTotal] = useState(0);
    /** 首次进入与查询条一致：默认「半个月前 ~ 明天」 */
    const [query, setQuery] = useState<StyleQuery>(() => toStyleQuery({dateRange: defaultDateRange()}));

    const seqRef = useRef(0);
    /**
     * 桥的 query.set / page.set 在等这次请求落地再回执。
     *
     * `key` 是「查询条件 + 页码 + 每页条数」的指纹：只有对应条件的请求落地才算数，
     * 否则旧请求一回来就会把新查询的 Promise 提前兑现，回执里又成了旧数据。
     */
    const pendingQueryRef = useRef<{
        key: string;
        resolve: (result: StyleListLoadResult) => void;
    } | null>(null);
    /** 最近一次加载结果；等 React 把新 rows / total 提交到列表后，effect 里再兑现等待者 */
    const [loadOutcome, setLoadOutcome] = useState<{
        key: string;
        ok: boolean;
        count: number;
        total: number;
    } | null>(null);

    useEffect(() => {
        if (!loadOutcome) return;
        const pending = pendingQueryRef.current;
        if (!pending || pending.key !== loadOutcome.key) return;
        pendingQueryRef.current = null;
        pending.resolve({landed: loadOutcome.ok, count: loadOutcome.count, total: loadOutcome.total});
    }, [loadOutcome]);

    /** 新查询压掉旧的等待者：旧调用立即拿到「未落地」，不会一直悬着 */
    const supersedeQuery = useCallback(() => {
        const pending = pendingQueryRef.current;
        if (!pending) return;
        pendingQueryRef.current = null;
        pending.resolve({landed: false, count: 0, total: 0});
    }, []);

    const loadData = useCallback(async () => {
        const seq = ++seqRef.current;
        const key = stableStringify({query, page, pageSize});
        setLoading(true);
        try {
            const res = await styleApi.list(
                {
                    StyleCode: query.styleCode,
                    StyleName: query.styleName,
                    StyleType: query.styleType,
                    StyleTag: query.styleTag,
                    Customer: query.customer,
                    StartDate: query.startDate,
                    EndDate: query.endDate,
                },
                {page, pageSize},
            );
            if (seq !== seqRef.current) return;
            const nextRows = res.data ?? [];
            const nextTotal = res.page?.total ?? nextRows.length;
            setRows(nextRows);
            setTotal(nextTotal);
            if (pendingQueryRef.current?.key === key) {
                setLoadOutcome({key, ok: true, count: nextRows.length, total: nextTotal});
            }
        } catch (error) {
            if (seq !== seqRef.current) return;
            setRows([]);
            setTotal(0);
            if (pendingQueryRef.current?.key === key) {
                setLoadOutcome({key, ok: false, count: 0, total: 0});
            }
            void message.error(ErrorMessage(error, t('加载款式列表失败')));
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, [message, page, pageSize, query, t]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    /**
     * 改查询条件并等请求落地。
     *
     * 条件与当前完全一致时 state 不变、effect 不重跑 —— 这时直接按当前条件重查一次，
     * 否则「用同样的条件点查询」会没反应。
     */
    const applyQuery = useCallback((next: StyleQuery): Promise<StyleListLoadResult> =>
        new Promise<StyleListLoadResult>((resolve) => {
            const key = stableStringify({query: next, page: 1, pageSize});
            supersedeQuery();
            // 作废还在飞的旧请求：它的响应不能落到新条件上，也不能兑现新的等待者
            seqRef.current += 1;
            pendingQueryRef.current = {key, resolve};
            if (stableStringify(query) === stableStringify(next) && page === 1) {
                // state 不变时 effect 不会重跑，直接按当前条件再查一次
                void loadData();
            } else {
                setQuery(next);
                setPageState(1);
            }
            window.setTimeout(() => {
                if (pendingQueryRef.current?.resolve !== resolve) return;
                pendingQueryRef.current = null;
                resolve({landed: false, count: 0, total: 0});
            }, QUERY_TIMEOUT_MS);
        }), [loadData, page, pageSize, query, supersedeQuery]);

    const setPage = useCallback((nextPage: number, nextSize: number) => {
        // 用户翻页会按新页重查，等着的桥命令应立刻拿到「未落地」，不必拖到超时
        supersedeQuery();
        setPageSize(nextSize);
        setPageState(nextPage);
    }, [supersedeQuery]);

    /** 翻页并等落地：页 / 每页条数没变时 state 不变、effect 不重跑，这时按当前条件重查一次 */
    const goPage = useCallback((nextPage: number, nextSize: number): Promise<StyleListLoadResult> =>
        new Promise<StyleListLoadResult>((resolve) => {
            const key = stableStringify({query, page: nextPage, pageSize: nextSize});
            supersedeQuery();
            seqRef.current += 1;
            pendingQueryRef.current = {key, resolve};
            if (nextPage === page && nextSize === pageSize) {
                void loadData();
            } else {
                setPageSize(nextSize);
                setPageState(nextPage);
            }
            window.setTimeout(() => {
                if (pendingQueryRef.current?.resolve !== resolve) return;
                pendingQueryRef.current = null;
                resolve({landed: false, count: 0, total: 0});
            }, QUERY_TIMEOUT_MS);
        }), [loadData, page, pageSize, query, supersedeQuery]);

    const reload = useCallback(() => {
        supersedeQuery();
        return loadData();
    }, [loadData, supersedeQuery]);

    return {rows, loading, page, pageSize, total, query, applyQuery, reload, setPage, goPage};
}
