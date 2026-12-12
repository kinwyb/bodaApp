import type {UIGuide} from '@/pages/agent/protocol';
import type {UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createQuotationListBridge, type QuotationListBridgeContext} from '../costQuotation/listBridge';

/**
 * 财务报价列表的界面桥声明（本文件同时是「本页已接桥」的标记）。
 *
 * 实现放在 `../costQuotation/listBridge.ts`（与销售报价共用），这里只给本页的说明文字。
 */
export type {QuotationListBridgeContext} from '../costQuotation/listBridge';

export const GUIDE: UIGuide = {
    summary: 'PLM财务报价：按创建日期、款号、订单号查财务报价单，双击进详情看/改各段成本与经营费用，可审核、驳回，命令条可导出总结 Excel',
    steps: [
        '查询用 query.set：日期给 YYYY-MM-DD，款号 / 订单号是文本；财务报价没有提交/审核筛选',
        '列表行用 data.page 按屏幕行号取；要操作某一行先 data.select 传 rowId（或 detail.open 直接传 rowId）',
        '双击行或 detail.open 打开详情页签；详情默认只读，点命令条「编辑」才能改',
        '财务报价由销售报价生成，界面没有新建入口，也没有「提交/收回」这一步',
        '列表上的「驳回」就是删除这张财务报价，会弹确认框',
    ],
    cautions: [
        '驳回不可恢复',
        '经营费用的比例改了要保存才生效；费用合计是按上一行滚动的计算结果',
    ],
};

/** 本页的桥：实现与销售报价共用，这里只补本页的说明 */
export function createFinanceQuotationBridge(getContext: () => QuotationListBridgeContext): UIBridgeHost {
    const {snapshot, handlers, ready, events, approval} = createQuotationListBridge(getContext, GUIDE);
    return {snapshot, handlers, ready, events, approval};
}
