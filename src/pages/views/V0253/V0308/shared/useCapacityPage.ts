import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App} from 'antd';
import type {FilterTableApi, GridTableCellInfo, RowCellMergeHook} from '@/components/grid-table';
import {loginApi, type UserOrg} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import type {ViewPageProps} from '@/pages/types';
import {
    buildCapacityMachineGroups,
    buildCapacityResult,
    type CapacityBuildOptions,
    type CapacityGroupChange,
    type CapacityLoadConfig,
    type CapacityMachineGroup,
    type CapacityRawLoad,
    type CapacityStandard,
    type CapacityWorkPlaceFilter,
    loadCapacityChanges,
    loadCapacityLoads,
    loadCapacityMachines,
    loadCapacityStandard,
} from '@/services/planLoadCapacity';
import {useAuth} from '@/store/auth-context';
import {useServiceOrg} from '@/store/service-org';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';
import {buildCapacityColumns, capacityCellStyle, type CapacityColumnOptions} from './capacityColumns';
import {ORG_BJ, ORG_VN} from "@/store/orgs.ts";

export type CapacityOption = { value: string; label: string };

export type CapacityPageAdapter = {
    config: Omit<CapacityLoadConfig, 'orgId' | 'workPlace'>;
    buildOptions: CapacityBuildOptions;
    columnOptions: CapacityColumnOptions;
    showOrgSelect: boolean;
    orgIds?: string[];
    includeAllOrg?: boolean;
    workPlaceLabel: string;
    workPlaceOptions: (orgId: string) => CapacityOption[];
    workPlaceVisible: (orgId: string) => boolean;
    toWorkPlaceFilter: (workPlace: string) => CapacityWorkPlaceFilter;
};

export type CapacityLoadedContext = { orgId: string; workPlace: string };

export type CapacityWeekDetailTarget = {
    fieldName: string;
    machineType?: string;
    year: number;
    weekNum: number;
};

type CapacityData = {
    machines: CapacityMachineGroup[];
    standards: CapacityStandard;
    changes: CapacityGroupChange[];
    loads: CapacityRawLoad[];
};

const EMPTY_DATA: CapacityData = {
    machines: [],
    standards: {},
    changes: [],
    loads: [],
};

