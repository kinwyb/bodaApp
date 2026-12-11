import React, {useMemo} from 'react';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {QuotationDetailPage} from '../costQuotation/detail/QuotationDetailPage';
import {QuotationListPage} from '../costQuotation/QuotationListPage';
import type {QuotationViewParams} from '../costQuotation/types';
import {useQuotationList} from '../costQuotation/useQuotationList';
import {createSalesQuotationBridge} from './bridged';
import {buildSaleColumns} from './columns';

/** 列定义只建一次：查询/翻页时不必重新拼列 */
const COLUMNS = buildSaleColumns();

/**
 * 销售报价列表：状态在 `useQuotationList`、桥在本文件注册。
 *
 * 宿主必须装在页面目录里 —— 工作台按「目录下有 bridged.ts 且 index.tsx 调了
 * useUIBridgeHost」判断这一页接没接桥。
 */
const SalesQuotationList: React.FC<ViewPageProps> = ({view, trail}) => {
    const list = useQuotationList('sale', view, COLUMNS);
    const bridge = useMemo(
        () => createSalesQuotationBridge(() => list.bridgeContext),
        [list.bridgeContext],
    );
    useUIBridgeHost(view, bridge);
    return (
        <QuotationListPage
            mode="sale"
            view={view}
            trail={trail}
            columns={COLUMNS}
            showStatusFilters
            state={list}
        />
    );
};

/**
 * V0386_V0387_V0427 PLM 打样管理 > 销售报价。
 *
 * 迁自旧站 `#/dayang/salesQuotation`（列表）与 `salesQuotationDetail/:CostID/:type`（详情）。
 * 双击行新开一个详情页签：View = `V0386_V0387_V0427_<报价ID>`，
 * `registry.resolveViewPath` 会解析回本目录，所以列表 / 详情是两个独立页面实例。
 *
 * 详情与「财务报价」（V0428）共用同一份实现，只有 `mode` 不同。
 */
const SalesQuotationPage: React.FC<ViewPageProps> = (props) => {
    const params = props.params as QuotationViewParams | undefined;
    return params?.costID
        ? <QuotationDetailPage mode="sale" {...props}/>
        : <SalesQuotationList {...props}/>;
};

export default SalesQuotationPage;
