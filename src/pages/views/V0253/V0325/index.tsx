import React, {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {App, Form, Select} from 'antd';
import {loginApi, type UserOrg} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {
    FilterTable,
    type FilterModel,
    type FilterTableApi,
    type GridTableCellInfo,
    type GridTableCellStyleHook,
    type GridTableCellValueChangeInfo,
    type GridTableMenuConfig,
    type GridTableSelectedRowChangeInfo,
} from '@/components/grid-table';
import {registerAntdDatePickerEditor} from '@/components/grid-table/editors/register';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {
    applyPlanOrderNodeBatchDerived,
    loadPlanOrderNodeBatchRows,
    PLAN_ORDER_NODE_BATCH_REAL_DATE_FIELDS,
    savePlanOrderNodeBatchPlanDate,
    type PlanOrderNodeBatchRow,
} from '@/services/planOrderNode';
import {useAuth} from '@/store/auth-context';
import {ORG_BJ, ORG_NAME, ORG_VN} from '@/store/orgs';
import {usePermission} from '@/store/permission-context';
import {useServiceOrg} from '@/store/service-org';
import {useTabs} from '@/store/tabs';
import {formatDate, toFlag, toNumberOrZero, toStringOrEmpty} from '@/utils';
import {PlanLoadSewOrderDetailModal} from '../V0308/V0312/models/PlanLoadSewOrderDetailModal';
import {createPlanOrderNodeBatchBridge, type PlanOrderNodeBatchBridgeContext} from './bridged';
import {COLUMNS} from './columns';
import {
    usePlanOrderNodeBatchCommands,
    type PlanOrderNodeBatchCommandContext,
} from './command';
import {V0325_EDIT_POWER_ID} from './command/power';

/** 本页组织下拉只列义乌 / 越南，两家都存在时才追加「全部」 */
const ORG_FILTER_IDS = [ORG_BJ, ORG_VN] as const;

/** 旧客户端 `repositoryItemDateEdit1`：yyyy-MM-dd、不允许清空 */
const REAL_DATE_EDITOR = 'v0325-real-date';
registerAntdDatePickerEditor(
    REAL_DATE_EDITOR,
    {
        format: 'YYYY-MM-DD',
        valueFormat: 'YYYY-MM-DD',
        allowClear: false,
        placeholder: 'YYYY-MM-DD',
    },
    {
        validator: (value) => (toStringOrEmpty(value) ? undefined : '请选择日期'),
    },
);

const EDITABLE_FIELDS: Record<string, string> = Object.fromEntries(
    PLAN_ORDER_NODE_BATCH_REAL_DATE_FIELDS.map((field) => [field, REAL_DATE_EDITOR]),
);
const REAL_DATE_FIELD_SET = new Set<string>(PLAN_ORDER_NODE_BATCH_REAL_DATE_FIELDS);

/**
 * V0253_V0325 计划管理 > 订单计划节点(分批)。
 *
 * 迁自旧客户端 `Views/V0253/V0325.cs`：一张带筛选的网格 + 组织下拉，编辑态下只允许改
 * `Real*` 六个计划日期（提交即调存储过程保存）；双击「项目号」打开 `订单计划明细`
 * （复用 V0308_V0312 已迁好的 `PlanLoadSewOrderDetailModal`）；右键「查看预排」只在义乌组织可用。
 */
const PlanOrderNodeBatchPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {hasButton} = usePermission();
    const {userInfo} = useAuth();
    const serviceOrg = useServiceOrg();
    const {openView} = useTabs();
    const tableRef = useRef<FilterTableApi | null>(null);

    const currentOrg = serviceOrg || userInfo?.OrgID || '';

    const [rows, setRows] = useState<PlanOrderNodeBatchRow[]>([]);
    const rowsRef = useRef<PlanOrderNodeBatchRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [editing, setEditing] = useState(false);
    const editingRef = useRef(false);
    const [activeRow, setActiveRow] = useState<PlanOrderNodeBatchRow | null>(null);
    const activeRowRef = useRef<PlanOrderNodeBatchRow | null>(null);
    /** 跳进来时带的订单号（旧客户端 `ShowNotification`）：进页面先按订单号筛选 */
    const [filters, setFilters] = useState<FilterModel>((): FilterModel => {
        const orderCode = toStringOrEmpty(params?.orderCode).trim();
        return orderCode ? {OrderCode: {text: orderCode}} : {};
    });

    const [userOrgs, setUserOrgs] = useState<UserOrg[]>([]);
    const [orgsLoading, setOrgsLoading] = useState(true);
    const [orgId, setOrgIdState] = useState(currentOrg);
    const orgIdRef = useRef(currentOrg);
    const setOrgId = useCallback((next: string) => {
        orgIdRef.current = next;
        setOrgIdState(next);
    }, []);

    const [detailOpen, setDetailOpen] = useState(false);
    const [detailProjectCode, setDetailProjectCode] = useState('');
    const loadedAtRef = useRef<number | undefined>(undefined);
    const pendingReselectRef = useRef<string | null>(null);
    const pendingQueryRef = useRef<(() => void) | null>(null);
    const saveQueuesRef = useRef(new Map<string, Promise<void>>());
    const fitPendingRef = useRef(false);

    const canEdit = useMemo(() => hasButton(V0325_EDIT_POWER_ID), [hasButton]);

    useEffect(() => {
        let alive = true;
        loginApi.userOrgs()
            .then((res) => {
                if (alive) setUserOrgs(res.data ?? []);
            })
            .catch((error: unknown) => {
                if (alive) void message.error(ErrorMessage(error, t('组织信息加载失败')));
            })
            .finally(() => {
                if (alive) setOrgsLoading(false);
            });
        return () => {
            alive = false;
        };
    }, [message, t]);

    const orgOptions = useMemo<Array<{value: string; label: string}>>(() => {
        const available = ORG_FILTER_IDS
            .map((id) => userOrgs.find((org) => toStringOrEmpty(org.OrgID) === id))
            .filter((org): org is UserOrg => Boolean(org));
        const options = available.map((org) => ({
            value: toStringOrEmpty(org.OrgID),
            label: toStringOrEmpty(org.OrgName) || ORG_NAME(org.OrgID) || toStringOrEmpty(org.OrgID),
        }));
        if (available.length === ORG_FILTER_IDS.length) {
            options.unshift({value: '', label: t('全部')});
        }
        return options;
    }, [userOrgs, t]);

    const loadData = useCallback(async (targetOrgId: string) => {
        setLoading(true);
        pendingReselectRef.current = null;
        try {
            const next = await loadPlanOrderNodeBatchRows(targetOrgId);
            rowsRef.current = next;
            setRows(next);
            loadedAtRef.current = Date.now();
            activeRowRef.current = null;
            setActiveRow(null);
            tableRef.current?.clearSelection();
            fitPendingRef.current = true;
        } catch (error) {
            rowsRef.current = [];
            setRows([]);
            activeRowRef.current = null;
            setActiveRow(null);
            tableRef.current?.clearSelection();
            void message.error(ErrorMessage(error, '数据加载失败'));
        } finally {
            setLoading(false);
            const settle = pendingQueryRef.current;
            pendingQueryRef.current = null;
            settle?.();
        }
    }, [message]);

    useEffect(() => {
        void loadData(orgIdRef.current);
    }, [loadData]);

    // serviceOrg / userInfo 首屏异步就绪时补一次当前组织查询
    useEffect(() => {
        if (!currentOrg || orgIdRef.current) return;
        setOrgId(currentOrg);
        void loadData(currentOrg);
    }, [currentOrg, loadData, setOrgId]);

    useEffect(() => {
        if (rows.length === 0 || !fitPendingRef.current) return;
        fitPendingRef.current = false;
        tableRef.current?.autoFitColumns();
    }, [rows]);

    useLayoutEffect(() => {
        const rowId = pendingReselectRef.current;
        if (!rowId) return;
        pendingReselectRef.current = null;
        tableRef.current?.selectRowsByKeys([rowId]);
    }, [rows]);

    const reload = useCallback(() => loadData(orgIdRef.current), [loadData]);

    const handleOrgChange = useCallback((next: string) => {
        setOrgId(next);
        void loadData(next);
    }, [loadData, setOrgId]);

    const applyQuery = useCallback(async (patch: Partial<{orgId: string}>) => {
        const nextOrgId = patch.orgId === undefined ? orgIdRef.current : patch.orgId.trim();
        if (patch.orgId !== undefined) {
            const isCandidate = orgOptions.some((option) => option.value === nextOrgId);
            if (nextOrgId !== orgIdRef.current && !isCandidate) {
                const candidates = orgOptions
                    .map((option) => `${option.value || '（空）'}=${option.label}`)
                    .join('、');
                throw new Error(`组织必须是候选之一：${candidates || '（无候选）'}`);
            }
        }
        setOrgId(nextOrgId);
        await new Promise<void>((resolve) => {
            pendingQueryRef.current = resolve;
            void loadData(nextOrgId);
            window.setTimeout(() => {
                if (pendingQueryRef.current !== resolve) return;
                pendingQueryRef.current = null;
                resolve();
            }, 15000);
        });
    }, [loadData, orgOptions, setOrgId]);

    const handleSelectedChange = useCallback((info: GridTableSelectedRowChangeInfo) => {
        if (!info.record || info.isSummaryRow) {
            activeRowRef.current = null;
            setActiveRow(null);
            return;
        }
        const id = toStringOrEmpty(info.record.PlanOrderNodeBatchID);
        const latest = rowsRef.current.find((row) => row.PlanOrderNodeBatchID === id) ?? null;
        activeRowRef.current = latest;
        setActiveRow(latest);
    }, []);

    const applyRowPatch = useCallback((id: string, patch: Partial<PlanOrderNodeBatchRow>) => {
        const current = rowsRef.current;
        const index = current.findIndex((row) => row.PlanOrderNodeBatchID === id);
        if (index < 0) return;
        const nextRow: PlanOrderNodeBatchRow = {...current[index], ...patch};
        const next = [...current];
        next[index] = nextRow;
        rowsRef.current = next;
        setRows(next);
        if (activeRowRef.current?.PlanOrderNodeBatchID === id) {
            activeRowRef.current = nextRow;
            setActiveRow(nextRow);
        }
        pendingReselectRef.current = id;
    }, []);

    const toggleEdit = useCallback(() => {
        if (editingRef.current) {
            tableRef.current?.getTable()?.cancelEditCell();
            editingRef.current = false;
            setEditing(false);
            return;
        }
        editingRef.current = true;
        setEditing(true);
    }, []);

    /**
     * 计划日期改完：先回写行数据，再按行串行调存储过程。
     *
     * 旧客户端 `dataView1_RowUpdated` 无论改哪一格都把六个 Real* 日期整组提交；
     * 保存失败时提示原因并把这六个日期清空（旧客户端同样只清界面，不回滚数据库）。
     */
    const handleCellValueChange = useCallback((info: GridTableCellValueChangeInfo) => {
        if (!editingRef.current || !REAL_DATE_FIELD_SET.has(info.field)) return;
        const record = info.record as PlanOrderNodeBatchRow | undefined;
        const id = toStringOrEmpty(record?.PlanOrderNodeBatchID);
        if (!id) return;
        const base = rowsRef.current.find((row) => row.PlanOrderNodeBatchID === id);
        if (!base) return;

        const nextRow = applyPlanOrderNodeBatchDerived({
            ...base,
            [info.field]: formatDate(info.value),
        } as PlanOrderNodeBatchRow);
        applyRowPatch(id, nextRow);

        const previous = saveQueuesRef.current.get(id) ?? Promise.resolve();
        const request = previous.catch(() => undefined).then(async () => {
            const current = rowsRef.current.find((row) => row.PlanOrderNodeBatchID === id);
            if (!current) return;
            await savePlanOrderNodeBatchPlanDate(current, userInfo);
        });
        const settled = request.catch((error: unknown) => {
            const current = rowsRef.current.find((row) => row.PlanOrderNodeBatchID === id);
            if (current) {
                applyRowPatch(id, {
                    RealKnitStartDate: '',
                    RealKnitEndDate: '',
                    RealDyeStartDate: '',
                    RealDyeEndDate: '',
                    RealSewStartDate: '',
                    RealSewEndDate: '',
                });
            }
            const reason = ErrorMessage(error, '');
            void message.error(reason ? `${t('保存失败')}: ${reason}` : t('保存失败'));
        });
        saveQueuesRef.current.set(id, settled);
        void settled.finally(() => {
            if (saveQueuesRef.current.get(id) === settled) saveQueuesRef.current.delete(id);
        });
    }, [applyRowPatch, message, t, userInfo]);

    const cellStyle = useCallback<GridTableCellStyleHook>(({record}) => {
        if (!record) return undefined;
        if (toFlag(record.ErrChecked)) return {textColor: '#ff4d4f'};
        return undefined;
    }, []);

    // ---- 右键「查看预排」（旧客户端 contextMenuStrip1，仅义乌组织可用） ----
    const canViewYupai = currentOrg === ORG_BJ;
    const tableMenu = useMemo<GridTableMenuConfig>(() => ({
        contextMenuItems: ({record, isSummaryRow}) => {
            if (!canViewYupai || !record || isSummaryRow) return [];
            return [{text: t('查看预排'), menuKey: 'viewYupai'}];
        },
        onClick: ({menuKey, record}) => {
            if (menuKey !== 'viewYupai' || !canViewYupai || !record) return;
            const orderCode = toStringOrEmpty(record.OrderCode).trim();
            if (!orderCode) return;
            // 旧客户端 ShowView(280 / 288, OrderCode)：预排(2) → 预订单管理，其余 → 已下单列表
            if (toNumberOrZero(record.ProjectType) === 2) {
                openView('V0189_V0279_V0280', {orderCode});
            } else {
                openView('V0189_V0279_V0288', {orderCode});
            }
        },
    }), [canViewYupai, openView, t]);

    const handleCellDblClick = useCallback((info: GridTableCellInfo) => {
        if (info.field !== 'ProjectCode' || info.isSummaryRow || !info.record) return;
        const projectCode = toStringOrEmpty(info.record.ProjectCode).trim();
        if (!projectCode) return;
        setDetailProjectCode(projectCode);
        setDetailOpen(true);
    }, []);

    const commandContext = useMemo<PlanOrderNodeBatchCommandContext>(() => ({
        message,
        modal,
        tableRef,
        editing,
        toggleEdit,
        reload,
    }), [editing, message, modal, reload, toggleEdit]);
    const commands = usePlanOrderNodeBatchCommands(commandContext);

    const visibleCommands = useMemo(() => commands.flatMap((item) => {
        if (item.key === 'edit' && !canEdit) return [];
        if (item.menuCode && !hasButton(item.menuCode)) return [];
        return [item];
    }), [canEdit, commands, hasButton]);

    const bridgeContext = useMemo<PlanOrderNodeBatchBridgeContext>(() => ({
        view,
        query: {orgId},
        orgOptions,
        commands: visibleCommands,
        activeRow,
        editing,
        loading,
        readTable: () => tableRef.current,
        applyQuery,
        reload,
        loadedAt: () => loadedAtRef.current,
    }), [
        activeRow,
        applyQuery,
        editing,
        loading,
        orgId,
        orgOptions,
        reload,
        view,
        visibleCommands,
    ]);
    const bridge = useMemo(() => createPlanOrderNodeBatchBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={visibleCommands}/>
            <Form layout="inline" style={{marginTop: 10, marginBottom: 0}}>
                <Form.Item label={t('组织')}>
                    <Select
                        style={{width: 150}}
                        loading={orgsLoading}
                        value={orgId}
                        options={orgOptions}
                        onChange={handleOrgChange}
                    />
                </Form.Item>
            </Form>
            <FilterTable
                ref={tableRef}
                columns={COLUMNS}
                records={rows}
                rowKey="PlanOrderNodeBatchID"
                loading={loading}
                exportName={t('订单计划节点(分批)')}
                emptyTip={loading ? t('加载中…') : t('没有任何记录')}
                filters={filters}
                onFilterChange={setFilters}
                editableFields={editing ? EDITABLE_FIELDS : undefined}
                onCellValueChange={handleCellValueChange}
                cellStyle={cellStyle}
                menu={tableMenu}
                onSelectedChange={handleSelectedChange}
                onCellDblClick={handleCellDblClick}
            />
            <PlanLoadSewOrderDetailModal
                open={detailOpen}
                view={view}
                projectCode={detailProjectCode}
                currentOrgId={currentOrg}
                title={t('订单计划明细')}
                onClose={() => setDetailOpen(false)}
            />
        </div>
    );
};

export default PlanOrderNodeBatchPage;
