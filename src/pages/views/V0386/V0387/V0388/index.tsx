import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Checkbox, Form, Input, Select} from 'antd';
import {DateRangePicker} from '@/components/DateRangePicker';
import {SearchOutlined} from '@ant-design/icons';
import type {Dayjs} from 'dayjs';
import type {DyOrderQuery} from '@/api';
import {dyDictApi, dyOrderApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi, type GridTableSelectedRowChangeInfo} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import type {EmployeeOption, EmployeeRole} from '@/services/employee';
import {fetchEmployeeGroups} from '@/services/employee';
import {buildDefaultQuery, hasRole, ROLE_ID, sumQty} from '@/services/dyOrder';
import {useAuth} from '@/store/auth-context';
import {useReloadOnTabActivate} from '@/store/tab-active-context';
import {useTabs} from '@/store/tabs';
import {formatDate, now, toDayjs} from '@/utils';
import {createDyOrderBridge, type DyOrderBridgeContext} from './bridged';
import {buildDyOrderColumns} from './columns';
import {useDyOrderCommands} from './command';
import type {DyOrderListCommandContext} from './command/types';
import {DyOrderDetailPage} from './models/detail/DyOrderDetailPage.tsx';
import {DyOrderDialogHost} from './models/dialogs/DyOrderDialogHost';
import {useDyOrderDialogState} from './models/dialogs/useDyOrderDialogState.ts';
import type {DyOrderDialogKind, SearchValues} from './types';
import type {DyOrderList, DySimpleType} from "@/api/schemas/plm/dyOrder.ts";
import {usePageI18n} from '@/i18n/context';

/**
 * V0386_V0387_V0388 生产管理 > 打样单
 *
 * 迁自旧 MES（智杰）的 `#/dayang/dayang`。旧页面把「列表 / 详情 / 新增编辑」三种视图
 * 塞在同一个路由里用 `isShow` 切换；这里**详情另开一个页签**（同一菜单 View 带单号后缀），
 * 列表与详情是两个独立实例：
 *
 * - 不伪造菜单节点：`registry.resolveViewPath` 逐级向上取祖先，
 *   `V0386_V0387_V0388_<单号>` 会解析回本目录的 `index.tsx`；
 * - 页签互不干扰：页签 key 用完整 View，界面桥按 view 索引，列表的宿主不会覆盖详情的；
 * - 可以同时开好几张单对照着看，返回列表只是切页签，不销毁详情。
 *
 * 「新增 / 编辑」仍是弹窗（`DyOrderEdit`），不占页签。
 */
