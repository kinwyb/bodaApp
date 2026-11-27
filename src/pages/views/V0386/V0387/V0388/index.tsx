import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Checkbox, DatePicker, Form, Input, Select} from 'antd';
import {SearchOutlined} from '@ant-design/icons';
import type {Dayjs} from 'dayjs';
import type {DyOrderQuery, EmployeeRecord} from '@/api';
import {dyDictApi, dyOrderApi, employeeApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi, type GridTableSelectedRowChangeInfo} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {buildDefaultQuery, hasRole, ROLE_ID, splitEmployees, sumQty} from '@/services/dyOrder';
import {useAuth} from '@/store/auth-context';
import {formatDate, now, toDayjs} from '@/utils';
import {createDayangBridge, type DayangBridgeContext} from './bridged';
import {COLUMNS} from './columns';
import {useDayangCommands} from './command';
import type {DayangCommandContext} from './command/types';
import {DyOrderInfoView} from './models/detail/DyOrderInfoView.tsx';
import {AssignTdModal} from './models/dialogs/AssignTdModal';
import {AttachModal} from './models/dialogs/AttachModal';
import {AuthModal} from './models/dialogs/AuthModal';
import {CheckModal} from './models/dialogs/CheckModal';
import {DifficultyModal} from './models/dialogs/DifficultyModal';
import {PlanDateModal} from './models/dialogs/PlanDateModal';
import {QuotationModal} from './models/dialogs/QuotationModal';
import {type SimpleSettingKind, SimpleSettingModal} from './models/dialogs/SimpleSettingModal';
import {TDQualityModal} from './models/dialogs/TDQualityModal.tsx';
import {WorkPriceModal} from './models/dialogs/WorkPriceModal';
import {DyOrderEdit} from './models/form/DyOrderEdit.tsx';
import {CHECK_TYPE} from './constants';
import type {DayangDialogKind, FormMode, PageMode, SearchValues} from './types';
import type {DyOrderList, DySimpleType} from "@/api/schemas/plm/dyOrder.ts";

/**
 * V0386_V0387_V0388 生产管理 > 打样单
 *
 * 迁自旧 MES（智杰）的 `#/dayang/dayang`。旧页面把「列表 / 详情 / 新增编辑」三种视图
 * 塞在同一个路由里用 `isShow` 切换，这里沿用同样的结构：一个路由、页内 state 切视图，
 * 不另建菜单节点（详情页没有独立的菜单，`registry` 也只会落到通用列表页）。
 *
 * 批 1 只交付列表：查询、36 列、汇总、选中联动、刷新与导出。
 * 详情（批 2）、表单（批 3）、流程命令（批 4-6）按计划分批接上。
 */
