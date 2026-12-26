/**
 * V0253_V0308_V0312 产能负荷（一级计划）> 缝制。
 * 与 V0309/V0320 共用公共产能页；额外支持「实际产能」行和缝制分类。
 */
import React, {useCallback, useMemo, useState} from 'react';
import {App} from 'antd';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import type {CapacityPageAdapter, CapacityWeekDetailTarget} from '../shared/useCapacityPage';
import {useCapacityPage} from '../shared/useCapacityPage';
import {CapacityPageLayout} from '../shared/CapacityPageLayout';
import type {CapacityBridgeContext} from '../shared/capacityBridge';
import {type SewingCapacityCommandContext, useSewingCapacityCommands} from './command';
import {createSewingCapacityBridge, SEWING_GUIDE} from './bridged';
import {PlanLoadSewOrderDetailModal} from './models/PlanLoadSewOrderDetailModal';
import {PlanLoadSewOrderSettingModal} from './models/PlanLoadSewOrderSettingModal';
import {PlanLoadSewWeekDetailModal} from './models/PlanLoadSewWeekDetailModal';
import {usePageTitle} from "@/store/tab-title-context.ts";
import {ORG_BJ} from "@/store/orgs.ts";

const SewCapacityPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const [orderSettingOpen, setOrderSettingOpen] = useState(false);
    const [orderDetailOpen, setOrderDetailOpen] = useState(false);
    const [weekDetailOpen, setWeekDetailOpen] = useState(false);
    const [weekDetail, setWeekDetail] = useState<CapacityWeekDetailTarget | null>(null);

    const adapter = useMemo<CapacityPageAdapter>(() => ({
        config: {
            source: 'sew',
            planType: 3,
            standardMode: 'json',
            loadMode: 'normal',
            loadChanges: true,
        },
        buildOptions: {
            outsourceMode: 'none',
            carryMode: 'sum',
            divideErrorSecond: true,
            sortWeeks: true,
            includeActualCapacity: true,
            actualCapacityMode: 'sew',
        },
        columnOptions: {groupTitle: '缝制分类', captionMode: 'sew'},
        showOrgSelect: true,
        includeAllOrg: false,
        workPlaceLabel: '工厂',
        workPlaceOptions: (orgId) => orgId === ORG_BJ
            ? [
                {value: '', label: '全部'},
                {value: '棒杰', label: '棒杰'},
                {value: '姗娥', label: '姗娥'},
                {value: '内销', label: '内销'},
                {value: '预生产', label: '预生产'},
            ]
            : [{value: '', label: '全部'}],
        workPlaceVisible: (orgId) => orgId === ORG_BJ,
        toWorkPlaceFilter: (value) => {
            if (value === '预生产') return {kind: 'isWW', value: 1};
            if (value) return {kind: 'tag', value};
            return {kind: 'none'};
        },
    }), []);

    const page = useCapacityPage(view, trail, params, adapter);
    const detailOrgId = page.loadedContext?.orgId ?? page.orgId;

    const commandContext = useMemo<SewingCapacityCommandContext>(() => ({
        message,
        modal,
        tableRef: page.tableRef,
        orderCode: page.orderCode,
        openOrderSetting: () => setOrderSettingOpen(true),
        openOrderDetail: () => setOrderDetailOpen(true),
    }), [message, modal, page.tableRef, page.orderCode]);
    const commands = useSewingCapacityCommands(commandContext);

    const applyBridgeQuery = useCallback(async (patch: { orgId?: string; workPlace?: string; orderCode?: string }) => {
        if (patch.orgId !== undefined && !page.orgOptions.some((option) => option.value === patch.orgId)) {
            throw new Error(`组织必须是候选之一：${page.orgOptions.map((option) => `${option.value}=${option.label}`).join('、')}`);
        }
        if (patch.workPlace !== undefined) {
            const options = adapter.workPlaceOptions(patch.orgId ?? page.orgId);
            if (!options.some((option) => option.value === patch.workPlace)) {
                throw new Error(`工厂必须是候选之一：${options.map((option) => option.label).join('、')}`);
            }
        }
        await page.applyQuery(patch);
    }, [adapter, page]);

    const bridgeContext = useMemo<CapacityBridgeContext>(() => ({
        view,
        title: '缝制产能',
        query: {orgId: page.orgId, workPlace: page.workPlace, orderCode: page.orderCode},
        queryFields: [
            {
                id: 'orgId',
                label: '组织',
                type: 'select' as const,
                value: page.orgId,
                options: page.orgOptions.map((option) => option.value),
                hint: `组织 ID；候选：${page.orgOptions.map((option) => `${option.value}=${option.label}`).join('、')}`,
            },
            ...(page.workPlaceVisible ? [{
                id: 'workPlace',
                label: '工厂',
                type: 'select' as const,
                value: page.workPlace,
                options: page.workPlaceOptions.map((option) => option.value),
                hint: '棒杰 / 姗娥 / 内销 / 预生产',
            }] : []),
            {id: 'orderCode', label: '订单号', type: 'text', value: page.orderCode, hint: '留空表示全部订单'},
        ],
        queryParams: [
            {name: 'orgId', type: 'text' as const, hint: '组织 ID；不传表示不变'},
            ...(page.workPlaceVisible
                ? [{name: 'workPlace', type: 'text' as const, hint: '棒杰 / 姗娥 / 内销 / 预生产；空串表示全部'}]
                : []),
            {name: 'orderCode', type: 'text', hint: '订单号；空串表示全部'},
        ],
        columns: page.columns,
        commands,
        readTable: () => page.tableRef.current,
        applyQuery: applyBridgeQuery,
        guide: SEWING_GUIDE,
        loadedAt: () => page.loadedAt(),
    }), [view, page, commands, applyBridgeQuery]);
    const bridge = useMemo(() => createSewingCapacityBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    usePageTitle('缝制产能负荷');

    return (
        <CapacityPageLayout
            view={view}
            trail={trail}
            t={page.t}
            loading={page.loading}
            orgsLoading={page.orgsLoading}
            showOrgSelect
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
            exportName={page.t('缝制产能负荷')}
            emptyTip={page.t('暂无缝制产能数据')}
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
                    <PlanLoadSewOrderSettingModal
                        open={orderSettingOpen}
                        view={view}
                        planOrgId={detailOrgId}
                        currentOrgId={page.currentOrg}
                        onClose={() => setOrderSettingOpen(false)}
                    />
                    <PlanLoadSewOrderDetailModal
                        open={orderDetailOpen}
                        view={view}
                        projectCode={page.orderCode.trim()}
                        currentOrgId={detailOrgId}
                        onClose={() => setOrderDetailOpen(false)}
                    />
                    <PlanLoadSewWeekDetailModal
                        open={weekDetailOpen}
                        view={view}
                        orgId={detailOrgId}
                        workPlace={page.workPlace}
                        orderCode={page.orderCode}
                        fieldName={weekDetail?.fieldName ?? ''}
                        machineType={weekDetail?.machineType}
                        year={weekDetail?.year ?? 0}
                        weekNum={weekDetail?.weekNum ?? 0}
                        onClose={() => setWeekDetailOpen(false)}
                    />
                </>
            )}
        />
    );
};

export default SewCapacityPage;
