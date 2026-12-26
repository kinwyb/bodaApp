import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Form, Input} from 'antd';
import {DateRangePicker} from '@/components/DateRangePicker';
import {SearchOutlined} from '@ant-design/icons';
import dayjs from 'dayjs';
import type {SewProcessWork, SewProcessWorkQuery} from '@/api';
import {sewProcessApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi, type GridTableCellStyleInfo, type GridTableEditableCellInfo, type GridTableSelectedRowChangeInfo} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import {toStringOrEmpty} from '@/utils';
import type {SearchValues, SewProcessWorkViewParams} from './types';
import {toQuery, toSearchValues} from './types';
import {buildSewProcessWorkColumns} from './columns';
import {createSewProcessWorkBridge, type SewProcessWorkBridgeContext} from './bridged';
import {useSewProcessWorkCommands} from './command/list';
import type {SewProcessWorkListContext} from './command/types';
import {SewProcessWorkDetailPage} from './models/detail/SewProcessWorkDetailPage';

/** 旧站 mounted 里的默认区间：半个月前 → 明天 */
const defaultRange = (): [dayjs.Dayjs, dayjs.Dayjs] => [dayjs().subtract(15, 'day'), dayjs().add(1, 'day')];

/**
 * 行内只放开这两列；`'auto'` 让表格按列类型取数字编辑器，
 * 同时会惰性注册 antd 编辑器（本页没有别处注册过）。
 */
const INLINE_EDIT_FIELDS = {TotalGs: 'auto', TotalGj: 'auto'};

/**
 * V0386_V0389_V0392 生产管理 > 缝制工序。
 *
 * 迁自旧站 `#/bangjiePLM/PLMdayang/sewGx`（列表 634e / 详情 b9f7），与缝制工艺（V0391）
 * 同一套约定：双击行新开独立页签，列表 / 详情是两个页面实例。
 */