export function useCapacityPage(
    view: string,
    trail: ViewPageProps['trail'],
    params: ViewPageProps['params'],
    adapter: CapacityPageAdapter,
) {
    const {message} = App.useApp();
    const {t} = usePageI18n(view);
    const serviceOrg = useServiceOrg();
    const {userInfo} = useAuth();
    const currentOrg = serviceOrg || userInfo?.OrgID || '';

    const [userOrgs, setUserOrgs] = useState<UserOrg[]>([]);
    const [orgsLoading, setOrgsLoading] = useState(adapter.showOrgSelect);
    const [orgId, setOrgId] = useState('');
    const [workPlace, setWorkPlace] = useState('');
    const [orderCode, setOrderCode] = useState(() => (
        typeof params?.orderCode === 'string' ? params.orderCode : ''
    ));
    const [showRate, setShowRate] = useState(false);
    const tableRef = useRef<FilterTableApi | null>(null);
    const [data, setData] = useState<CapacityData>(EMPTY_DATA);
    const [loadedContext, setLoadedContext] = useState<CapacityLoadedContext | null>(null);
    const [loading, setLoading] = useState(false);

    const loadedContextRef = useRef<CapacityLoadedContext | null>(null);
    const initializedRef = useRef(false);
    const pendingQueryRef = useRef<(() => void) | null>(null);
    const loadedAtRef = useRef<number | undefined>(undefined);

    const settleQuery = useCallback(() => {
        const settle = pendingQueryRef.current;
        pendingQueryRef.current = null;
        settle?.();
    }, []);

    useEffect(() => {
        if (!adapter.showOrgSelect) {
            setOrgsLoading(false);
            return;
        }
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
    }, [adapter.showOrgSelect, message, t]);

    const orgOptions = useMemo<CapacityOption[]>(() => {
        if (!adapter.showOrgSelect) return [];
        const ids = adapter.orgIds ?? [ORG_BJ, ORG_VN];
        const available = ids
            .map((id) => userOrgs.find((org) => org.OrgID === id))
            .filter((org): org is UserOrg => Boolean(org));
        const options = available.map((org) => ({
            value: toStringOrEmpty(org.OrgID),
            label: toStringOrEmpty(org.OrgName) || toStringOrEmpty(org.OrgID),
        }));
        if (adapter.includeAllOrg && available.length === ids.length) {
            options.unshift({value: '', label: t('全部')});
        }
        return options;
    }, [adapter.includeAllOrg, adapter.orgIds, adapter.showOrgSelect, userOrgs, t]);

    const workPlaceOptions = useMemo(
        () => adapter.workPlaceOptions(orgId),
        [adapter, orgId],
    );
    const workPlaceVisible = adapter.workPlaceVisible(orgId);

    const loadAll = useCallback(async (query: { orgId: string; workPlace: string; orderCode: string }) => {
        setLoading(true);
        try {
            const config: CapacityLoadConfig = {
                ...adapter.config,
                orgId: query.orgId,
                workPlace: adapter.toWorkPlaceFilter(query.workPlace),
            };
            const [machineRows, standards, changes, loads] = await Promise.all([
                loadCapacityMachines(config),
                loadCapacityStandard(config),
                loadCapacityChanges(config),
                loadCapacityLoads(config, query.orderCode),
            ]);
            setData({
                machines: buildCapacityMachineGroups(machineRows, config.source),
                standards,
                changes,
                loads,
            });
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            const next = {orgId: query.orgId, workPlace: query.workPlace};
            loadedContextRef.current = next;
            setLoadedContext(next);
        } catch (error) {
            void message.error(ErrorMessage(error, t('数据加载失败')));
        } finally {
            setLoading(false);
            settleQuery();
        }
    }, [adapter, message, settleQuery, t]);

    const loadLoadsOnly = useCallback(async (query: { orgId: string; workPlace: string; orderCode: string }) => {
        setLoading(true);
        try {
            const config: CapacityLoadConfig = {
                ...adapter.config,
                orgId: query.orgId,
                workPlace: adapter.toWorkPlaceFilter(query.workPlace),
            };
            const loads = await loadCapacityLoads(config, query.orderCode);
            setData((current) => ({...current, loads}));
            loadedAtRef.current = Date.now();
        } catch (error) {
            void message.error(ErrorMessage(error, t('数据加载失败')));
        } finally {
            setLoading(false);
            settleQuery();
        }
    }, [adapter, message, settleQuery, t]);

    const runQuery = useCallback(async (query: { orgId: string; workPlace: string; orderCode: string }) => {
        const loaded = loadedContextRef.current;
        const needsFull = !loaded
            || loaded.orgId !== query.orgId
            || loaded.workPlace !== query.workPlace;
        if (needsFull) await loadAll(query);
        else await loadLoadsOnly(query);
    }, [loadAll, loadLoadsOnly]);

    const applyQuery = useCallback((patch: Partial<{
        orgId: string;
        workPlace: string;
        orderCode: string
    }>): Promise<void> => (
        new Promise<void>((resolve) => {
            const nextOrgId = patch.orgId ?? orgId;
            const defaultWorkPlace = adapter.workPlaceOptions(nextOrgId)[0]?.value ?? '';
            const nextWorkPlace = patch.workPlace
                ?? (patch.orgId !== undefined && patch.orgId !== orgId ? defaultWorkPlace : workPlace);
            const next = {
                orgId: nextOrgId,
                workPlace: nextWorkPlace,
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
    ), [adapter, orgId, workPlace, orderCode, runQuery]);

    useEffect(() => {
        if (initializedRef.current) return;
        if (adapter.showOrgSelect && (orgsLoading || orgOptions.length === 0)) return;
        initializedRef.current = true;
        const initialOrgId = adapter.showOrgSelect
            ? (orgOptions.some((option) => option.value === currentOrg)
                ? currentOrg
                : (orgOptions.find((option) => option.value !== '')?.value ?? ''))
            : currentOrg;
        const initialWorkPlace = adapter.workPlaceOptions(initialOrgId)[0]?.value ?? '';
        setOrgId(initialOrgId);
        setWorkPlace(initialWorkPlace);
        void runQuery({orgId: initialOrgId, workPlace: initialWorkPlace, orderCode});
    }, [adapter, currentOrg, orgOptions, orgsLoading, orderCode, runQuery]);

    const result = useMemo(
        () => buildCapacityResult(
            data.loads,
            data.machines,
            data.standards,
            data.changes,
            showRate,
            adapter.buildOptions,
        ),
        [adapter.buildOptions, data, showRate],
    );

    const columns = useMemo(
        () => buildCapacityColumns(data.machines, showRate, t, {
            ...adapter.columnOptions,
            actualCapacityHeaders: result.actualCapacityHeaders,
        }),
        [adapter.columnOptions, data.machines, result.actualCapacityHeaders, showRate, t],
    );

    const cellStyle = useCallback(
        (info: Parameters<typeof capacityCellStyle>[0]) => (
            capacityCellStyle(info, data.machines, result.outsourceKeys)
        ),
        [data.machines, result.outsourceKeys],
    );

    const mergeRowCells = useCallback<RowCellMergeHook>(({record}) => {
        const actual = record.ActualCapacity;
        if (!record.IsActualCapacity || !actual || typeof actual !== 'object') return undefined;
        const values = actual as Record<string, unknown>;
        return [
            {fields: ['WeekName', 'WeekStartDate', 'WeekEndDate']},
            ...data.machines
                .filter((machine) => values[machine.Group] !== undefined)
                .map((machine) => ({
                    fields: ['Z', 'Y', 'A', 'R', 'L'].map((suffix) => `${machine.Group}${suffix}`),
                })),
        ];
    }, [data.machines]);

    const changeOrg = useCallback((value: string) => {
        setOrgId(value);
        setWorkPlace(adapter.workPlaceOptions(value)[0]?.value ?? '');
    }, [adapter]);

    return {
        view,
        trail,
        t,
        currentOrg,
        orgsLoading,
        orgOptions,
        orgId,
        workPlace,
        workPlaceLabel: adapter.workPlaceLabel,
        workPlaceOptions,
        workPlaceVisible,
        orderCode,
        showRate,
        loading,
        tableRef,
        rows: result.rows,
        columns,
        cellStyle,
        mergeRowCells,
        data,
        loadedContext,
        orgHint: orgOptions,
        setOrgId: changeOrg,
        setWorkPlace,
        setOrderCode,
        setShowRate,
        applyQuery,
        loadedAt: () => loadedAtRef.current,
        runQuery,
        toWeekTarget: (info: GridTableCellInfo): CapacityWeekDetailTarget | null => {
            const fieldName = info.field ?? '';
            if (!/(Y|Z|A)$/.test(fieldName) || !info.record) return null;
            const year = toNumberOrZero(info.record.Year);
            const weekNum = toNumberOrZero(info.record.WeekNum);
            if (!year || !weekNum || info.record.IsActualCapacity) return null;
            const machine = data.machines.find((item) => item.Group === fieldName.slice(0, -1));
            return {fieldName, machineType: machine?.RawGroup, year, weekNum};
        },
    };
}
