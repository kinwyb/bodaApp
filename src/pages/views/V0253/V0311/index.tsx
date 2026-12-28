import React, {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {App} from 'antd';
import {ErrorMessage} from '@/api/request';
import {planOrderNodeApi} from '@/api/modules/plan/planOrderNode';
import {CommandBar} from '@/components/CommandBar';
import {
    FilterTable,
    type FilterModel,
    type FilterTableApi,
    type GridTableCellStyleHook,
    type GridTableCellTooltipHook,
    type GridTableCellValueChangeInfo,
    type GridTableCanEditCellHook,
    type GridTableMenuConfig,
    type GridTableSelectedRowChangeInfo,
} from '@/components/grid-table';
import {registerAntdSelectEditor} from '@/components/grid-table/editors/register';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {
    applyPlanOrderNodeDerived,
    applySavedPlanOrderNode,
    DATE_LOCK_COLUMNS,
    loadPlanOrderNodeRows,
    SEW_GROUPS,
    type PlanOrderNodeRow,
} from '@/services/planOrderNode';
import {useAuth} from '@/store/auth-context';
import {ORG_BJ} from '@/store/orgs';
import {usePermission} from '@/store/permission-context';
import {useServiceOrg} from '@/store/service-org';
import {useTabs} from '@/store/tabs';
import {toFlag, toNumberOrZero, toStringOrEmpty} from '@/utils';
import {createPlanOrderNodeBridge, type PlanOrderNodeBridgeContext} from './bridged';
import {COLUMNS} from './columns';
import {usePlanOrderNodeCommands, type PlanOrderNodeCommandContext} from './command';
import {
    V0311_EDIT_POWER_ID,
    V0311_EDIT_SEW_GROUP_POWER_ID,
} from './command/power';
import {PlanOrderNodeChangeLogModal} from './models/PlanOrderNodeChangeLogModal';

/** 缝制产线分组的 Select 编辑器（选项是旧客户端 `PlanConfig.SewGroups` 的 8 个固定分组） */
const SEW_GROUP_EDITOR = 'v0311-sew-group';
registerAntdSelectEditor(SEW_GROUP_EDITOR, {
    options: SEW_GROUPS.map((group) => ({value: group, label: group})),
});

/**
 * 可编辑字段 → 编辑器名（`true` = 按列 dataType 自动挑）。
 *
 * 与旧客户端 `OptionsColumn.AllowEdit = false` 正好反过来：只有没被标为只读、
 * 也不是 UnboundExpression 计算列的那批才可编辑（`SewGroup` 用下拉，其余自动）。
 */
const EDITABLE_FIELDS: Record<string, string | true> = {
    EndDate: true,
    KnitWt: true,
    DyeWg: true,
    SewWt: true,
    KnitStartDate: true,
    KnitEndDate: true,
    KnitRate: true,
    KnitDays: true,
    DyeStartDate: true,
    DyeEndDate: true,
    DyeRate: true,
    DyeDays: true,
    SewStartDate: true,
    SewEndDate: true,
    SewRate: true,
    SewDays: true,
    SewGroup: SEW_GROUP_EDITOR,
    YLDate: true,
    FLDate: true,
    YLDHDate: true,
    BZFLDate: true,
    YLZLDate: true,
};

const EDITABLE_FIELD_SET = new Set(Object.keys(EDITABLE_FIELDS));
const DATE_LOCK_SET = new Set(DATE_LOCK_COLUMNS);

/** 数值列的单元格值是 number（InputNumber 清空时给 null，按 0 处理，与旧客户端 double 字段一致） */
const NUMERIC_EDIT_FIELDS = new Set([
    'KnitWt',
    'DyeWg',
    'SewWt',
    'KnitRate',
    'KnitDays',
    'DyeRate',
    'DyeDays',
    'SewRate',
    'SewDays',
]);

function normalizeCellValue(field: string, value: unknown): unknown {
    if (NUMERIC_EDIT_FIELDS.has(field)) return toNumberOrZero(value);
    return toStringOrEmpty(value);
}

/**
 * V0253_V0311 计划管理 > 订单计划节点。
 *
 * 迁自旧客户端 `Views/V0253/V0311.cs`：一张带筛选的网格 + 命令条
 * （编辑 / 取消编辑 / 删除 / 刷新 / 锁定日期 / 解锁日期 / 重新计算节点 / 导出 / 修改日志）。
 * 导出走 `FilterTable` 的 `exportName`，不建命令。
 *
 * 与旧客户端的两处表现差异：
 * - 编辑态下用**双击**单元格进入编辑（旧客户端点已有焦点的单元格进入）；
 * - 「查看预排」右键菜单只在义乌组织（0001E610000000KO20VW）显示（旧客户端是点了之后直接 return）。
 */
const PlanOrderNodePage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {hasButton} = usePermission();
    const {userInfo} = useAuth();
    const serviceOrg = useServiceOrg();
    const {openView} = useTabs();
    const tableRef = useRef<FilterTableApi | null>(null);

    const [rows, setRows] = useState<PlanOrderNodeRow[]>([]);
    const rowsRef = useRef<PlanOrderNodeRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [editing, setEditing] = useState(false);
    const editingRef = useRef(false);
    const [activeRow, setActiveRow] = useState<PlanOrderNodeRow | null>(null);
    const activeRowRef = useRef<PlanOrderNodeRow | null>(null);
    /** 跳进来时带的订单号（旧客户端 ShowNotification 的等价物）：进页面先按订单号筛选 */
    const [filters, setFilters] = useState<FilterModel>((): FilterModel => {
        const orderCode = toStringOrEmpty(params?.orderCode).trim();
        return orderCode ? {OrderCode: {text: orderCode}} : {};
    });
    const [changeLogOpen, setChangeLogOpen] = useState(false);
    const [changeLogNodeID, setChangeLogNodeID] = useState('');
    const loadedAtRef = useRef<number | undefined>(undefined);
    /** 换数据后把选中还原到这一行 —— GridTable 换 records 会清空选中 */
    const pendingReselectRef = useRef<string | null>(null);
    /** 每行一条保存队列：连改多格时按顺序提交，避免后发先至 */
    const saveQueuesRef = useRef(new Map<string, Promise<void>>());
    /** 首次加载成功后量一次列宽（旧客户端 `BestFitColumns`） */
    const fitPendingRef = useRef(false);

    // ---- 权限：旧客户端 editPower = editDate | editSewGroupPower（GUID 即菜单 action 的 MenuCode） ----
    const permissionState = useMemo(() => {
        const canEditDate = hasButton(V0311_EDIT_POWER_ID);
        const canEditSewGroup = hasButton(V0311_EDIT_SEW_GROUP_POWER_ID);
        const editMenuCode = canEditDate
            ? V0311_EDIT_POWER_ID
            : canEditSewGroup
                ? V0311_EDIT_SEW_GROUP_POWER_ID
                : '';
        return {canEditDate, canEditSewGroup, editMenuCode};
    }, [hasButton]);

    const loadData = useCallback(async () => {
        setLoading(true);
        pendingReselectRef.current = null;
        try {
            const next = await loadPlanOrderNodeRows();
            rowsRef.current = next;
            setRows(next);
            loadedAtRef.current = Date.now();
            activeRowRef.current = null;
            setActiveRow(null);
            tableRef.current?.clearSelection();
            fitPendingRef.current = true;
        } catch (error) {
            // 加载失败不能留着上一批行：界面与桥都会把旧数据当成新结果
            rowsRef.current = [];
            setRows([]);
            activeRowRef.current = null;
            setActiveRow(null);
            tableRef.current?.clearSelection();
            void message.error(ErrorMessage(error, '数据加载失败'));
        } finally {
            setLoading(false);
        }
    }, [message]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    // 数据进表后量一次列宽（旧客户端 dataParse 里的 BestFitColumns）
    useEffect(() => {
        if (rows.length === 0 || !fitPendingRef.current) return;
        fitPendingRef.current = false;
        tableRef.current?.autoFitColumns();
    }, [rows]);

    // 行数据换新引用后把选中还原回来（GridTable 重建数据时会 clearSelected）
    useLayoutEffect(() => {
        const rowId = pendingReselectRef.current;
        if (!rowId) return;
        pendingReselectRef.current = null;
        tableRef.current?.selectRowsByKeys([rowId]);
    }, [rows]);

    const handleSelectedChange = useCallback((info: GridTableSelectedRowChangeInfo) => {
        if (!info.record || info.isSummaryRow) {
            activeRowRef.current = null;
            setActiveRow(null);
            return;
        }
        const id = toStringOrEmpty(info.record.PlanOrderNodeID);
        const latest = rowsRef.current.find((row) => row.PlanOrderNodeID === id) ?? null;
        activeRowRef.current = latest;
        setActiveRow(latest);
    }, []);

    const applyRowPatch = useCallback((id: string, patch: Partial<PlanOrderNodeRow>) => {
        const current = rowsRef.current;
        const index = current.findIndex((row) => row.PlanOrderNodeID === id);
        if (index < 0) return;
        const nextRow: PlanOrderNodeRow = {...current[index], ...patch};
        const next = [...current];
        next[index] = nextRow;
        rowsRef.current = next;
        setRows(next);
        if (activeRowRef.current?.PlanOrderNodeID === id) {
            activeRowRef.current = nextRow;
            setActiveRow(nextRow);
        }
        pendingReselectRef.current = id;
    }, []);

    const removeRow = useCallback((id: string) => {
        rowsRef.current = rowsRef.current.filter((row) => row.PlanOrderNodeID !== id);
        setRows(rowsRef.current);
        pendingReselectRef.current = null;
        if (activeRowRef.current?.PlanOrderNodeID === id) {
            activeRowRef.current = null;
            setActiveRow(null);
        }
        tableRef.current?.clearSelection();
    }, []);

    const startEdit = useCallback(() => {
        editingRef.current = true;
        setEditing(true);
    }, []);

    const cancelEdit = useCallback(() => {
        tableRef.current?.getTable()?.cancelEditCell();
        editingRef.current = false;
        setEditing(false);
    }, []);

    /**
     * 单元格改完：先回写行数据（带派生列），再按行串行调保存接口。
     *
     * 保存成功后把后端重算的 12 个字段回填回当前行（旧客户端 `dataView1_RowUpdated`）；
     * 失败只提示，不回滚用户刚改的值（旧客户端也不回滚）。
     */
    const handleCellValueChange = useCallback((info: GridTableCellValueChangeInfo) => {
        if (!editingRef.current) return;
        const record = info.record as PlanOrderNodeRow | undefined;
        const id = toStringOrEmpty(record?.PlanOrderNodeID);
        if (!id) return;
        const base = rowsRef.current.find((row) => row.PlanOrderNodeID === id);
        if (!base) return;

        const value = normalizeCellValue(info.field, info.value);
        const nextRow = applyPlanOrderNodeDerived({...base, [info.field]: value} as PlanOrderNodeRow);
        applyRowPatch(id, nextRow);

        const previous = saveQueuesRef.current.get(id) ?? Promise.resolve();
        const request = previous.catch(() => undefined).then(async () => {
            const res = await planOrderNodeApi.save(nextRow);
            const current = rowsRef.current.find((row) => row.PlanOrderNodeID === id);
            if (!current) return;
            const merged = applySavedPlanOrderNode(current, nextRow, res.data);
            if (merged) applyRowPatch(id, merged);
        });
        const settled = request.catch((error: unknown) => {
            void message.error(ErrorMessage(error, '保存失败'));
        });
        saveQueuesRef.current.set(id, settled);
        void settled.finally(() => {
            if (saveQueuesRef.current.get(id) === settled) saveQueuesRef.current.delete(id);
        });
    }, [applyRowPatch, message]);

    const openChangeLog = useCallback((row: PlanOrderNodeRow) => {
        setChangeLogNodeID(toStringOrEmpty(row.PlanOrderNodeID));
        setChangeLogOpen(true);
    }, []);

    const commandContext = useMemo<PlanOrderNodeCommandContext>(() => ({
        message,
        modal,
        tableRef,
        activeRow,
        editing,
        startEdit,
        cancelEdit,
        reload: loadData,
        applyRowPatch,
        removeRow,
        openChangeLog,
    }), [
        activeRow,
        applyRowPatch,
        cancelEdit,
        editing,
        loadData,
        message,
        modal,
        openChangeLog,
        removeRow,
        startEdit,
    ]);
    const commands = usePlanOrderNodeCommands(commandContext);

    /**
     * 编辑 / 取消编辑的权限是「编辑 | 编辑缝制分组」两个 GUID 的或（旧客户端 `editPower`）：
     * 谁允许就把谁的 MenuCode 挂到命令上，两个都没有时整条命令不出现。
     * 其余带 `menuCode` 的命令（删除 / 锁定解锁日期）无权限时既不渲染，也不进界面桥的 actions。
     */
    const visibleCommands = useMemo(() => commands.flatMap((item) => {
        if (item.key === 'edit' || item.key === 'cancelEdit') {
            if (!permissionState.editMenuCode) return [];
            return [{...item, menuCode: permissionState.editMenuCode}];
        }
        if (item.menuCode && !hasButton(item.menuCode)) return [];
        return [item];
    }), [commands, hasButton, permissionState.editMenuCode]);

    // ---- 单元格编辑与样式 ----

    const canEditCell = useCallback<GridTableCanEditCellHook>(({field, record, isSummaryRow}) => {
        if (isSummaryRow || !record) return false;
        // 旧客户端 dataView1_ShowingEditor：EndDate 归「编辑」权限，其余列归「编辑缝制分组」权限
        if (field === 'EndDate') {
            if (!permissionState.canEditDate) return false;
            return !toFlag(record.IsLockDate);
        }
        if (!permissionState.canEditSewGroup) return false;
        if (toFlag(record.IsLockDate) && DATE_LOCK_SET.has(field)) return false;
        return true;
    }, [permissionState.canEditDate, permissionState.canEditSewGroup]);

    const cellTooltip = useCallback<GridTableCellTooltipHook>(({field, record, isSummaryRow}) => {
        if (!editing || isSummaryRow || !record || !EDITABLE_FIELD_SET.has(field)) return undefined;
        if (field === 'EndDate') {
            if (!permissionState.canEditDate) return t('没有「编辑」权限，不能修改计划结束日期');
            if (toFlag(record.IsLockDate)) return t('该行已锁定日期，这个日期列不能修改');
            return undefined;
        }
        if (!permissionState.canEditSewGroup) return t('没有「编辑缝制分组」权限，不能修改这一列');
        if (toFlag(record.IsLockDate) && DATE_LOCK_SET.has(field)) {
            return t('该行已锁定日期，这个日期列不能修改');
        }
        return undefined;
    }, [editing, permissionState.canEditDate, permissionState.canEditSewGroup, t]);

    /** 旧客户端 dataView1_CustomDrawCell：异常红字 > 日期锁定米色底 > 新增浅绿底 */
    const cellStyle = useCallback<GridTableCellStyleHook>(({record}) => {
        if (!record) return undefined;
        if (toFlag(record.ErrChecked)) return {textColor: '#ff4d4f'};
        if (toFlag(record.IsLockDate)) return {backgroundColor: '#ffe4b5'};
        if (toNumberOrZero(record.IsNew) === 1) return {backgroundColor: '#90ee90'};
        return undefined;
    }, []);

    // ---- 右键「查看预排」（旧客户端 contextMenuStrip1，仅义乌组织可用） ----
    const currentOrg = serviceOrg || userInfo?.OrgID || '';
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
            // 旧客户端 ShowView(280 / 288, OrderCode)：预排(1) → 预订单管理，其余 → 已下单列表
            if (toNumberOrZero(record.OrderStatus) === 1) {
                openView('V0189_V0279_V0280', {orderCode});
            } else {
                openView('V0189_V0279_V0288', {orderCode});
            }
        },
    }), [canViewYupai, openView, t]);

    const bridgeContext = useMemo<PlanOrderNodeBridgeContext>(() => ({
        view,
        commands: visibleCommands,
        activeRow,
        editing,
        loading,
        readTable: () => tableRef.current,
        reload: loadData,
        loadedAt: () => loadedAtRef.current,
    }), [activeRow, editing, loadData, loading, view, visibleCommands]);
    const bridge = useMemo(() => createPlanOrderNodeBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={visibleCommands}/>
            <FilterTable
                ref={tableRef}
                columns={COLUMNS}
                records={rows}
                rowKey="PlanOrderNodeID"
                // 旧客户端左侧冻结 6 列：日期锁定 / 组织名称 / 织造组织名称 / 业务员 / 订单号 / 订单状态
                frozenColCount={6}
                loading={loading}
                exportName={t('订单计划节点')}
                emptyTip={loading ? t('加载中…') : t('没有任何记录')}
                filters={filters}
                onFilterChange={setFilters}
                editableFields={editing ? EDITABLE_FIELDS : undefined}
                canEditCell={canEditCell}
                onCellValueChange={handleCellValueChange}
                cellStyle={cellStyle}
                cellTooltip={cellTooltip}
                menu={tableMenu}
                onSelectedChange={handleSelectedChange}
            />
            <PlanOrderNodeChangeLogModal
                open={changeLogOpen}
                view={view}
                planOrderNodeID={changeLogNodeID}
                onClose={() => setChangeLogOpen(false)}
            />
        </div>
    );
};

export default PlanOrderNodePage;