const SewProcessWorkListPage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {openView} = useTabs();
    const [form] = Form.useForm<SearchValues>();
    const tableRef = useRef<FilterTableApi | null>(null);

    const initialRange = useMemo(() => defaultRange(), []);
    const [rows, setRows] = useState<SewProcessWork[]>([]);
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(100);
    const [total, setTotal] = useState(0);
    const [query, setQuery] = useState<SewProcessWorkQuery>(() => toQuery({range: initialRange}));
    const [activeRow, setActiveRow] = useState<SewProcessWork | null>(null);
    const activeRowRef = useRef<SewProcessWork | null>(null);
    const skipNextLoadRef = useRef<{query: SewProcessWorkQuery; page: number; pageSize: number} | null>(null);
    /** 「编辑」命令指定的行：只有这一行的工时 / 工价可以改；换行会提交上一行再接着编辑新行 */
    const [editRowID, setEditRowID] = useState('');
    /** 编辑会随着选行移动，用 ref 保存「上一行有没有改过 / 改前是多少」，避免事件里读到旧 state */
    const editRef = useRef<{
        id: string;
        dirty: boolean;
        snapshot: {id: string; TotalGs: SewProcessWork['TotalGs']; TotalGj: SewProcessWork['TotalGj']} | null;
    }>({id: '', dirty: false, snapshot: null});
    /** 选行事件里要拿最新行数据（提交上一行的改动） */
    const rowsRef = useRef<SewProcessWork[]>([]);
    rowsRef.current = rows;
    const loadedAtRef = useRef<number | undefined>(undefined);

    const columns = useMemo(() => buildSewProcessWorkColumns(), []);

    const loadData = useCallback(async (override?: {
        query?: SewProcessWorkQuery;
        page?: number;
        pageSize?: number;
    }) => {
        const currentQuery = override?.query ?? query;
        const currentPage = override?.page ?? page;
        const currentPageSize = override?.pageSize ?? pageSize;
        setLoading(true);
        try {
            const res = await sewProcessApi.workPage(currentQuery, {page: currentPage, pageSize: currentPageSize});
            setRows(res.data);
            setTotal(res.page.total);
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            tableRef.current?.clearSelection();
            activeRowRef.current = null;
            setActiveRow(null);
            setEditRowID('');
            editRef.current = {id: '', dirty: false, snapshot: null};
        } catch (error) {
            void message.error(ErrorMessage(error, t('加载缝制工序失败')));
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

    useEffect(() => {
        if (rows.length > 0) tableRef.current?.autoFitColumns();
    }, [rows]);

    useReloadOnTabActivate(loadData);

    const applyQuery = useCallback(async (next: SewProcessWorkQuery) => {
        form.setFieldsValue(toSearchValues(next));
        skipNextLoadRef.current = {query: next, page: 1, pageSize};
        setQuery(next);
        setPage(1);
        await loadData({query: next, page: 1, pageSize});
    }, [form, loadData, pageSize]);

    const openDetail = useCallback((row: SewProcessWork, copy = false) => {
        const workID = String(row.SewProcessWorkID ?? '');
        if (!workID) {
            void message.warning(t('这一行没有单据编码，打不开详情'));
            return;
        }
        const params: SewProcessWorkViewParams = {
            sewProcessWorkID: workID,
            styleCode: toStringOrEmpty(row.StyleCode),
            copy: copy || undefined,
        };
        openView(
            `${view}_${workID}`,
            params,
            {
                title: `${params.styleCode || workID} ${copy ? t('工序（复制）') : t('工序')}`,
                // 复制每次都要一个新页签，否则会复用上一次复制但没保存的那一页
                tabKey: copy ? `${workID}-copy-${Date.now()}` : workID,
            },
        );
    }, [message, openView, t, view]);

    const patchRow = useCallback((id: string, patch: Partial<SewProcessWork>) => {
        // 原地改记录：表格内部用的就是这批对象，改完不需要 setRows 也能读到新值；
        // setRows 会把整表 records 换掉、打断正在编辑的单元格与选中态。
        setRows((prev) => {
            const target = prev.find((row) => String(row.SewProcessWorkID) === id);
            if (target) Object.assign(target, patch);
            return prev;
        });
        // 选中行可能是表格内部持有的另一份引用，同步改一次，命令里读到的才是最新值
        setActiveRow((prev) => {
            if (prev && String(prev.SewProcessWorkID) === id) Object.assign(prev, patch);
            return prev;
        });
    }, []);

    const copyCode = useCallback(async () => {
        const id = toStringOrEmpty(activeRow?.SewProcessWorkID);
        if (!id) return;
        if (!navigator.clipboard?.writeText) {
            void message.warning(t('当前环境不支持剪贴板'));
            return;
        }
        try {
            await navigator.clipboard.writeText(id);
            void message.success(t('已复制单据编码'));
        } catch {
            void message.error(t('复制失败'));
        }
    }, [activeRow, message, t]);

    /** 退出编辑（不回滚） */
    const clearEdit = useCallback(() => {
        editRef.current = {id: '', dirty: false, snapshot: null};
        setEditRowID('');
    }, []);

    /** 把某一行的工时 / 工价提交到后端（列表行不带明细，先取完整详情再整体保存） */
    const commitRow = useCallback(async (id: string, target: SewProcessWork) => {
        const detail = await sewProcessApi.workInfo(id);
        await sewProcessApi.workSave({
            ...detail,
            TotalGs: Number(target.TotalGs) || 0,
            TotalGj: Number(target.TotalGj) || 0,
        });
    }, []);

    /** 让某一行进入编辑态，并记下改前的值（取消时恢复） */
    const startEditFor = useCallback((row: SewProcessWork) => {
        const id = String(row.SewProcessWorkID ?? '');
        if (!id) return;
        editRef.current = {
            id,
            dirty: false,
            snapshot: {id, TotalGs: row.TotalGs, TotalGj: row.TotalGj},
        };
        setEditRowID(id);
    }, []);

    const beginEdit = useCallback(() => {
        if (!activeRow) {
            void message.warning(t('请先选中一条'));
            return;
        }
        startEditFor(activeRow);
    }, [activeRow, message, startEditFor, t]);

    const cancelEdit = useCallback(() => {
        const snap = editRef.current.snapshot;
        if (snap) {
            patchRow(snap.id, {
                TotalGs: snap.TotalGs,
                TotalGj: snap.TotalGj,
            });
            // 记录是原地改的，主动重绘一次，让格子里的数字回到编辑前
            tableRef.current?.getTable()?.render();
        }
        clearEdit();
    }, [clearEdit, patchRow]);

    const saveEdit = useCallback(async () => {
        const {id, dirty, snapshot} = editRef.current;
        if (!id) return;
        const target = rowsRef.current.find((row) => String(row.SewProcessWorkID) === id);
        const changed = Boolean(target && snapshot) && (
            Number(target?.TotalGs) !== Number(snapshot?.TotalGs)
            || Number(target?.TotalGj) !== Number(snapshot?.TotalGj)
        );
        // 没有改过东西：保存只负责退出编辑，不再打一趟接口
        if (!dirty && !changed) {
            clearEdit();
            return;
        }
        if (!target) {
            clearEdit();
            return;
        }
        try {
            await commitRow(id, target);
            void message.success(t('保存成功'));
            clearEdit();
            await loadData();
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            throw new Error(text);
        }
    }, [clearEdit, commitRow, loadData, message, t]);

    /**
     * 换行 = 提交上一行 + 让新行接着编辑。
     *
     * 编辑是一个连续状态：点别的行相当于「确认并切到下一行」，
     * 上一行有改动就先提交，没有改动就只是把编辑框挪过去。
     */
    const handleSelectedChange = useCallback((info: GridTableSelectedRowChangeInfo) => {
        const record = !info.record || info.isSummaryRow ? null : info.record as SewProcessWork;
        const nextID = String(record?.SewProcessWorkID ?? '');
        const prev = editRef.current;
        if (prev.id && prev.id !== nextID) {
            const target = rowsRef.current.find((row) => String(row.SewProcessWorkID) === prev.id);
            const changed = Boolean(target && prev.snapshot) && (
                Number(target?.TotalGs) !== Number(prev.snapshot?.TotalGs)
                || Number(target?.TotalGj) !== Number(prev.snapshot?.TotalGj)
            );
            if ((prev.dirty || changed) && target) {
                void commitRow(prev.id, target).catch((error) => {
                    void message.error(ErrorMessage(error, t('提交上一行失败')));
                });
            }
            if (record && nextID) startEditFor(record);
            else clearEdit();
        }
        activeRowRef.current = record;
        setActiveRow(record);
    }, [clearEdit, commitRow, message, startEditFor, t]);

    const waitSelected = useCallback(async (rowId: string) => {
        for (let i = 0; i < 20; i += 1) {
            if (activeRowRef.current && String(activeRowRef.current.SewProcessWorkID) === rowId) return true;
            await new Promise((resolve) => window.setTimeout(resolve, 50));
        }
        return false;
    }, []);

    const setInlineValues = useCallback((rowId: string, values: Partial<SewProcessWork>) => {
        patchRow(rowId, values);
        if (editRef.current.id === rowId) editRef.current.dirty = true;
    }, [patchRow]);

    const getSelectedRows = useCallback(
        () => (tableRef.current?.getSelection().rows ?? []) as SewProcessWork[],
        [],
    );

    const canEditCell = useCallback((info: GridTableEditableCellInfo) => {
        if (!editRowID) return false;
        if (info.field !== 'TotalGs' && info.field !== 'TotalGj') return false;
        return String(info.record?.SewProcessWorkID ?? '') === editRowID;
    }, [editRowID]);

    /** 正在编辑的那一行铺一层浅黄底：切到别的行也一眼能看出在改哪一条 */
    const cellStyle = useCallback((info: GridTableCellStyleInfo) => (
        editRowID && info.rowKey === editRowID && !info.isSummaryRow
            ? {backgroundColor: '#fffbe6'}
            : undefined
    ), [editRowID]);

    const commandContext = useMemo<SewProcessWorkListContext>(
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
            editRowID,
            beginEdit,
            saveEdit,
            cancelEdit,
            clearEdit,
            patchRow,
            copyCode,
        }),
        [
            message,
            modal,
            activeRow,
            getSelectedRows,
            rows,
            loadData,
            openDetail,
            editRowID,
            beginEdit,
            saveEdit,
            cancelEdit,
            clearEdit,
            patchRow,
            copyCode,
        ],
    );

    const commands = useSewProcessWorkCommands(commandContext);

    const bridgeContext = useMemo<SewProcessWorkBridgeContext>(
        () => ({
            view,
            query,
            columns,
            commands,
            activeRow,
            editRowID,
            readTable: () => tableRef.current,
            applyQuery,
            openDetail,
            waitSelected,
            setInlineValues,
            loadedAt: () => loadedAtRef.current,
        }),
        [
            view,
            query,
            columns,
            commands,
            activeRow,
            editRowID,
            applyQuery,
            openDetail,
            waitSelected,
            setInlineValues,
        ],
    );
    const bridge = useMemo(() => createSewProcessWorkBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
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
                <Form.Item name="WorkName" label={t('工序名称')}>
                    <Input placeholder={t('输入工序名称')} allowClear onPressEnter={() => form.submit()}/>
                </Form.Item>
                <Form.Item name="SewProcessWorkName" label={t('工艺名称')}>
                    <Input placeholder={t('输入工艺名称')} allowClear onPressEnter={() => form.submit()}/>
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
                    rowKey="SewProcessWorkID"
                    loading={loading}
                    exportName={t('缝制工序')}
                    total={total}
                    page={page}
                    pageSize={pageSize}
                    pageSizeOptions={[100, 200, 300, 400, 500]}
                    onPageChange={(nextPage, nextSize) => {
                        setPage(nextPage);
                        setPageSize(nextSize);
                    }}
                    onSelectedChange={handleSelectedChange}
                    cellStyle={cellStyle}
                    editableFields={editRowID ? INLINE_EDIT_FIELDS : undefined}
                    editCellTrigger="click"
                    canEditCell={canEditCell}
                    onCellValueChange={(info) => {
                        const id = String(info.record?.SewProcessWorkID ?? '');
                        if (!id) return;
                        patchRow(id, {[info.field]: info.value} as Partial<SewProcessWork>);
                        // 编辑行改过东西才需要在换行 / 保存时提交
                        if (editRef.current.id === id) editRef.current.dirty = true;
                    }}
                    onCellDblClick={(info) => {
                        // 行内编辑态下双击是「进格子改」，不是打开详情
                        if (editRowID) return;
                        if (info.isSummaryRow || !info.record) return;
                        openDetail(info.record as SewProcessWork);
                    }}
                />
            </div>
        </div>
    );
};

/** 列表页 / 详情页签的分派：带 sewProcessWorkID 参数的就是详情 */
export const SewProcessWorkPage: React.FC<ViewPageProps> = (props) => {
    const params = props.params as SewProcessWorkViewParams | undefined;
    return params?.sewProcessWorkID
        ? <SewProcessWorkDetailPage {...props} params={params}/>
        : <SewProcessWorkListPage {...props}/>;
};

export default SewProcessWorkPage;
