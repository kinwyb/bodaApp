/**
 * V0253_V0308_V0320 产能负荷（一级计划）> 织造(委外)。
 * 与 V0309/V0312 共用公共产能页；本页只声明“只统计外发”的取数参数和只读弹窗。
 */
import React, {useCallback, useMemo, useState} from 'react';
import {App} from 'antd';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import type {CapacityPageAdapter, CapacityWeekDetailTarget} from '../shared/useCapacityPage';
import {useCapacityPage} from '../shared/useCapacityPage';
import {CapacityPageLayout} from '../shared/CapacityPageLayout';
import type {CapacityBridgeContext} from '../shared/capacityBridge';
import {createKnitOutBridge, KNIT_OUT_GUIDE} from './bridged';
import {useWeavingOutCommands, type WeavingOutCommandContext} from './command';
import {PlanLoadDetailModal} from '../V0309/models/PlanLoadDetailModal';
import {PlanLoadOrderDetailModal} from '../V0309/models/PlanLoadOrderDetailModal';
import {usePageTitle} from "@/store/tab-title-context.ts";

const KnitOutCapacityPage: React.FC<ViewPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const [orderDetailOpen, setOrderDetailOpen] = useState(false);
    const [weekDetailOpen, setWeekDetailOpen] = useState(false);
    const [weekDetail, setWeekDetail] = useState<CapacityWeekDetailTarget | null>(null);

    const adapter = useMemo<CapacityPageAdapter>(() => ({
        config: {
            source: 'knit',
            planType: 1,
            machineIsWW: 1,
            standardMode: 'json',
            loadMode: 'outsource-only',
            loadChanges: true,
        },
        buildOptions: {
            outsourceMode: 'only-outsourced',
            carryMode: 'sum',
            divideErrorSecond: false,
            sortWeeks: false,
            includeActualCapacity: true,
            actualCapacityMode: 'knit',
        },
        columnOptions: {groupTitle: '机型', captionMode: 'knit'},
        showOrgSelect: false,
        workPlaceLabel: '产地',
        workPlaceOptions: () => [],
        workPlaceVisible: () => false,
        toWorkPlaceFilter: () => ({kind: 'isWW', value: 1}),
    }), []);

    const page = useCapacityPage(view, trail, params, adapter);

    const commandContext = useMemo<WeavingOutCommandContext>(() => ({
        message,
        modal,
        tableRef: page.tableRef,
        orderCode: page.orderCode,
        openOrderDetail: () => setOrderDetailOpen(true),
    }), [message, modal, page.tableRef, page.orderCode]);
    const commands = useWeavingOutCommands(commandContext);

    const applyBridgeQuery = useCallback(
        (patch: { orgId?: string; workPlace?: string; orderCode?: string }) => page.applyQuery(patch),
        [page],
    );

    const bridgeContext = useMemo<CapacityBridgeContext>(() => ({
        view,
        title: '织造(委外)产能',
        query: {orgId: page.orgId, workPlace: '', orderCode: page.orderCode},
        queryFields: [
            {id: 'orderCode', label: '订单号', type: 'text', value: page.orderCode, hint: '留空表示全部外发订单'},
        ],
        queryParams: [{name: 'orderCode', type: 'text', hint: '订单号；空串表示全部'}],
        columns: page.columns,
        commands,
        readTable: () => page.tableRef.current,
        applyQuery: applyBridgeQuery,
        guide: KNIT_OUT_GUIDE,
        loadedAt: () => page.loadedAt(),
    }), [view, page, commands, applyBridgeQuery]);
    const bridge = useMemo(() => createKnitOutBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    usePageTitle('织造(委外)产能负荷');

    return (
        <CapacityPageLayout
            view={view}
            trail={trail}
            t={page.t}
            loading={page.loading}
            orgsLoading={page.orgsLoading}
            showOrgSelect={false}
            orgOptions={[]}
            orgId={page.orgId}
            onOrgChange={page.setOrgId}
            workPlaceVisible={false}
            workPlaceLabel={page.workPlaceLabel}
            workPlace=""
            workPlaceOptions={[]}
            onWorkPlaceChange={page.setWorkPlace}
            orderCode={page.orderCode}
            onOrderCodeChange={page.setOrderCode}
            showRate={page.showRate}
            onShowRateChange={page.setShowRate}
            onQuery={() => {
                void page.applyQuery({orderCode: page.orderCode});
            }}
            commands={commands}
            tableRef={page.tableRef}
            columns={page.columns}
            rows={page.rows}
            exportName={page.t('织造(委外)产能负荷')}
            emptyTip={page.t('暂无委外产能数据')}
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
                    <PlanLoadOrderDetailModal
                        open={orderDetailOpen}
                        view={view}
                        projectCode={page.orderCode.trim()}
                        currentOrgId={page.currentOrg}
                        onClose={() => setOrderDetailOpen(false)}
                    />
                    <PlanLoadDetailModal
                        open={weekDetailOpen}
                        view={view}
                        planOrgId={page.currentOrg}
                        currentOrgId={page.currentOrg}
                        orderCode={page.orderCode}
                        fieldName={weekDetail?.fieldName ?? ''}
                        machineType={weekDetail?.machineType}
                        readOnly
                        onlyOut
                        year={weekDetail?.year ?? 0}
                        weekNum={weekDetail?.weekNum ?? 0}
                        workPlace=""
                        onClose={() => setWeekDetailOpen(false)}
                    />
                </>
            )}
        />
    );
};

export default KnitOutCapacityPage;
