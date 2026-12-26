import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Alert, App, Button, Checkbox, Input, InputNumber, Progress, Select, Space, Typography,} from 'antd';
import {DeleteOutlined} from '@ant-design/icons';
import type {Gantt} from '@visactor/vtable-gantt';
import dayjs from 'dayjs';
import type {ViewPageProps} from '@/pages/types';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {CommandBar} from '@/components/CommandBar';
import {type GanttBarInfo, GanttChart, type GanttChartApi, type GanttGroup} from '@/components/gantt';
import type {GridTableApi} from '@/components/grid-table';
import {ErrorMessage} from '@/api/request';
import {autoPlanApi, type AutoPlanStartReq} from '@/api/modules/plan/autoPlan';
import type {AutoPlanList} from '@/api/schemas/plan/autoPlan';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {useAuth} from '@/store/auth-context';
import {useServiceOrg} from '@/store/service-org';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';
import {usePageI18n} from '@/i18n/context';
import {type AutoPlanBridgeContext, type AutoPlanQuery, createAutoPlanBridge} from './bridged';
import {type AutoPlanCommandContext, useAutoPlanCommands} from './command';
import {createGanttPlanTableApi} from './ganttTable';
import {mergePlanRows, sortPlansForLine, toPlanRow, toWorkLineNameDesc,} from './planUtils';
import type {AutoPlanRow, AutoPlanWeightDraft, AutoPlanWorkLine,} from './types';
import {PlanListModal} from './models/planList';
import {PlanChangeWorkLineModal} from './models/planChangeWorkLine';
import {AutoPlanWeightModal} from './models/autoPlanWeight';
import {PlanScoreModal} from './models/planScore';
import {PlanTooltip} from './models/planTooltip';

const STATUS_COLORS: Record<number, string> = {
    0: '#3cb371',
    1: '#a52b2a',
    2: '#ffa500',
    3: '#808080',
};

const DEFAULT_PLAN_SERVER = '192.168.9.9:8083';

function defaultWeights(): Record<number, number[]> {
    return {
        0: [1, 0, 0],
        1: [1, 0, 0],
        2: [0, 1, 0],
        3: [0, 0, 10],
        4: [0, 0, 5],
        5: [0, 0, 1],
    };
}

const DEFAULT_WEIGHT_DRAFT: AutoPlanWeightDraft = {
    ScoresWeight: defaultWeights(),
    OrderMaxOutDay: 3,
    MaxMachineCount: 3,
    SkipSunday: false,
    UseMaxMachines: 0,
};

