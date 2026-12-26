import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Form, Input} from 'antd';
import {SearchOutlined} from '@ant-design/icons';
import {PART_TYPE_COMPONENT, partApi, type Part} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi, type GridTableSelectedRowChangeInfo} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {usePermission} from '@/store/permission-context';
import {createPartBridge, type PartBridgeContext} from './bridged';
import {buildPartColumns} from './columns';
import {usePartCommands} from './command';
import type {PartCommandContext} from './command';
import {PartEditModal} from './models/PartEditModal';
import {toQuery, type PartFormMode, type PartQuery, type PartSearchValues} from './types';

/** 每页条数与可选值：沿用旧站的 100 / 200 / 300 / 400 / 500 */
const DEFAULT_PAGE_SIZE = 100;
const PAGE_SIZE_OPTIONS = [100, 200, 300, 400, 500];
/** 等一次列表请求落地的兜底时长（桥的 query.set 用） */
const QUERY_TIMEOUT_MS = 12000;

/**
 * V0386_V0420_V0421 PLM > 基础档案 > 部件档案。
 *
 * 复刻旧站 `#/bangjiePLM/componentWarehouse`：顶部按部件名称查询，列表展示编码 / 名称 /
 * 白坯物料分类 / 毛坯物料分类 / 创建修改信息，支持新增、修改、删除部件（同一张表，`PartType=1`）。
 *
 * 与兄弟页 V0386_V0420_V0422（部位档案）同源同一套接口，差别只有：`PartType=1`、
 * 多两列两个弹窗字段（白坯 / 毛坯物料分类名称）。
 *
 * 与旧站的差异只有表现层：
 * - 「新建」从查询条左侧挪到命令条；表格里的「编辑 / 删除」行内按钮换成命令条上的编辑 / 删除
 *   （作用于选中行）—— 本项目表格是 VTable，不渲染行内按钮；
 * - 分页改为服务端分页（`page.total`），旧站同样是服务端分页，只是每页默认 100 条。
 *
 * 界面桥在 ./bridged.ts，弹窗桥在 ./models/PartEditModal.tsx。
 */