const DyOrderListPage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {userInfo} = useAuth();
    const {openView} = useTabs();
    const [form] = Form.useForm<SearchValues>();
    const tableRef = useRef<FilterTableApi | null>(null);
    const loadedAtRef = useRef<number | undefined>(undefined);

    const [rows, setRows] = useState<DyOrderList[]>([]);
    const [loading, setLoading] = useState(false);
    const [query, setQuery] = useState<DyOrderQuery>(() => buildDefaultQuery(userInfo));
    /** 最后点选的那一行：命令的 disabled 与对象都按它算 */
    const [activeRow, setActiveRow] = useState<DyOrderList | null>(null);
    /** activeRow 的 ref 副本：命令 handler 在 await 中途要读最新值 */
    const activeRowRef = useRef<DyOrderList | null>(null);
    /** query.set 自己会等请求落地，跳过 setQuery 触发的那次 effect 重查 */
    const skipNextLoadRef = useRef(false);

    const [simpleTypes, setSimpleTypes] = useState<DySimpleType[]>([]);
    /**
     * 按岗位分好的人员（打样师 / TD / QA）。
     *
     * 过滤规则在 services 里，页面不再自己判断 SocialNo —— 五个用到人员的入口
     * 各写一遍的话，改口径就得挨个找。
     */
    const [employees, setEmployees] = useState<Record<EmployeeRole, EmployeeOption[]>>({D: [], TD: [], QA: []});

    /**
     * 弹窗状态（表单 + 12 个单行弹窗）：和详情页签共用同一套 hook 与 Host，
     * JSX 只写一份，见 `models/dialogs/`。
     */
    const dialogs = useDyOrderDialogState();

    const initialRange = useMemo<[Dayjs?, Dayjs?]>(
        () => [toDayjs(query.StartDate), toDayjs(query.EndDate)],
        []);

    /** 角色 71 的用户不显示「未审核」勾选框（旧系统同样的规矩） */
    const hideUnaudited = hasRole(userInfo, ROLE_ID.HIDE_UNAUDITED_FILTER);

    const {D: dyUsers, TD: tdCandidates} = employees;

    const fetchRows = useCallback(async (nextQuery: DyOrderQuery): Promise<boolean> => {
        setLoading(true);
        try {
            // 列表接口一次返回全量、不分页，按日期区间查询
            const result = await dyOrderApi.list(nextQuery);
            setRows(result.data ?? []);
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            tableRef.current?.clearSelection();
            activeRowRef.current = null;
            setActiveRow(null);
            return true;
        } catch (error) {
            void message.error(ErrorMessage(error, t('加载打样单失败')));
            return false;
        } finally {
            setLoading(false);
        }
    }, [message, t]);

    const loadData = useCallback(async () => {
        await fetchRows(query);
    }, [fetchRows, query]);

    useEffect(() => {
        if (skipNextLoadRef.current) {
            skipNextLoadRef.current = false;
            return;
        }
        void loadData();
    }, [loadData]);

    /*
     * 切回本页签时重拉一次：详情页签上的审核 / 派工 / 编辑会改数据，
     * 而页签是 keep-alive 的，不重拉就会看到旧状态。
     */
    useReloadOnTabActivate(loadData);

    /** 字典与人员：只在进页面时拉一次（人员走服务层缓存，弹窗里再要也不会重复请求） */
    useEffect(() => {
        (async () => {
            try {
                const [types, groups] = await Promise.all([
                    dyDictApi.simpleType(),
                    fetchEmployeeGroups(),
                ]);
                setSimpleTypes(types.data ?? []);
                setEmployees(groups);
            } catch {
                // 字典拿不到不影响列表展示，查询条上的下拉会空着
            }
        })();
    }, []);

    /** 汇总行：旧表格底部只统计数量，第一列显示「总计」 */
    const summary = useCallback(
        (records: Array<Record<string, unknown>>): Record<string, unknown> => ({Qty: sumQty(records)}),
        [],
    );

    const handleSelectedChange = useCallback(
        (info: GridTableSelectedRowChangeInfo) => {
            const record = info.record as DyOrderList | undefined;
            const next = !record || info.isSummaryRow ? null : record;
            activeRowRef.current = next;
            setActiveRow(next);
        },
        [],
    );

    /**
     * 勾选行。
     *
     * 旧系统里勾选集合**只**服务于「指派 TD」—— 其余命令一律作用于「最后点选的那一行」。
     * 这里如实分开：`getSelectedRows` 给指派 TD，`activeRow` 给其它命令。
     */
    const getSelectedRows = useCallback((): DyOrderList[] => {
        const selected = tableRef.current?.getSelection().rows ?? [];
        return selected.filter((row) => rows.some((item) => item.DyOrderID === (row as DyOrderList).DyOrderID)) as DyOrderList[];
    }, [rows]);

    /** 打开单行弹窗：没有选中行时提示，不打开空弹窗（与单据无关的弹窗除外） */
    const openDialog = useCallback((kind: DyOrderDialogKind) => {
        // 「指派 TD」是唯一按勾选批量的，不受 activeRow 限制
        if (kind === 'assignTD') {
            const picked = getSelectedRows();
            if (picked.length === 0) {
                void message.warning(t("未选择数据"));
                return;
            }
            dialogs.openBatchDialog(kind, picked);
            return;
        }
        // 「权限设置」是打样单的部门权限（给员工配置可访问的部门），不挂在某一张单上，不需要先选中行
        if (kind === 'auth') {
            dialogs.openDialog(kind, null);
            return;
        }
        const row = activeRowRef.current;
        if (!row) {
            void message.warning(t("请先选中一条打样单"));
            return;
        }
        dialogs.openDialog(kind, row);
    }, [message, getSelectedRows, dialogs.openDialog, dialogs.openBatchDialog, t]);

    /** 产品类型候选：从当前列表派生，不额外造字典接口 */
    const productTypes = useMemo(
        () => [...new Set(rows.map((row) => String(row.ProductType ?? '')).filter(Boolean))],
        [rows],
    );

    /**
     * 打开详情：命令 / 双击行共用一个入口，**另开一个页签**。
     *
     * View 带上单号（`..._<DyOrderID>`）而不是伪造一个菜单节点：
     * `registry.resolveViewPath` 会按前缀解析回本页组件，页签与界面桥又各按完整 View 区分，
     * 于是「同一张单再点一次 = 激活原页签」「不同单各占一个页签」都不用另写逻辑。
     */
    const openDetail = useCallback((row: DyOrderList) => {
        if (!row.DyOrderID) return;
        const title = `${t('打样详情')} ${row.StyleCode || row.DyBillCode || row.DyOrderID}`;
        openView(
            `${view}_${row.DyOrderID}`,
            {dyOrderID: row.DyOrderID, dyBillCode: row.DyBillCode ?? ''},
            /*
             * View 里已经有单号，这里再显式给 tabKey：页签身份只认单号，
             * 不跟 params 的指纹走 —— 否则以后往 params 里多塞一个字段（比如状态、附件数），
             * 同一张单就会被当成两个页签。
             */
            {title, tabKey: row.DyOrderID},
        );
    }, [openView, t, view]);

    const columns = useMemo(() => buildDyOrderColumns(t), [t]);

    const commandContext = useMemo<DyOrderListCommandContext>(
        () => ({
            message,
            modal,
            activeRow,
            hasSelection: Boolean(activeRow),
            getSelectedRows,
            rows,
            userInfo,
            tableRef,
            reload: loadData,
            openForm: dialogs.openForm,
            openDialog,
        }),
        [message, modal, activeRow, getSelectedRows, rows, userInfo, loadData, dialogs.openForm, openDialog],
    );
    const commands = useDyOrderCommands(commandContext);

    /**
     * 等「最后点选的那一行」落回 state（界面桥选中行之后用）。
     *
     * 表格的选中立刻生效，但命令的 disabled 读的是 `activeRow` state —— 那要等下一帧。
     * 这里轮询 ref（`handleSelectedChange` 里同步写），命中就返回，超时就如实说没等到，
     * 免得回执里的可用命令清单还是上一版的。
     */
    const waitForActiveRow = useCallback((rowId: string): Promise<boolean> => new Promise((resolve) => {
        const deadline = Date.now() + 300;
        const tick = () => {
            if (activeRowRef.current?.DyOrderID === rowId) {
                resolve(true);
                return;
            }
            if (Date.now() >= deadline) {
                resolve(false);
                return;
            }
            setTimeout(tick, 16);
        };
        tick();
    }), []);

    const applyQuery = useCallback(async (next: DyOrderQuery) => {
        /*
         * 回写查询条：桥改的是 state，Form 的 store 不知道，
         * 不回写的话用户一按「查询」就把桥的改动覆盖回去了。
         *
         * **每个查询字段都要回写**：漏一个就出现「桥说筛了打样师、界面上下拉还是空的」，
         * 而下一次点查询恰好会把这个条件弄丢。字段名与 Form.Item 的 name 一一对应
         * （见页面下方的 `<Form>`）。
         */
        form.setFieldsValue({
            dateRange: [
                toDayjs(next.StartDate) ?? now().add(-7, 'day'),
                toDayjs(next.EndDate) ?? now().add(1, 'day'),
            ],
            styleCode: next.StyleCode,
            ywy: next.Ywy,
            dyUser: next.DyUser,
            td: next.TD,
            simpleTypeID: next.SimpleTypeID,
            orderCode: next.OrderCode,
            // 角色 71 的界面上没有这个勾选，写进 store 也不会被 onFinish 读到
            ...(hideUnaudited ? {} : {unaudited: next.AuditStatus === 1}),
        });
        skipNextLoadRef.current = true;
        setQuery({...next});
        const ok = await fetchRows(next);
        if (!ok) throw new Error('查询失败：页面已提示具体原因');
    }, [fetchRows, form, hideUnaudited]);

    const bridgeContext = useMemo<DyOrderBridgeContext>(
        () => ({
            view,
            query,
            commands,
            activeRow,
            columns,
            readTable: () => tableRef.current,
            simpleTypes,
            dyUsers: dyUsers.map((item) => item.employee),
            tdOptions: tdCandidates.map((item) => ({
                employeeNo: item.employeeNo,
                employee: item.employee,
            })),
            hideUnaudited,
            openDetail,
            waitSelected: waitForActiveRow,
            applyQuery,
            loadedAt: () => loadedAtRef.current,
        }),
        [
            view, query, commands, activeRow, columns,
            simpleTypes, dyUsers, tdCandidates, hideUnaudited, openDetail, waitForActiveRow, applyQuery,
        ],
    );
    const bridge = useMemo(() => createDyOrderBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    /** 弹窗保存成功后统一：关窗 + 刷新列表（状态列要立刻变） */
    const handleDialogSaved = useCallback(() => {
        dialogs.closeDialog();
        void loadData();
    }, [dialogs.closeDialog, loadData]);

    /** 表单（新增/编辑/复制）保存成功：同样关窗 + 刷新列表 */
    const handleFormSaved = useCallback(() => {
        dialogs.closeForm();
        void loadData();
    }, [dialogs.closeForm, loadData]);

    return (
        <>
            <div className="page-container page-fill">
                <PageBreadcrumb trail={trail}/>
                <CommandBar view={view} items={commands}/>
                <Form
                    className="page-search"
                    form={form}
                    layout="inline"
                    style={{marginTop: 12, rowGap: 8}}
                    initialValues={{
                        dateRange: initialRange,
                        unaudited: false,
                    }}
                    onFinish={(values) => {
                        const [start, end] = values.dateRange;
                        setQuery({
                            StartDate: formatDate(start),
                            EndDate: formatDate(end),
                            StyleCode: values.styleCode?.trim() ?? '',
                            Ywy: values.ywy?.trim() ?? '',
                            DyUser: values.dyUser ?? '',
                            TD: values.td ?? '',
                            SimpleTypeID: values.simpleTypeID ?? '',
                            OrderCode: values.orderCode?.trim() ?? '',
                            AuditStatus: values.unaudited ? 1 : 0,
                        });
                    }}
                >
                    <Form.Item name="dateRange" label={t("日期")}>
                        <DateRangePicker allowClear={true}/>
                    </Form.Item>
                    <Form.Item name="styleCode" label={t("打样单号")}>
                        <Input allowClear style={{width: 120}} placeholder={t("打样单号")}/>
                    </Form.Item>
                    <Form.Item name="ywy" label={t("业务员")}>
                        <Input allowClear style={{width: 100}} placeholder={t("业务员")}/>
                    </Form.Item>
                    <Form.Item name="dyUser" label={t("打样师")}>
                        <Select
                            allowClear
                            style={{width: 110}}
                            placeholder={t("打样师")}
                            options={dyUsers.map((item) => ({label: item.employee, value: item.employee}))}
                        />
                    </Form.Item>
                    <Form.Item name="td" label="TD">
                        <Select
                            allowClear
                            style={{width: 110}}
                            placeholder="TD"
                            options={tdCandidates.map((item) => ({
                                label: item.employee,
                                value: item.employeeNo
                            }))}
                        />
                    </Form.Item>
                    <Form.Item name="simpleTypeID" label={t("样品类别")}>
                        <Select
                            allowClear
                            style={{width: 130}}
                            placeholder={t("样品类别")}
                            options={simpleTypes.map((item) => ({
                                label: String(item.SampleType ?? ''),
                                value: String(item.TypeID ?? ''),
                            }))}
                        />
                    </Form.Item>
                    <Form.Item name="orderCode" label={t("订单号")}>
                        <Input allowClear style={{width: 120}} placeholder={t("订单号")}/>
                    </Form.Item>
                    {!hideUnaudited && (
                        <Form.Item name="unaudited" valuePropName="checked">
                            <Checkbox>{t("未审核")}</Checkbox>
                        </Form.Item>
                    )}
                    <Form.Item>
                        <Button type="primary" htmlType="submit" icon={<SearchOutlined/>}>{t("查询")}</Button>
                    </Form.Item>
                </Form>
                <FilterTable
                    ref={tableRef}
                    columns={columns}
                    records={rows}
                    rowKey="DyOrderID"
                    frozenColCount={0}
                    multiSelect={true}
                    summary={summary}
                    loading={loading}
                    exportName={t("打样数据")}
                    emptyTip={t("没有符合条件的打样单")}
                    onSelectedChange={handleSelectedChange}
                    onCellDblClick={(info) => {
                        if (info.isSummaryRow) return;
                        const target = info.record as DyOrderList | undefined;
                        if (target) openDetail(target);
                    }}
                />
            </div>
            <DyOrderDialogHost
                view={view}
                dialogs={dialogs}
                simpleTypes={simpleTypes}
                productTypes={productTypes}
                onDialogSaved={handleDialogSaved}
                onFormSaved={handleFormSaved}
            />
        </>
    );
};

/**
 * 页面入口：按参数分派到两个**独立页面组件**。
 *
 * 不能在同一个组件里 `if` 切渲染：列表那一堆 hook（查询、命令、桥）会在详情页签里
 * 跑一遍，还会把列表的桥注册到详情页上。
 *
 * 两个视图各自是完整的一套：
 * - 列表：本文件 + `bridged.ts`（目录标记，工作台导航靠它判定）
 * - 详情：`models/detail/DyOrderDetailPage.tsx` + `models/detail/detailBridge.ts`
 */
const DyOrderPage: React.FC<ViewPageProps> = (props) => (
    props.params?.dyOrderID
        ? <DyOrderDetailPage {...props}/>
        : <DyOrderListPage {...props}/>
);

export default DyOrderPage;
