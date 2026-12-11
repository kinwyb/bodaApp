import React, {useMemo} from 'react';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {QuotationDetailPage} from '../costQuotation/detail/QuotationDetailPage';
import {QuotationListPage} from '../costQuotation/QuotationListPage';
import type {QuotationViewParams} from '../costQuotation/types';
import {useQuotationList} from '../costQuotation/useQuotationList';
import {createFinanceQuotationBridge} from './bridged';
import {buildFinanceColumns} from './columns';

/** 列定义只建一次：查询/翻页时不必重新拼列 */
const COLUMNS = buildFinanceColumns();

/** 财务报价列表：状态在 `useQuotationList`、桥在本文件注册 */
const FinanceQuotationList: React.FC<ViewPageProps> = ({view, trail}) => {
    const list = useQuotationList('finance', view, COLUMNS);
    const bridge = useMemo(
        () => createFinanceQuotationBridge(() => list.bridgeContext),
        [list.bridgeContext],
    );
    useUIBridgeHost(view, bridge);
    return (
        <QuotationListPage
            mode="finance"
            view={view}
            trail={trail}
            columns={COLUMNS}
            state={list}
        />
    );
};

/**
 * V0386_V0387_V0428 PLM 打样管理 > 财务报价。
 *
 * 迁自旧站 `#/dayang/financeQuotation`（列表）与 `financeQuotationDetail/:CostID/:type`（详情）。
 * 详情与销售报价（V0427）共用同一份实现（`../costQuotation/detail`），
 * 差别只有接口基路径、没有「提交/收回」按钮，以及列表按钮叫「驳回」。
 */
const FinanceQuotationPage: React.FC<ViewPageProps> = (props) => {
    const params = props.params as QuotationViewParams | undefined;
    return params?.costID
        ? <QuotationDetailPage mode="finance" {...props}/>
        : <FinanceQuotationList {...props}/>;
};

export default FinanceQuotationPage;
