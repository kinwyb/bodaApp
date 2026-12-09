/**
 * V0253_V0308_V0309 产能负荷（一级计划）> 织造
 *
 * 对应旧客户端 `Views/V0253/V0308/V0309.cs`：
 * - 查询：组织 / 产地 / 订单号 / 显示模式（工时 / 比率）；
 * - 表格：一张 BandedGridView，周 → 机型（每个 ParentGroup 的 Z/Y/A/R/L）→ 异常；
 * - 双击正式 / 预排 / 全部（含异常）单元格 → 周明细；
 * - 命令：订单设置、订单详情；导出走 FilterTable；基础数据按钮在旧客户端里 Visibility=Never，不迁。
 *
 * 所有 SQL 与存储过程都在 `@/services/planLoad`，页面只负责状态和交互。
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Form, Segmented, Select} from 'antd';
import {SearchOutlined} from '@ant-design/icons';
import {loginApi, type UserOrg} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {OrderCodeSelect} from '@/components/quick-select';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {
    buildMachineGroups,
    buildWeavingCapacityRows,
    loadPlanLoadGroupChanges,
    loadPlanLoadMachines,
    loadPlanLoadRows,
    loadPlanLoadStandardCapacity,
    type PlanLoadMachineGroup,
    type PlanLoadQuery,
    type PlanLoadRaw,
    type PlanLoadStandardCapacity,
} from '@/services/planLoad';
import {useAuth} from '@/store/auth-context';
import {useServiceOrg} from '@/store/service-org';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';
import {buildWeavingColumns, weavingCellStyle} from './columns';
import {useWeavingCapacityCommands, type WeavingCapacityCommandContext} from './command';
import {createWeavingCapacityBridge, type WeavingCapacityBridgeContext} from './bridged';
import {PlanLoadDetailModal} from './models/PlanLoadDetailModal';
import {PlanLoadOrderDetailModal} from './models/PlanLoadOrderDetailModal';
import {PlanLoadOrderSettingModal} from './models/PlanLoadOrderSettingModal';

const ORG_BJ = '0001E610000000KO20VW';
const ORG_VN = '0001E610000000KWHO9D';
/** 织造产能的组织候选 */
const PLAN_ORG_IDS = [ORG_BJ, ORG_VN] as const;

type LoadedContext = {
    orgId: string;
    workPlace: string;
};

type WeekDetailTarget = {
    fieldName: string;
    machineType?: string;
    year: number;
    weekNum: number;
};

const WeavingCapacityPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const serviceOrg = useServiceOrg();
    const {userInfo} = useAuth();
    const currentOrg = serviceOrg || userInfo?.OrgID || '';
    const tableRef = useRef<FilterTableApi | null>(null);

    const [userOrgs, setUserOrgs] = useState<UserOrg[]>([]);
    const [orgsLoading, setOrgsLoading] = useState(true);
    const [orgId, setOrgId] = useState('');
    const [workPlace, setWorkPlace] = useState('');
    const [orderCode, setOrderCode] = useState(() => (
        typeof params?.orderCode === 'string' ? params.orderCode : ''
    ));
    const [showRate, setShowRate] = useState(false);
    const [machines, setMachines] = useState<PlanLoadMachineGroup[]>([]);
    const [standards, setStandards] = useState<PlanLoadStandardCapacity>({});
    const [loads, setLoads] = useState<PlanLoadRaw[]>([]);
    const [loadedContext, setLoadedContext] = useState<LoadedContext | null>(null);
    const [loading, setLoading] = useState(false);

    const [orderSettingOpen, setOrderSettingOpen] = useState(false);
    const [orderDetailOpen, setOrderDetailOpen] = useState(false);
    const [weekDetailOpen, setWeekDetailOpen] = useState(false);
    const [weekDetail, setWeekDetail] = useState<WeekDetailTarget | null>(null);

    const loadedContextRef = useRef<LoadedContext | null>(null);
    const initializedRef = useRef(false);
    const pendingQueryRef = useRef<(() => void) | null>(null);

    const settleQuery = useCallback(() => {
        const settle = pendingQueryRef.current;
        pendingQueryRef.current = null;
        settle?.();
    }, []);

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

    const orgOptions = useMemo(() => {
        const available = PLAN_ORG_IDS
            .map((id) => userOrgs.find((org) => org.OrgID === id))
            .filter((org): org is UserOrg => Boolean(org));
        const options = available.map((org) => ({
            value: toStringOrEmpty(org.OrgID),
            label: toStringOrEmpty(org.OrgName) || toStringOrEmpty(org.OrgID),
        }));
        if (available.length === PLAN_ORG_IDS.length) {
            options.unshift({value: '', label: t('全部')});
        }
        return options;
    }, [userOrgs, t]);

    const workPlaceOptions = useMemo(() => {
        if (orgId !== ORG_BJ) return [{value: '', label: t('全部')}];
        return [
            {value: '', label: t('全部')},
            {value: '棒杰', label: '棒杰'},
            {value: '姗娥', label: '姗娥'},
        ];
    }, [orgId, t]);

    const loadAll = useCallback(async (query: PlanLoadQuery) => {
        setLoading(true);
        try {
            const [machineRows, changes, standardCapacity, planLoads] = await Promise.all([
                loadPlanLoadMachines(query.orgId, query.workPlace),
                loadPlanLoadGroupChanges(query.orgId, query.workPlace),
                loadPlanLoadStandardCapacity(query.orgId, query.workPlace),
                loadPlanLoadRows(query.orgId, query.workPlace, query.orderCode),
            ]);
            setMachines(buildMachineGroups(machineRows, changes));
            setStandards(standardCapacity);
            setLoads(planLoads);
            const next: LoadedContext = {orgId: query.orgId, workPlace: query.workPlace};
            loadedContextRef.current = next;
            setLoadedContext(next);
        } catch (error) {
            void message.error(ErrorMessage(error, t('数据加载失败')));
        } finally {
            setLoading(false);
            settleQuery();
        }
    }, [message, settleQuery, t]);

    const loadLoadsOnly = useCallback(async (query: PlanLoadQuery) => {
        setLoading(true);
        try {
            setLoads(await loadPlanLoadRows(query.orgId, query.workPlace, query.orderCode));
        } catch (error) {
            void message.error(ErrorMessage(error, t('数据加载失败')));
        } finally {
            setLoading(false);
            settleQuery();
        }
    }, [message, settleQuery, t]);

    const runQuery = useCallback(async (query: PlanLoadQuery) => {
        const loaded = loadedContextRef.current;
        const needsFull = !loaded
            || loaded.orgId !== query.orgId
            || loaded.workPlace !== query.workPlace;
        if (needsFull) {
            await loadAll(query);
        } else {
            await loadLoadsOnly(query);
        }
    }, [loadAll, loadLoadsOnly]);

    const applyQuery = useCallback((patch: Partial<PlanLoadQuery>): Promise<void> => (
        new Promise<void>((resolve) => {
            const nextOrgId = patch.orgId ?? orgId;
            const nextWorkPlace = patch.workPlace
                ?? (patch.orgId !== undefined && patch.orgId !== orgId ? '' : workPlace);
            const next: PlanLoadQuery = {
                orgId: nextOrgId,
                workPlace: nextOrgId === ORG_BJ ? nextWorkPlace : '',
                orderCode: patch.orderCode ?? orderCode,
            };
            pendingQueryRef.current = resolve;
            setOrgId(next.orgId);
            setWorkPlace(next.workPlace);
            setOrderCode(next.orderCode);
            void runQuery(next);
            window.setTimeout(() => {
                if (pendingQueryRef.current !== resolve) return;
                pendingQueryRef.current = null;
                resolve();
            }, 15000);
        })
    ), [orgId, workPlace, orderCode, runQuery]);

    useEffect(() => {
        if (orgsLoading || initializedRef.current || orgOptions.length === 0) return;
        initializedRef.current = true;
        const initialOrgId = orgOptions.some((option) => option.value === currentOrg)
            ? currentOrg
            : (orgOptions.find((option) => option.value !== '')?.value ?? '');
        setOrgId(initialOrgId);
        setWorkPlace('');
        void runQuery({orgId: initialOrgId, workPlace: '', orderCode});
    }, [orgsLoading, orgOptions, currentOrg, orderCode, runQuery]);

    const {rows, outsourceKeys} = useMemo(
        () => buildWeavingCapacityRows(loads, machines, standards, showRate),
        [loads, machines, standards, showRate],
    );
    const columns = useMemo(
        () => buildWeavingColumns(machines, showRate, t),
        [machines, showRate, t],
    );
    const cellStyle = useCallback(
        (info: Parameters<typeof weavingCellStyle>[0]) => weavingCellStyle(info, machines, outsourceKeys),
        [machines, outsourceKeys],
    );

    const commandContext = useMemo<WeavingCapacityCommandContext>(() => ({
        message,
        modal,
        tableRef,
        orderCode,
        openOrderSetting: () => setOrderSettingOpen(true),
        openOrderDetail: () => setOrderDetailOpen(true),
    }), [message, modal, orderCode]);
    const commands = useWeavingCapacityCommands(commandContext);

    const bridgeContext = useMemo<WeavingCapacityBridgeContext>(() => ({
        view,
        query: {orgId, workPlace, orderCode},
        orgOptions,
        workPlaceOptions,
        columns,
        commands,
        readTable: () => tableRef.current,
        applyQuery,
    }), [view, orgId, workPlace, orderCode, orgOptions, workPlaceOptions, columns, commands, applyQuery]);
    const bridge = useMemo(() => createWeavingCapacityBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    /**
     * 周明细沿用旧客户端：直接传 planOrgID（可能是空串 = 全部），
     * 空串与当前组织不一致时弹窗内不允许完成 / 删除。
     * 订单设置则按旧客户端回退：planOrgID 为空时用当前系统组织。
     */
    const detailPlanOrgId = loadedContext?.orgId ?? orgId;
    const settingPlanOrgId = detailPlanOrgId || currentOrg;
    const loadedWorkPlace = loadedContext?.workPlace ?? workPlace;

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
            <Form
                className="page-search"
                layout="inline"
                style={{marginTop: 10, marginBottom: 8}}
                onFinish={() => {
                    void applyQuery({orgId, workPlace, orderCode});
                }}
            >
                <Form.Item label={t('组织')}>
                    <Select
                        style={{width: 150}}
                        loading={orgsLoading}
                        value={orgId}
                        options={orgOptions}
                        onChange={(value: string) => {
                            setOrgId(value);
                            setWorkPlace('');
                        }}
                    />
                </Form.Item>
                {orgId === ORG_BJ ? (
                    <Form.Item label={t('产地')}>
                        <Select
                            style={{width: 110}}
                            value={workPlace}
                            options={workPlaceOptions}
                            onChange={setWorkPlace}
                        />
                    </Form.Item>
                ) : null}
                <Form.Item label={t('订单号')}>
                    <OrderCodeSelect
                        value={orderCode}
                        onChange={setOrderCode}
                        placeholder={t('订单号')}
                        style={{width: 190}}
                    />
                </Form.Item>
                <Form.Item label={t('显示模式')}>
                    <Segmented
                        value={showRate ? 'rate' : 'hours'}
                        options={[
                            {value: 'hours', label: t('工时')},
                            {value: 'rate', label: t('比率')},
                        ]}
                        onChange={(value) => setShowRate(value === 'rate')}
                    />
                </Form.Item>
                <Form.Item>
                    <Button type="primary" htmlType="submit" icon={<SearchOutlined/>}>
                        {t('查询')}
                    </Button>
                </Form.Item>
            </Form>
            <FilterTable
                ref={tableRef}
                columns={columns}
                records={rows}
                rowKey="_rowKey"
                loading={loading}
                showPagination={false}
                exportName={t('织造产能负荷')}
                cellStyle={cellStyle}
                onCellDblClick={(info) => {
                    const fieldName = info.field ?? '';
                    if (!/(Y|Z|A)$/.test(fieldName) || !info.record) return;
                    const year = toNumberOrZero(info.record.Year);
                    const weekNum = toNumberOrZero(info.record.WeekNum);
                    if (!year || !weekNum) return;
                    const machine = machines.find((item) => item.Group === fieldName.slice(0, -1));
                    setWeekDetail({fieldName, machineType: machine?.RawGroup, year, weekNum});
                    setWeekDetailOpen(true);
                }}
                emptyTip={t('暂无产能数据')}
            />

            <PlanLoadOrderSettingModal
                open={orderSettingOpen}
                view={view}
                planOrgId={settingPlanOrgId}
                currentOrgId={currentOrg}
                onClose={() => setOrderSettingOpen(false)}
            />
            <PlanLoadOrderDetailModal
                open={orderDetailOpen}
                view={view}
                projectCode={orderCode.trim()}
                currentOrgId={settingPlanOrgId}
                onClose={() => setOrderDetailOpen(false)}
            />
            <PlanLoadDetailModal
                open={weekDetailOpen}
                view={view}
                planOrgId={detailPlanOrgId}
                currentOrgId={currentOrg}
                orderCode={orderCode}
                fieldName={weekDetail?.fieldName ?? ''}
                machineType={weekDetail?.machineType}
                year={weekDetail?.year ?? 0}
                weekNum={weekDetail?.weekNum ?? 0}
                workPlace={loadedWorkPlace}
                onClose={() => setWeekDetailOpen(false)}
            />
        </div>
    );
};

export default WeavingCapacityPage;
