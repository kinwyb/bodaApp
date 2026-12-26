import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Form, Input} from 'antd';
import {DateRangePicker} from '@/components/DateRangePicker';
import {SearchOutlined} from '@ant-design/icons';
import dayjs from 'dayjs';
import type {SewProcess, SewProcessQuery} from '@/api';
import {sewProcessApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {FilterTable, type FilterTableApi} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import {toStringOrEmpty} from '@/utils';
import {createSewProcessBridge, type SewProcessBridgeContext} from './bridged';
import type {SearchValues, SewProcessViewParams} from './types';
import {toQuery, toSearchValues} from './types';
import {buildSewProcessColumns} from './columns';
import {SewProcessDetailPage} from './models/detail/SewProcessDetailPage';

/** 旧站 mounted 里的默认区间：半个月前 → 明天 */
const defaultRange = (): [dayjs.Dayjs, dayjs.Dayjs] => [dayjs().subtract(15, 'day'), dayjs().add(1, 'day')];

/**
 * V0386_V0389_V0391 生产管理 > 缝制工艺。
 *
 * 迁自旧站 `#/bangjiePLM/PLMdayang/sewProcess`。和织造工艺（V0390）同一套约定：
 * 双击行新开独立页签（View = `V0386_V0389_V0391_<工艺ID>`），列表 / 详情是两个页面实例。
 */
const SewProcessListPage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message} = App.useApp();
    const {t} = usePageI18n(view);
    const {openView} = useTabs();
    const [form] = Form.useForm<SearchValues>();
    const tableRef = useRef<FilterTableApi | null>(null);

    const initialRange = useMemo(() => defaultRange(), []);
    const [rows, setRows] = useState<SewProcess[]>([]);
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(100);
    const [total, setTotal] = useState(0);
    const [query, setQuery] = useState<SewProcessQuery>(() => toQuery({range: initialRange}));
    const loadedAtRef = useRef<number | undefined>(undefined);
    /** applyQuery 直接等这次请求落地；useEffect 跳过同一次状态变化，避免重复请求 */
    const skipNextLoadRef = useRef<{query: SewProcessQuery; page: number; pageSize: number} | null>(null);

    const columns = useMemo(() => buildSewProcessColumns(), []);

    const loadData = useCallback(async (override?: {
        query?: SewProcessQuery;
        page?: number;
        pageSize?: number;
    }) => {
        const currentQuery = override?.query ?? query;
        const currentPage = override?.page ?? page;
        const currentPageSize = override?.pageSize ?? pageSize;
        setLoading(true);
        try {
            const res = await sewProcessApi.list(currentQuery, {page: currentPage, pageSize: currentPageSize});
            setRows(res.data ?? []);
            setTotal(res.page?.total ?? res.data?.length ?? 0);
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            tableRef.current?.clearSelection();
        } catch (error) {
            void message.error(ErrorMessage(error, t('加载缝制工艺失败')));
        } finally {
            setLoading(false);
        }
    }, [message, query, page, pageSize, t]);

    useEffect(() => {
        const skip = skipNextLoadRef.current;
        if (skip && skip.query === query && skip.page === page && skip.pageSize === pageSize) {
            skipNextLoadRef.current = null;
            return;
        }
        void loadData();
    }, [loadData, page, pageSize, query]);

    /** 数据进表后按内容量一遍列宽（VTable 只会撑宽不会收缩，和 V0390 同样处理） */
    useEffect(() => {
        if (rows.length > 0) tableRef.current?.autoFitColumns();
    }, [rows]);

    useReloadOnTabActivate(loadData);

    const applyQuery = useCallback(async (next: SewProcessQuery) => {
        form.setFieldsValue(toSearchValues(next));
        skipNextLoadRef.current = {query: next, page: 1, pageSize};
        setQuery(next);
        setPage(1);
        await loadData({query: next, page: 1, pageSize});
    }, [form, loadData, pageSize]);

    const openDetail = useCallback((row: SewProcess) => {
        const processID = String(row.SewProcessID ?? '');
        if (!processID) {
            void message.warning(t('这一行没有工艺ID，打不开详情'));
            return;
        }
        const params: SewProcessViewParams = {
            sewProcessID: processID,
            styleCode: toStringOrEmpty(row.StyleCode),
        };
        openView(
            `${view}_${processID}`,
            params,
            {title: `${params.styleCode || processID} ${t('缝制工艺')}`, tabKey: processID},
        );
    }, [message, openView, t, view]);

    const bridgeContext = useMemo<SewProcessBridgeContext>(
        () => ({
            view,
            query,
            columns,
            readTable: () => tableRef.current,
            applyQuery,
            openDetail,
            loadedAt: () => loadedAtRef.current,
        }),
        [view, query, columns, applyQuery, openDetail],
    );
    const bridge = useMemo(() => createSewProcessBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <Form
                className="page-search"
                layout="inline"
                form={form}
                initialValues={{range: initialRange}}
                onFinish={(values) => applyQuery(toQuery(values))}
                style={{marginTop: 10, marginBottom: 8}}
            >
                <Form.Item name="range" label={t('创建日期')}>
                    <DateRangePicker
                        allowEmpty={[true, true]}
                        format="YYYY-MM-DD"
                        placeholder={[t('开始日期'), t('结束日期')]}
                    />
                </Form.Item>
                <Form.Item name="StyleCode" label={t('款号')}>
                    <Input placeholder={t('款号')} allowClear onPressEnter={() => form.submit()}/>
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
                    rowKey="SewProcessID"
                    loading={loading}
                    exportName={t('缝制工艺')}
                    total={total}
                    page={page}
                    pageSize={pageSize}
                    pageSizeOptions={[100, 200, 300, 400, 500]}
                    onPageChange={(nextPage, nextSize) => {
                        setPage(nextPage);
                        setPageSize(nextSize);
                    }}
                    onCellDblClick={(info) => {
                        // 表头 / 汇总行没有业务记录：双击列边界调列宽时 VTable 也会派发 dblclick_cell
                        if (info.isSummaryRow || !info.record) return;
                        openDetail(info.record as SewProcess);
                    }}
                />
            </div>
        </div>
    );
};

/** 列表页 / 详情页签的分派：带 sewProcessID 参数的就是详情 */
export const SewProcessPage: React.FC<ViewPageProps> = (props) => {
    const params = props.params as SewProcessViewParams | undefined;
    return params?.sewProcessID
        ? <SewProcessDetailPage {...props} params={params}/>
        : <SewProcessListPage {...props}/>;
};

export default SewProcessPage;