function formatElapsed(milliseconds: number): string {
    const total = Math.max(0, Math.floor(milliseconds / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
}

const V0337Page: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {userInfo} = useAuth();
    const serviceOrg = useServiceOrg();
    const currentOrg = serviceOrg || userInfo?.OrgID || '';
    const ganttRef = useRef<GanttChartApi | null>(null);
    const commandTableRef = useRef<GridTableApi | null>(null);

    const [query, setQuery] = useState<AutoPlanQuery>({
        planGroup: '',
        planServer: DEFAULT_PLAN_SERVER,
        planSize: 150,
        batchInit: false,
        mergeResult: true,
    });
    const [groups, setGroups] = useState<string[]>([]);
    const [workLines, setWorkLines] = useState<AutoPlanWorkLine[]>([]);
    const workLinesRef = useRef<AutoPlanWorkLine[]>([]);
    const [rows, setRows] = useState<AutoPlanRow[]>([]);
    const rowsRef = useRef<AutoPlanRow[]>([]);
    const [selectedLineID, setSelectedLineID] = useState('');
    const [activePlan, setActivePlan] = useState<AutoPlanRow | null>(null);
    const activePlanRef = useRef<AutoPlanRow | null>(null);
    const [taskID, setTaskID] = useState(0);
    const taskIDRef = useRef(0);
    const [calculating, setCalculating] = useState(false);
    const calculatingRef = useRef(false);
    const [score, setScore] = useState('');
    const [status, setStatus] = useState('');
    const [hasRunInfo, setHasRunInfo] = useState(false);
    const [loading, setLoading] = useState(false);
    const [startLoading, setStartLoading] = useState(false);
    const [elapsed, setElapsed] = useState('00:00:00');
    const startedAtRef = useRef(0);
    const [error, setError] = useState<string>();
    const [weightDraft, setWeightDraft] = useState<AutoPlanWeightDraft>(DEFAULT_WEIGHT_DRAFT);

    const [planListOpen, setPlanListOpen] = useState(false);
    const [planListLine, setPlanListLine] = useState<AutoPlanWorkLine | null>(null);
    const [planListRows, setPlanListRows] = useState<AutoPlanRow[]>([]);
    const [changeLineOpen, setChangeLineOpen] = useState(false);
    const [changeLinePlan, setChangeLinePlan] = useState<AutoPlanRow | null>(null);
    const [weightOpen, setWeightOpen] = useState(false);
    const [scoreOpen, setScoreOpen] = useState(false);
    const [scoreAnalysis, setScoreAnalysis] = useState('');

    const pendingLoadRef = useRef<(() => void) | null>(null);
    const resourceListenerRef = useRef<{ gantt: Gantt; id: number } | null>(null);
    const loadedAtRef = useRef<number | undefined>(undefined);

    const settleLoad = useCallback(() => {
        const settle = pendingLoadRef.current;
        pendingLoadRef.current = null;
        settle?.();
    }, []);

    const setActive = useCallback((next: AutoPlanRow | null) => {
        activePlanRef.current = next;
        setActivePlan(next);
        if (next?.WorkLineID) setSelectedLineID(String(next.WorkLineID));
    }, []);

    const applyResult = useCallback((
        data?: AutoPlanList | null,
        options?: {replaceItems?: boolean},
    ) => {
        if (!data) return;
        const nextTaskID = toNumberOrZero(data.PlanID);
        taskIDRef.current = nextTaskID;
        setTaskID(nextTaskID);
        if (data.score !== undefined) setScore(toStringOrEmpty(data.score));
        if (data.status !== undefined) setStatus(toStringOrEmpty(data.status));
        if (toStringOrEmpty(data.score) || toStringOrEmpty(data.status)) setHasRunInfo(true);

        let lineNames = new Map(
            workLinesRef.current.map((line) => [toStringOrEmpty(line.ID), toStringOrEmpty(line.Name)]),
        );
        if (Array.isArray(data.WorkLines)) {
            const nextLines: AutoPlanWorkLine[] = data.WorkLines.map((line) => ({
                ...line,
                NameDesc: toWorkLineNameDesc(line),
            }));
            workLinesRef.current = nextLines;
            setWorkLines(nextLines);
            lineNames = new Map(nextLines.map((line) => [toStringOrEmpty(line.ID), toStringOrEmpty(line.Name)]));
            setSelectedLineID((current) => {
                if (nextLines.some((line) => toStringOrEmpty(line.ID) === current)) return current;
                return nextLines[0] ? toStringOrEmpty(nextLines[0].ID) : '';
            });
        }

        if (Array.isArray(data.Items)) {
            const nextRows = data.Items.map((item) => toPlanRow(item, lineNames));
            rowsRef.current = nextRows;
            setRows(nextRows);
            const current = activePlanRef.current;
            const nextActive = current
                ? nextRows.find((row) => toStringOrEmpty(row.ID) === toStringOrEmpty(current.ID)) ?? null
                : null;
            setActive(nextActive);
        } else if (options?.replaceItems) {
            rowsRef.current = [];
            setRows([]);
            setActive(null);
        }
        // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
        loadedAtRef.current = Date.now();
    }, [setActive]);

    const loadData = useCallback(async () => {
        if (taskIDRef.current < 1) {
            return;
        }
        setLoading(true);
        setError(undefined);
        try {
            const result = await autoPlanApi.status(taskIDRef.current);
            applyResult(result.data);
        } catch (loadError) {
            const text = ErrorMessage(loadError, t('数据加载失败'));
            setError(text);
            void message.error(text);
        } finally {
            setLoading(false);
            settleLoad();
        }
    }, [applyResult, message, settleLoad, t]);

    const loadByGroup = useCallback(async (group: string, mergeResult: boolean) => {
        setLoading(true);
        setError(undefined);
        try {
            const result = await autoPlanApi.groupsWorkLine(1, group, mergeResult);
            applyResult(result.data, {replaceItems: true});
        } catch (loadError) {
            const text = ErrorMessage(loadError, t('机型计划加载失败'));
            setError(text);
            void message.error(text);
        } finally {
            setLoading(false);
            settleLoad();
        }
    }, [applyResult, message, settleLoad, t]);

    const reload = useCallback(async () => {
        if (query.planGroup) {
            await loadByGroup(query.planGroup, query.mergeResult);
        } else {
            await loadData();
        }
    }, [query.planGroup, query.mergeResult, loadByGroup, loadData]);

    const loadGroups = useCallback(async () => {
        try {
            const result = await autoPlanApi.groups(1);
            const nextGroups = result.data ?? [];
            setGroups(nextGroups);
            const first = nextGroups[0] ?? '';
            if (first) {
                setQuery((current) => current.planGroup ? current : {...current, planGroup: first});
                await loadByGroup(first, query.mergeResult);
            }
        } catch (loadError) {
            const text = ErrorMessage(loadError, t('机型加载失败'));
            setError(text);
            void message.error(text);
        }
    }, [loadByGroup, message, t]);

    useEffect(() => {
        void loadData().then(() => loadGroups());
    }, [loadData, loadGroups]);

    const refreshAutoPlan = useCallback(async () => {
        const id = taskIDRef.current;
        if (id <= 0) return;
        try {
            const result = await autoPlanApi.status(id);
            applyResult(result.data);
        } catch (loadError) {
            void message.error(ErrorMessage(loadError, t('自动排产状态刷新失败')));
        }
    }, [applyResult, message, t]);

    useEffect(() => {
        if (!calculating) return;
        const poll = window.setInterval(() => {
            void refreshAutoPlan();
        }, 10000);
        const tick = window.setInterval(() => {
            setElapsed(formatElapsed(Date.now() - startedAtRef.current));
        }, 1000);
        return () => {
            window.clearInterval(poll);
            window.clearInterval(tick);
        };
    }, [calculating, refreshAutoPlan]);

    useEffect(() => () => {
        const saved = resourceListenerRef.current;
        if (saved) saved.gantt.taskListTableInstance?.off(saved.id);
        resourceListenerRef.current = null;
    }, []);

    const startCalculation = useCallback(async () => {
        if (!query.planGroup) {
            void message.warning(t('请指定机型'));
            return;
        }
        setStartLoading(true);
        setError(undefined);
        try {
            const req: AutoPlanStartReq = {
                PlanID: taskIDRef.current,
                OrgID: currentOrg,
                PlanGroup: query.planGroup,
                PlanSize: query.planSize,
                PlanServer: query.planServer,
                PlanType: 1,
                BatchInit: query.batchInit,
                MergeResult: query.mergeResult,
                ScoresWeight: weightDraft.ScoresWeight,
                MaxMachineCount: weightDraft.MaxMachineCount,
                OrderMaxOutDay: weightDraft.OrderMaxOutDay,
                SkipSunday: weightDraft.SkipSunday,
                BeginDate: dayjs().format('YYYY-MM-DD'),
                UseMaxMachines: weightDraft.UseMaxMachines,
            };
            const result = await autoPlanApi.start(req);
            const nextTaskID = toNumberOrZero(result.data);
            taskIDRef.current = nextTaskID;
            setTaskID(nextTaskID);
            calculatingRef.current = true;
            setCalculating(true);
            setHasRunInfo(true);
            setScore('');
            setStatus('');
            setElapsed('00:00:00');
            startedAtRef.current = Date.now();
            void message.success(t('已启动自动排产'));
        } catch (startError) {
            const text = ErrorMessage(startError, t('启动自动排产失败'));
            setError(text);
            void message.error(text);
        } finally {
            setStartLoading(false);
        }
    }, [currentOrg, message, query, t, weightDraft]);

    const stopCalculation = useCallback(async () => {
        const id = taskIDRef.current;
        calculatingRef.current = false;
        setCalculating(false);
        setElapsed(formatElapsed(Date.now() - startedAtRef.current));
        if (id <= 0) return;
        try {
            const result = await autoPlanApi.stop(id);
            applyResult(result.data);
            void message.success(t('已停止自动排产'));
        } catch (stopError) {
            void message.error(ErrorMessage(stopError, t('停止自动排产失败')));
        }
    }, [applyResult, message, t]);

    const toggleCalculation = useCallback(async (): Promise<string> => {
        if (calculatingRef.current) {
            await stopCalculation();
            return t('已停止自动排产，并刷新最新结果');
        }
        await startCalculation();
        return t('已启动自动排产；服务端每 10 秒刷新一次进度');
    }, [startCalculation, stopCalculation, t]);

    const applyQuery = useCallback(async (next: AutoPlanQuery): Promise<void> => {
        if (next.planGroup !== query.planGroup) {
            setQuery(next);
            await new Promise<void>((resolve) => {
                pendingLoadRef.current = resolve;
                void loadByGroup(next.planGroup, query.mergeResult);
            });
            return;
        }
        setQuery({...next});
    }, [loadByGroup, query.planGroup, query.mergeResult]);

    const selectLine = useCallback((lineID: string) => {
        setSelectedLineID(lineID);
    }, []);

    const applyPlanRows = useCallback((incoming: AutoPlanRow[]) => {
        const nextRows = mergePlanRows(rowsRef.current, incoming);
        rowsRef.current = nextRows;
        setRows(nextRows);
        const activeID = toStringOrEmpty(activePlanRef.current?.ID);
        if (activeID) {
            setActive(nextRows.find((row) => toStringOrEmpty(row.ID) === activeID) ?? null);
        }
    }, [setActive]);

    const openPlanList = useCallback((workLineID: string) => {
        const line = workLinesRef.current.find((item) => toStringOrEmpty(item.ID) === workLineID);
        if (!line) {
            void message.warning(t('未找到选中的产线'));
            return;
        }
        const plans = sortPlansForLine(
            rowsRef.current.filter((row) => toStringOrEmpty(row.WorkLineID) === workLineID),
        );
        if (plans.length < 1) {
            void message.warning(t('选中产线无计划'));
            return;
        }
        setSelectedLineID(workLineID);
        setPlanListLine(line);
        setPlanListRows(plans);
        setPlanListOpen(true);
    }, [message, t]);

    const openChangeWorkLine = useCallback((plan: AutoPlanRow) => {
        setChangeLinePlan(plan);
        setChangeLineOpen(true);
    }, []);

    const openScore = useCallback(async () => {
        const id = taskIDRef.current;
        if (id <= 0) {
            void message.warning(t('请先启动自动排产'));
            return;
        }
        try {
            const result = await autoPlanApi.calcScore(id, {
                PlanID: id,
                WorkLines: workLinesRef.current,
                Items: rowsRef.current,
                score,
                status,
            } as AutoPlanList);
            setScore(toStringOrEmpty(result.data?.score));
            setScoreAnalysis(toStringOrEmpty(result.data?.scoreAnalysis));
            setScoreOpen(true);
        } catch (scoreError) {
            void message.error(ErrorMessage(scoreError, t('计算得分失败')));
        }
    }, [message, score, status, t]);

    const reset = useCallback(() => {
        taskIDRef.current = 0;
        setTaskID(0);
        rowsRef.current = [];
        setRows([]);
        setActive(null);
        setScore('');
        setStatus('');
        setHasRunInfo(false);
        setElapsed('00:00:00');
    }, [setActive]);

    const deletePlan = useCallback((rowID: string) => {
        const target = rowsRef.current.find((row) => toStringOrEmpty(row.ID) === rowID);
        if (!target) return t('未找到计划 {id}', {vars: {id: rowID}});
        modal.confirm({
            title: t('确认删除该计划?'),
            content: toStringOrEmpty(target.Description),
            okText: t('确认'),
            cancelText: t('取消'),
            onOk: async () => {
                try {
                    await autoPlanApi.deletePlan(rowID);
                    void message.success(t('删除成功'));
                    await reload();
                } catch (deleteError) {
                    void message.error(ErrorMessage(deleteError, t('删除失败')));
                    throw deleteError;
                }
            },
        });
        return t('已弹出删除确认框：需要用户在界面上点「确认」后才会删除');
    }, [message, modal, reload, t]);

    /** 分身审批通过后的纯删除入口：不再弹确认框，失败要抛给页面桥。 */
    const deletePlanDirect = useCallback(async (rowID: string) => {
        const target = rowsRef.current.find((row) => toStringOrEmpty(row.ID) === rowID);
        if (!target) throw new Error(t('未找到计划 {id}', {vars: {id: rowID}}));
        await autoPlanApi.deletePlan(rowID);
        void message.success(t('删除成功'));
        await reload();
        return t('已删除计划 {id}', {vars: {id: rowID}});
    }, [message, reload, t]);

    const commandContext = useMemo<AutoPlanCommandContext>(() => ({
        message,
        modal,
        tableRef: commandTableRef,
        activePlan,
        selectedLineID,
        calculating,
        reload,
        openPlanList,
        openChangeWorkLine,
        openWeight: () => setWeightOpen(true),
        openScore: () => {
            void openScore();
        },
        reset,
    }), [
        message,
        modal,
        activePlan,
        selectedLineID,
        calculating,
        reload,
        openPlanList,
        openChangeWorkLine,
        openScore,
        reset,
    ]);
    const commands = useAutoPlanCommands(commandContext);

    const readTable = useCallback(() => createGanttPlanTableApi(() => ({
        rows: rowsRef.current,
        activeRowID: toStringOrEmpty(activePlanRef.current?.ID),
        selectRow: (rowID: string) => {
            const row = rowsRef.current.find((item) => toStringOrEmpty(item.ID) === rowID);
            if (row) setActive(row);
        },
    })), [setActive]);

    const bridgeContext = useMemo<AutoPlanBridgeContext>(() => ({
        view,
        query,
        groups,
        workLines,
        rows,
        selectedLineID,
        activePlan,
        commands,
        calculating,
        taskID,
        score,
        status,
        readTable,
        applyQuery,
        selectLine,
        toggleCalculation,
        deletePlan,
        deletePlanDirect,
        reload,
        loadedAt: () => loadedAtRef.current,
    }), [
        view,
        query,
        groups,
        workLines,
        rows,
        selectedLineID,
        activePlan,
        commands,
        calculating,
        taskID,
        score,
        status,
        readTable,
        applyQuery,
        selectLine,
        toggleCalculation,
        deletePlan,
        deletePlanDirect,
        reload,
    ]);
    const bridge = useMemo(() => createAutoPlanBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    const ganttGroups = useMemo<GanttGroup[]>(
        () => workLines.map((line) => ({
            key: toStringOrEmpty(line.ID),
            title: toStringOrEmpty(line.Name),
            record: {
                ...line,
                Name: toStringOrEmpty(line.Name),
                WorkLineID: toStringOrEmpty(line.ID),
            },
        })),
        [workLines],
    );

    const onGanttReady = useCallback((gantt: Gantt) => {
        const table = gantt.taskListTableInstance;
        if (!table || resourceListenerRef.current?.gantt === gantt) return;
        const saved = resourceListenerRef.current;
        if (saved) saved.gantt.taskListTableInstance?.off(saved.id);
        const id = table.on('click_cell', (args) => {
            const record = table.getCellOriginRecord(args.col, args.row) as Record<string, unknown> | undefined;
            const lineID = toStringOrEmpty(record?.WorkLineID);
            if (lineID) setSelectedLineID(lineID);
        });
        resourceListenerRef.current = {gantt, id};
    }, []);

    const onBarClick = useCallback((info: GanttBarInfo) => {
        const row = info.record as AutoPlanRow;
        setActive(row);
    }, [setActive]);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
            <div style={{display: 'flex', flex: '1 1 0', minHeight: 0, borderTop: '1px solid #f0f0f0'}}>
                <div style={{flex: '1 1 0', minWidth: 0, minHeight: 0, display: 'flex'}}>
                    <GanttChart
                        ref={ganttRef}
                        records={rows as unknown as Array<Record<string, unknown>>}
                        rowKey="ID"
                        startField="StartDate"
                        endField="EndDate"
                        textField="Description"
                        groupField="WorkLineID"
                        groups={ganttGroups}
                        groupTitle={t('计划产线')}
                        columns={[{field: 'Name', title: '计划产线', width: 140}]}
                        taskTableWidth={150}
                        rowHeight={48}
                        defaultScale="day"
                        loading={loading}
                        style={{flex: '1 1 0', minHeight: 0}}
                        ganttOptions={{
                            taskListTable: {
                                tooltip: {
                                    isShowOverflowTextTooltip: false,
                                },
                            },
                        }}
                        barColor={(record) => STATUS_COLORS[toNumberOrZero(record.Status)] ?? STATUS_COLORS[0]}
                        tooltip={(record) => <PlanTooltip record={record}/>}
                        contextMenu={() => [{
                            key: 'delete',
                            label: t('删除'),
                            icon: <DeleteOutlined/>,
                            danger: true,
                            disabled: calculating,
                        }]}
                        onMenuClick={(key, info) => {
                            if (key !== 'delete') return;
                            deletePlan(toStringOrEmpty(info.record.ID));
                        }}
                        onBarClick={onBarClick}
                        onReady={onGanttReady}
                    />
                </div>
                <aside
                    style={{
                        width: 220,
                        flex: '0 0 220px',
                        borderLeft: '1px solid #f0f0f0',
                        padding: 12,
                        overflow: 'auto',
                        background: '#fff',
                    }}
                >
                    <Space orientation="vertical" size={10} style={{width: '100%'}}>
                        {error ? <Alert type="error" showIcon message={error}/> : null}
                        <div>
                            <Typography.Text>{t('机型：')}</Typography.Text>
                            <Select
                                value={query.planGroup || undefined}
                                placeholder={t('请选择机型')}
                                style={{width: '100%', marginTop: 4}}
                                options={groups.map((group) => ({value: group, label: group}))}
                                onChange={(value) => {
                                    const next = {...query, planGroup: value};
                                    void applyQuery(next);
                                }}
                            />
                        </div>
                        <div>
                            <Typography.Text>{t('计划服务器')}：</Typography.Text>
                            <Input
                                value={query.planServer}
                                placeholder={t('计划服务器')}
                                style={{marginTop: 4}}
                                onChange={(event) => setQuery((current) => ({
                                    ...current,
                                    planServer: event.target.value,
                                }))}
                            />
                        </div>
                        <div>
                            <Typography.Text>{t('计划数量')}：</Typography.Text>
                            <Space.Compact style={{width: '100%', marginTop: 4}}>
                                <InputNumber
                                    min={1}
                                    precision={0}
                                    value={query.planSize}
                                    style={{flex: '1 1 72px', minWidth: 64}}
                                    onChange={(value) => setQuery((current) => ({
                                        ...current,
                                        planSize: Math.max(1, Math.floor(toNumberOrZero(value))),
                                    }))}
                                />
                                <Button
                                    type="primary"
                                    loading={startLoading}
                                    style={{paddingInline: 10, whiteSpace: 'nowrap'}}
                                    onClick={() => {
                                        void toggleCalculation();
                                    }}
                                >
                                    {calculating
                                        ? t('停止计算')
                                        : taskID > 0
                                          ? t('继续优化')
                                          : t('开始计算')}
                                </Button>
                            </Space.Compact>
                        </div>
                        <Space size={16} vertical={true}>
                            <Checkbox
                                checked={query.batchInit}
                                onChange={(event) => setQuery((current) => ({
                                    ...current,
                                    batchInit: event.target.checked,
                                }))}
                            >
                                {t('分批计划')}
                            </Checkbox>
                            <Checkbox
                                checked={query.mergeResult}
                                onChange={(event) => setQuery((current) => ({
                                    ...current,
                                    mergeResult: event.target.checked,
                                }))}
                            >
                                {t('结果汇总')}
                            </Checkbox>
                        </Space>
                        {calculating ? (
                            <Progress percent={100} status="active" showInfo={false} size="small"/>
                        ) : null}
                        {hasRunInfo ? (
                            <div
                                style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'max-content minmax(0, 1fr)',
                                    columnGap: 8,
                                    rowGap: 6,
                                }}
                            >
                                <Typography.Text>{t('评分:')}</Typography.Text>
                                <Typography.Text>{score || '-'}</Typography.Text>
                                <Typography.Text>{t('状态:')}</Typography.Text>
                                <Typography.Text>{status || '-'}</Typography.Text>
                                <Typography.Text>{t('耗时:')}</Typography.Text>
                                <Typography.Text>{elapsed}</Typography.Text>
                            </div>
                        ) : null}
                        <Typography.Text type="secondary">
                            {t('计算中每 10 秒自动刷新状态')}
                        </Typography.Text>
                    </Space>
                </aside>
            </div>

            <PlanListModal
                open={planListOpen && !!planListLine}
                view={view}
                rows={planListRows}
                workLine={planListLine ?? {ID: '', Name: ''}}
                skipSunday={weightDraft.SkipSunday}
                beginTime={dayjs().format('YYYY-MM-DD')}
                onApply={applyPlanRows}
                onClose={() => setPlanListOpen(false)}
            />
            <PlanChangeWorkLineModal
                open={changeLineOpen && !!changeLinePlan}
                view={view}
                plan={changeLinePlan}
                sourceLine={workLines.find((line) =>
                    toStringOrEmpty(line.ID) === toStringOrEmpty(changeLinePlan?.WorkLineID)) ?? null}
                workLines={workLines}
                allRows={rows}
                skipSunday={weightDraft.SkipSunday}
                beginTime={dayjs().format('YYYY-MM-DD')}
                onApply={applyPlanRows}
                onClose={() => setChangeLineOpen(false)}
            />
            <AutoPlanWeightModal
                open={weightOpen}
                view={view}
                initial={weightDraft}
                onApply={setWeightDraft}
                onClose={() => setWeightOpen(false)}
            />
            <PlanScoreModal
                open={scoreOpen}
                view={view}
                score={score}
                analysis={scoreAnalysis}
                onClose={() => setScoreOpen(false)}
            />
        </div>
    );
};

export default V0337Page;
