import type {UIGuide} from '@/pages/agent/protocol';
import type {UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createQuotationListBridge, type QuotationListBridgeContext} from '../costQuotation/listBridge';

/**
 * 销售报价列表的界面桥声明（本文件同时是「本页已接桥」的标记）。
 *
 * 实现放在 `../costQuotation/listBridge.ts`（与财务报价共用），这里只给本页的说明文字。
 */
export type {QuotationListBridgeContext} from '../costQuotation/listBridge';

export const GUIDE: UIGuide = {
    summary: 'PLM销售报价：按创建日期、款号、订单号、提交/审核状态查报价单，双击进详情编辑各段成本，可自制/复制/删除报价，命令条可导出总结 Excel',
    steps: [
        '查询用 query.set：日期给 YYYY-MM-DD；「提交 / 审核」筛选项给 true / false，空表示全部',
        '列表行用 data.page 按屏幕行号取；要操作某一行先 data.select 传 rowId（或 detail.open 直接传 rowId）',
        '双击行或 detail.open 打开详情页签；详情默认只读，点命令条「编辑」才能改成本明细',
        '新建有两路：create.open 传 kind=custom（自制报价，空白单）或 copy（复制当前选中单，明细一起带过来）；' +
            '打开后用 form.setMany 填字段、style.lookup 按款号带出资料，form.submit 保存',
        '删除前会弹确认框；已提交的报价不能删',
    ],
    cautions: [
        '删除不可恢复；已提交（IsCheck）的报价要先在详情里收回提交',
        '复制报价会连明细一起复制，新单主键由后端重新分配',
    ],
};

/** 本页的桥：实现与财务报价共用，这里只补本页的说明 */
export function createSalesQuotationBridge(getContext: () => QuotationListBridgeContext): UIBridgeHost {
    const {snapshot, handlers, ready, events, approval} = createQuotationListBridge(getContext, GUIDE);
    return {snapshot, handlers, ready, events, approval};
}
