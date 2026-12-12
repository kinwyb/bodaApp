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
import {now, toStringOrEmpty} from '@/utils';
import {useQuotationListCommands} from './listCommands';
import type {QuotationListBridgeContext} from './listBridge';
import {toQuery, type QuotationListContext, type QuotationSearchValues, type QuotationViewParams} from './types';

const PAGE_SIZES = [100, 200, 300, 400, 500];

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

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const res = await quotationApi.list(mode, query, {page, pageSize});
            setRows(res.data);
            setTotal(res.page.total);
            tableRef.current?.clearSelection();
            setActiveRow(null);
        } catch (error) {
            void message.error(ErrorMessage(error, t('加载报价列表失败')));
        } finally {
            setLoading(false);
        }
    }, [message, mode, page, pageSize, query, t]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    useReloadOnTabActivate(loadData);

    /** 桥改的是 state，Form 的 store 不会跟着变；逐字段回写，避免界面停在旧条件 */
    const applyQuery = useCallback(async (next: QuotationQuery) => {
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
        setQuery(normalized);
        setPage(1);
    }, [form]);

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
        commands,
        activeRow,
        columns,
        readTable: () => tableRef.current,
        applyQuery,
        openDetail,
        openCreate,
    }), [activeRow, applyQuery, columns, commands, mode, openCreate, openDetail, query, view]);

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
