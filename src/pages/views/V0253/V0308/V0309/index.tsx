/**
 * V0253_V0308_V0309 产能负荷（一级计划）> 织造。
 *
 * 与 V0320（织造委外）、V0312（缝制）共用 CapacityPageLayout / useCapacityPage /
 * createCapacityBridge；本页只声明织造的参数、命令和弹窗。
 */
import React, {useCallback, useMemo, useState} from 'react';
import {App} from 'antd';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import type {PlanLoadQuery} from '@/services/planLoad';
import type {CapacityPageAdapter, CapacityWeekDetailTarget} from '../shared/useCapacityPage';
import {useCapacityPage} from '../shared/useCapacityPage';
import {CapacityPageLayout} from '../shared/CapacityPageLayout';
import type {CapacityBridgeContext} from '../shared/capacityBridge';
import {createWeavingCapacityBridge, WEAVING_GUIDE} from './bridged';
import {useWeavingCapacityCommands, type WeavingCapacityCommandContext} from './command';
import {PlanLoadDetailModal} from './models/PlanLoadDetailModal';
import {PlanLoadOrderDetailModal} from './models/PlanLoadOrderDetailModal';
import {PlanLoadOrderSettingModal} from './models/PlanLoadOrderSettingModal';
import {usePageTitle} from "@/store/tab-title-context.ts";
import {ORG_BJ} from "@/store/orgs.ts";

const KnitCapacityPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const [orderSettingOpen, setOrderSettingOpen] = useState(false);
    const [orderDetailOpen, setOrderDetailOpen] = useState(false);
    const [weekDetailOpen, setWeekDetailOpen] = useState(false);
    const [weekDetail, setWeekDetail] = useState<CapacityWeekDetailTarget | null>(null);

    const adapter = useMemo<CapacityPageAdapter>(() => ({
        config: {
            source: 'knit',
            planType: 1,
            machineIsWW: 0,
            standardMode: 'form',
            loadMode: 'normal',
            loadChanges: true,
        },
        buildOptions: {
            outsourceMode: 'highlight',
            carryMode: 'suppress',
            divideErrorSecond: true,
            sortWeeks: false,
            includeActualCapacity: true,
            actualCapacityMode: 'knit',
        },
        columnOptions: {groupTitle: '机型', captionMode: 'knit'},
        showOrgSelect: true,
        includeAllOrg: true,
        workPlaceLabel: '产地',
        workPlaceOptions: (orgId) => orgId === ORG_BJ
            ? [
                {value: '', label: '全部'},
                {value: '棒杰', label: '棒杰'},
                {value: '姗娥', label: '姗娥'},
            ]
            : [{value: '', label: '全部'}],
        workPlaceVisible: (orgId) => orgId === ORG_BJ,
        toWorkPlaceFilter: (value) => value ? {kind: 'tag', value} : {kind: 'none'},
    }), []);

    const page = useCapacityPage(view, trail, params, adapter);
    const detailPlanOrgId = page.loadedContext?.orgId ?? page.orgId;
    const settingPlanOrgId = detailPlanOrgId || page.currentOrg;
    const loadedWorkPlace = page.loadedContext?.workPlace ?? page.workPlace;

    const commandContext = useMemo<WeavingCapacityCommandContext>(() => ({
        message,
        modal,
        tableRef: page.tableRef,
        orderCode: page.orderCode,
        openOrderSetting: () => setOrderSettingOpen(true),
        openOrderDetail: () => setOrderDetailOpen(true),
    }), [message, modal, page.tableRef, page.orderCode]);
    const commands = useWeavingCapacityCommands(commandContext);

    const applyBridgeQuery = useCallback(async (patch: Partial<PlanLoadQuery>) => {
        if (patch.orgId !== undefined && !page.orgOptions.some((option) => option.value === patch.orgId)) {
            throw new Error(`组织必须是候选之一：${page.orgOptions.map((option) => `${option.value}=${option.label}`).join('、')}`);
        }
        if (patch.workPlace !== undefined) {
            const nextOrgId = patch.orgId ?? page.orgId;
            const options = adapter.workPlaceOptions(nextOrgId);
            if (!options.some((option) => option.value === patch.workPlace)) {
                throw new Error(`产地必须是候选之一：${options.map((option) => option.label).join('、')}`);
            }
        }
        await page.applyQuery(patch);
    }, [adapter, page]);

    const bridgeContext = useMemo<CapacityBridgeContext>(() => ({
        view,
        title: '织造产能',
        query: {orgId: page.orgId, workPlace: page.workPlace, orderCode: page.orderCode},
        queryFields: [
            {
                id: 'orgId',
                label: '组织',
                type: 'select',
                value: page.orgId,
                options: page.orgOptions.map((option) => option.value),
                hint: `组织 ID；候选：${page.orgOptions.map((option) => `${option.value}=${option.label}`).join('、')}`,
            },
            {
                id: 'workPlace',
                label: '产地',
                type: 'select',
                value: page.workPlace,
                options: page.workPlaceOptions.map((option) => option.value),
                hint: '只有义乌组织会按「棒杰 / 姗娥」拆分产地',
            },
            {id: 'orderCode', label: '订单号', type: 'text', value: page.orderCode, hint: '留空表示全部订单'},
        ],
        queryParams: [
            {name: 'orgId', type: 'text', hint: '组织 ID；不传表示不变'},
            {name: 'workPlace', type: 'text', hint: '棒杰 / 姗娥；义乌以外固定为空'},
            {name: 'orderCode', type: 'text', hint: '订单号；空串表示全部'},
        ],
        columns: page.columns,
        commands,
        readTable: () => page.tableRef.current,
        applyQuery: applyBridgeQuery,
        guide: WEAVING_GUIDE,
        loadedAt: () => page.loadedAt(),
    }), [view, page, commands, applyBridgeQuery]);
    const bridge = useMemo(() => createWeavingCapacityBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    usePageTitle('织造产能负荷');

    return (
        <CapacityPageLayout
            view={view}
            trail={trail}
            t={page.t}
            loading={page.loading}
            orgsLoading={page.orgsLoading}
            showOrgSelect={adapter.showOrgSelect}
            orgOptions={page.orgOptions}
            orgId={page.orgId}
            onOrgChange={page.setOrgId}
            workPlaceVisible={page.workPlaceVisible}
            workPlaceLabel={page.workPlaceLabel}
            workPlace={page.workPlace}
            workPlaceOptions={page.workPlaceOptions}
            onWorkPlaceChange={page.setWorkPlace}
            orderCode={page.orderCode}
            onOrderCodeChange={page.setOrderCode}
            showRate={page.showRate}
            onShowRateChange={page.setShowRate}
            onQuery={() => {
                void applyBridgeQuery({orgId: page.orgId, workPlace: page.workPlace, orderCode: page.orderCode});
            }}
            commands={commands}
            tableRef={page.tableRef}
            columns={page.columns}
            rows={page.rows}
            exportName={page.t('织造产能负荷')}
            emptyTip={page.t('暂无产能数据')}
            cellStyle={page.cellStyle}
            mergeRowCells={page.mergeRowCells}
            onCellDblClick={(info) => {
                const target = page.toWeekTarget(info);
                if (!target) return;
                setWeekDetail(target);
                setWeekDetailOpen(true);
            }}
            dialogs={(
                <>
                    <PlanLoadOrderSettingModal
                        open={orderSettingOpen}
                        view={view}
                        planOrgId={settingPlanOrgId}
                        currentOrgId={page.currentOrg}
                        onClose={() => setOrderSettingOpen(false)}
                    />
                    <PlanLoadOrderDetailModal
                        open={orderDetailOpen}
                        view={view}
                        projectCode={page.orderCode.trim()}
                        currentOrgId={settingPlanOrgId}
                        onClose={() => setOrderDetailOpen(false)}
                    />
                    <PlanLoadDetailModal
                        open={weekDetailOpen}
                        view={view}
                        planOrgId={detailPlanOrgId}
                        currentOrgId={page.currentOrg}
                        orderCode={page.orderCode}
                        fieldName={weekDetail?.fieldName ?? ''}
                        machineType={weekDetail?.machineType}
                        year={weekDetail?.year ?? 0}
                        weekNum={weekDetail?.weekNum ?? 0}
                        workPlace={loadedWorkPlace}
                        onClose={() => setWeekDetailOpen(false)}
                    />
                </>
            )}
        />
    );
};

export default KnitCapacityPage;