const PartArchivePage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {actions} = usePermission();
    const [form] = Form.useForm<PartSearchValues>();
    const tableRef = useRef<FilterTableApi | null>(null);

    const [rows, setRows] = useState<Part[]>([]);
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
    const [total, setTotal] = useState(0);
    const [query, setQuery] = useState<PartQuery>(() => toQuery({}));
    const [activeRow, setActiveRow] = useState<Part | null>(null);

    // ---- 弹窗 ----
    const [modalOpen, setModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState<PartFormMode>('add');
    const [modalRecord, setModalRecord] = useState<Part | null>(null);

    /** 请求序号：快速翻页 / 连点查询时只认最后一次响应 */
    const seqRef = useRef(0);
    /** 桥的 query.set 等这次请求落地再回执 */
    const pendingQueryRef = useRef<(() => void) | null>(null);
    const loadedAtRef = useRef<number | undefined>(undefined);

    const columns = useMemo(() => buildPartColumns(), []);

    const settleQuery = useCallback(() => {
        const settle = pendingQueryRef.current;
        pendingQueryRef.current = null;
        settle?.();
    }, []);

    /** 新的查询压掉旧的等待者：旧调用立即拿到回执，不会一直悬着 */
    const supersedeQuery = useCallback(() => {
        const settle = pendingQueryRef.current;
        pendingQueryRef.current = null;
        settle?.();
    }, []);

    const loadData = useCallback(async () => {
        const seq = ++seqRef.current;
        setLoading(true);
        try {
            const res = await partApi.list(
                {partType: PART_TYPE_COMPONENT, partName: query.partName},
                {page, pageSize},
            );
            if (seq !== seqRef.current) return;
            setRows(res.data ?? []);
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            // 后端返回 page.total 时用它；个别部署没带分页信息时按本页行数兜底
            setTotal(res.page?.total ?? res.data?.length ?? 0);
            setActiveRow(null);
            tableRef.current?.clearSelection();
        } catch (error) {
            if (seq !== seqRef.current) return;
            setRows([]);
            setTotal(0);
            setActiveRow(null);
            void message.error(ErrorMessage(error, t('加载部件档案失败')));
        } finally {
            if (seq === seqRef.current) {
                setLoading(false);
                settleQuery();
            }
        }
    }, [message, page, pageSize, query.partName, settleQuery, t]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    /**
     * 改查询条件并等请求落地（桥的 query.set 走这里）。
     *
     * 条件与当前完全一致时 state 不会变、effect 不会重跑 ——
     * 这时直接按当前条件重查一次，否则「用同样的条件点查询」会没反应。
     */
    const applyQuery = useCallback((next: PartQuery): Promise<void> =>
        new Promise<void>((resolve) => {
            supersedeQuery();
            form.setFieldsValue({partName: next.partName});
            pendingQueryRef.current = resolve;
            if (next.partName === query.partName && page === 1) {
                void loadData();
            } else {
                setQuery(next);
                setPage(1);
            }
            window.setTimeout(() => {
                if (pendingQueryRef.current !== resolve) return;
                pendingQueryRef.current = null;
                resolve();
            }, QUERY_TIMEOUT_MS);
        }), [form, loadData, page, query.partName, supersedeQuery]);

    const openForm = useCallback((mode: PartFormMode, record: Part | null) => {
        setModalMode(mode);
        setModalRecord(record);
        setModalOpen(true);
    }, []);

    const getSelectedRows = useCallback(
        () => (tableRef.current?.getSelection().rows ?? []) as Part[],
        [],
    );

    const handleSelectedChange = useCallback((info: GridTableSelectedRowChangeInfo) => {
        setActiveRow(!info.record || info.isSummaryRow ? null : info.record as Part);
    }, []);

    /** 保存成功后重查：接口会补 SortNo / 创建人这类本弹窗没填的字段 */
    const handleSaved = useCallback(() => loadData(), [loadData]);

    const commandContext = useMemo<PartCommandContext>(
        () => ({
            message,
            modal,
            tableRef,
            activeRow,
            hasSelection: Boolean(activeRow),
            getSelectedRows,
            reload: loadData,
            openForm,
        }),
        [message, modal, activeRow, getSelectedRows, loadData, openForm],
    );
    const commands = usePartCommands(commandContext);

    /**
     * 按钮权限的降级。
     *
     * 菜单里给本页配了按钮节点 → 保留 `permission`，由 CommandBar 按按钮名过滤（无权的按钮不渲染）；
     * 没配 → 去掉 `permission`，命令条照常显示。不这么办的话，`permission` 找不到对应 action
     * 会把整条命令条清空 —— 旧站「部件档案」在权限菜单里本来就没有按钮节点（只有菜单本身），
     * 这类菜单在新站也要能正常增删改。
     */
    const visibleCommands = useMemo(() => {
        const configured = (actions.get(view) ?? []).length > 0;
        return configured ? commands : commands.map((item) => ({...item, permission: undefined}));
    }, [actions, commands, view]);

    const bridgeContext = useMemo<PartBridgeContext>(
        () => ({
            view,
            query,
            commands: visibleCommands,
            activeRow,
            columns,
            readTable: () => tableRef.current,
            applyQuery,
            loadedAt: () => loadedAtRef.current,
        }),
        [view, query, visibleCommands, activeRow, columns, applyQuery],
    );
    const bridge = useMemo(() => createPartBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={visibleCommands}/>
            <Form
                className="page-search"
                layout="inline"
                form={form}
                initialValues={{partName: ''}}
                onFinish={(values: PartSearchValues) => void applyQuery(toQuery(values))}
                style={{marginTop: 10, marginBottom: 8}}
            >
                <Form.Item name="partName" label={t('部件名称')}>
                    <Input
                        placeholder={t('部件名称')}
                        allowClear
                        style={{width: 200}}
                        onPressEnter={() => form.submit()}
                    />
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
                    rowKey="Code"
                    loading={loading}
                    exportName={t('部件档案')}
                    total={total}
                    page={page}
                    pageSize={pageSize}
                    pageSizeOptions={PAGE_SIZE_OPTIONS}
                    onPageChange={(nextPage, nextSize) => {
                        setPage(nextPage);
                        setPageSize(nextSize);
                    }}
                    onSelectedChange={handleSelectedChange}
                    onCellDblClick={(info) => {
                        // 汇总行 / 表头没有业务记录；双击列边界调列宽也会派发这个事件
                        if (info.isSummaryRow || !info.record) return;
                        openForm('edit', info.record as Part);
                    }}
                />
            </div>
            <PartEditModal
                view={view}
                open={modalOpen}
                mode={modalMode}
                record={modalRecord}
                onClose={() => setModalOpen(false)}
                onSaved={handleSaved}
            />
        </div>
    );
};

export default PartArchivePage;