const DyOrderPage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();
    const {userInfo} = useAuth();
    const [form] = Form.useForm<SearchValues>();
    const tableRef = useRef<FilterTableApi | null>(null);

    const [rows, setRows] = useState<DyOrderList[]>([]);
    const [loading, setLoading] = useState(false);
    const [query, setQuery] = useState<DyOrderQuery>(() => buildDefaultQuery(userInfo));
    /** 最后点选的那一行：命令的 disabled 与对象都按它算 */
    const [activeRow, setActiveRow] = useState<DyOrderList | null>(null);
    /** activeRow 的 ref 副本：命令 handler 在 await 中途要读最新值 */
    const activeRowRef = useRef<DyOrderList | null>(null);

    const [simpleTypes, setSimpleTypes] = useState<DySimpleType[]>([]);
    const [employees, setEmployees] = useState<EmployeeRecord[]>([]);

    /**
     * 视图：列表 / 详情。
     *
     * 详情不用路由：旧系统也没有详情菜单，入口只有「双击行」，
     * 做成页内视图才不会伪造一个不存在的 View 让页签与权限系统错乱。
     */
    const [mode, setMode] = useState<PageMode>('list');
    /** 详情看的是哪一单：打开那一刻固定，之后改选中不会让详情跟着跳 */
    const [detailID, setDetailID] = useState('');

    /** 表单弹窗：三种模式共用一个弹窗，靠 formMode 区分 */
    const [formOpen, setFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<FormMode>('add');
    /** 编辑 / 复制的源单：打开那一刻固定，不跟列表选中行漂移 */
    const [formRow, setFormRow] = useState<DyOrderList | null>(null);

    /**
     * 单行弹窗用**一个可辨识联合**调度，不写十几个 open 布尔。
     * `dialogRow` 记的是打开那一刻的行 —— 弹窗开着时改选中不会让目标跳掉。
     */
    const [dialogKind, setDialogKind] = useState<DayangDialogKind | null>(null);
    const [dialogRow, setDialogRow] = useState<DyOrderList | null>(null);
    /** 批量弹窗（指派 TD）的目标行：打开那一刻的勾选快照 */
    const [dialogRows, setDialogRows] = useState<DyOrderList[]>([]);

    const initialRange = useMemo<[Dayjs?, Dayjs?]>(
        () => [toDayjs(query.StartDate), toDayjs(query.EndDate)],
        []);

    /** 角色 71 的用户不显示「未审核」勾选框（旧系统同样的规矩） */
    const hideUnaudited = hasRole(userInfo, ROLE_ID.HIDE_UNAUDITED_FILTER);

    const {dyUsers, tdCandidates} = useMemo(() => splitEmployees(employees), [employees]);

    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            // 列表接口一次返回全量、不分页，按日期区间查询
            const result = await dyOrderApi.list(query);
            setRows(result.data ?? []);
            tableRef.current?.clearSelection();
            activeRowRef.current = null;
            setActiveRow(null);
        } catch (error) {
            void message.error(ErrorMessage(error, '加载打样单失败'));
        } finally {
            setLoading(false);
        }
    }, [message, query]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    /** 字典与人员：只在进页面时拉一次（都不大，且旧系统也是进页拉） */
    useEffect(() => {
        (async () => {
            try {
                const [types, emps] = await Promise.all([
                    dyDictApi.simpleType(),
                    employeeApi.list({isWork: 1}),
                ]);
                setSimpleTypes(types.data ?? []);
                setEmployees(emps.data ?? []);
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

    /** 打开表单：命令按钮 / 双击行共用一个入口 */
    const openForm = useCallback((nextMode: FormMode, row: DyOrderList | null) => {
        setFormMode(nextMode);
        setFormRow(row);
        setFormOpen(true);
    }, []);

    /** 打开单行弹窗：没有选中行时提示，不打开空弹窗 */
    const openDialog = useCallback((kind: DayangDialogKind) => {
        const row = activeRowRef.current;
        // 「指派 TD」是唯一按勾选批量的，不受 activeRow 限制
        if (kind === 'assignTD') {
            const picked = getSelectedRows();
            if (picked.length === 0) {
                void message.warning('未选择数据');
                return;
            }
            setDialogRows(picked);
            setDialogRow(null);
            setDialogKind(kind);
            return;
        }
        if (!row) {
            void message.warning('请先选中一条打样单');
            return;
        }
        setDialogRow(row);
        setDialogRows([]);
        setDialogKind(kind);
    }, [message, getSelectedRows]);

    /** 产品类型候选：从当前列表派生，不额外造字典接口 */
    const productTypes = useMemo(
        () => [...new Set(rows.map((row) => String(row.ProductType ?? '')).filter(Boolean))],
        [rows],
    );

    /** 打开详情：命令 / 双击行共用一个入口 */
    const openDetail = useCallback((row: DyOrderList) => {
        if (!row.DyOrderID) return;
        setDetailID(row.DyOrderID);
        setMode('detail');
    }, []);

    const backToList = useCallback(() => {
        setMode('list');
        // 回到列表后重新拉一次：详情里可能做了审核 / 签字等动作
        void loadData();
    }, [loadData]);

    const commandContext = useMemo<DayangCommandContext>(
        () => ({
            message,
            modal,
            activeRow,
            hasSelection: Boolean(activeRow),
            getSelectedRows,
            rows,
            userInfo,
            tableRef,
            openForm,
            openDialog,
        }),
        [message, modal, activeRow, getSelectedRows, rows, userInfo, openForm, openDialog],
    );
    const commands = useDayangCommands(commandContext);

    const bridgeContext = useMemo<DayangBridgeContext>(
        () => ({
            view,
            mode,
            detailOrderId: detailID,
            query,
            commands,
            activeRow,
            columns: COLUMNS,
            readTable: () => tableRef.current,
            applyQuery: async (next) => {
                // 回写查询条：桥改的是 state，Form 的 store 不知道，
                // 不回写的话用户一按「查询」就把桥的改动覆盖回去了
                form.setFieldsValue({
                    dateRange: [
                        toDayjs(next.StartDate) ?? now().add(-7, 'day'),
                        toDayjs(next.EndDate) ?? now().add(1, 'day'),
                    ],
                    styleCode: next.StyleCode,
                    ywy: next.Ywy,
                    orderCode: next.OrderCode,
                });
                setQuery({...next});
            },
        }),
        [view, mode, detailID, query, commands, activeRow, form],
    );
    const bridge = useMemo(() => createDayangBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    /** 四个设置型弹窗共用一个组件，这里把 kind 收窄成它认的类型 */
    const simpleKind: SimpleSettingKind | null =
        dialogKind === 'category' || dialogKind === 'tdPlate' || dialogKind === 'special' || dialogKind === 'fabric'
            ? dialogKind
            : null;

    /** 弹窗保存成功后统一：关窗 + 刷新列表（状态列要立刻变） */
    const handleDialogSaved = useCallback(() => {
        setDialogKind(null);
        void loadData();
    }, [loadData]);

    return (
        <>
            <div className="page-container page-fill">
                <PageBreadcrumb trail={trail}/>
                <CommandBar view={view} items={commands}/>
                {mode === 'detail' ? (
                    <div style={{flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', marginTop: 10}}>
                        <DyOrderInfoView dyOrderID={detailID} onBack={backToList}/>
                    </div>
                ) : (
                    <>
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
                            <Form.Item name="dateRange" label="日期">
                                <DatePicker.RangePicker allowClear={true}/>
                            </Form.Item>
                            <Form.Item name="styleCode" label="打样单号">
                                <Input allowClear style={{width: 120}} placeholder="打样单号"/>
                            </Form.Item>
                            <Form.Item name="ywy" label="业务员">
                                <Input allowClear style={{width: 100}} placeholder="业务员"/>
                            </Form.Item>
                            <Form.Item name="dyUser" label="打样师">
                                <Select
                                    allowClear
                                    style={{width: 110}}
                                    placeholder="打样师"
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
                            <Form.Item name="simpleTypeID" label="样品类别">
                                <Select
                                    allowClear
                                    style={{width: 130}}
                                    placeholder="样品类别"
                                    options={simpleTypes.map((item) => ({
                                        label: String(item.SampleType ?? ''),
                                        value: String(item.TypeID ?? ''),
                                    }))}
                                />
                            </Form.Item>
                            <Form.Item name="orderCode" label="订单号">
                                <Input allowClear style={{width: 120}} placeholder="订单号"/>
                            </Form.Item>
                            {!hideUnaudited && (
                                <Form.Item name="unaudited" valuePropName="checked">
                                    <Checkbox>未审核</Checkbox>
                                </Form.Item>
                            )}
                            <Form.Item>
                                <Button type="primary" htmlType="submit" icon={<SearchOutlined/>}>查询</Button>
                            </Form.Item>
                        </Form>
                        <FilterTable
                            ref={tableRef}
                            columns={COLUMNS}
                            records={rows}
                            rowKey="DyOrderID"
                            frozenColCount={4}
                            multiSelect={true}
                            summary={summary}
                            loading={loading}
                            exportName="打样数据"
                            emptyTip="没有符合条件的打样单"
                            onSelectedChange={handleSelectedChange}
                            onCellDblClick={(info) => {
                                if (info.isSummaryRow) return;
                                const target = info.record as DyOrderList | undefined;
                                if (target) openDetail(target);
                            }}
                        />
                    </>
                )}
            </div>
            <DyOrderEdit
                open={formOpen}
                mode={formMode}
                row={formMode === 'add' ? null : formRow}
                simpleTypes={simpleTypes}
                productTypes={productTypes}
                onCancel={() => setFormOpen(false)}
                onSaved={() => {
                    setFormOpen(false);
                    void loadData();
                }}
            />
            <DifficultyModal
                open={dialogKind === 'difficulty'}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <WorkPriceModal
                open={dialogKind === 'workPrice'}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <AttachModal
                open={dialogKind === 'uploadAttach'}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <SimpleSettingModal
                open={simpleKind !== null}
                kind={simpleKind}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <CheckModal
                open={dialogKind === 'boardCheck'}
                checkType={CHECK_TYPE.BOARD}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <CheckModal
                open={dialogKind === 'customerQuality'}
                checkType={CHECK_TYPE.CUSTOMER}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <TDQualityModal
                open={dialogKind === 'tdQuality'}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <PlanDateModal
                open={dialogKind === 'planDate'}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <AssignTdModal
                open={dialogKind === 'assignTD'}
                rows={dialogRows}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <AuthModal
                open={dialogKind === 'auth'}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
            <QuotationModal
                open={dialogKind === 'quotation'}
                row={dialogRow}
                onClose={() => setDialogKind(null)}
                onSaved={handleDialogSaved}
            />
        </>
    );
};

export default DyOrderPage;
