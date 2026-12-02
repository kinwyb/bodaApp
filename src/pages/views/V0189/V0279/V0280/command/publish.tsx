import {ExclamationCircleOutlined, SendOutlined} from '@ant-design/icons';
import {ApiError, yupaiApi, type YupaiOrder} from '@/api';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import type {YupaiOrderCommandFactory} from './types';
import {toNumberOrZero} from "@/utils";

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0189_V0279_V0280");


/**
 * 发布只对 Status === 0 的预订单开放 —— 状态一旦推进（非 0）就不再允许发布。
 * 没有激活行时（多选后 Ctrl+A 全选、选中被清空、只点了表头）也返回 false：按钮该是灰的。
 */
function canOpenSubmit(row: YupaiOrder | null): boolean {
    // 必须先挡空值：toNumberOrZero(null/undefined) 得到的就是 0，
    // 直接比较会把「没有激活行」错判成「Status 为 0、可以打开」。
    if (!row) return false;
    // 用 toNumberOrZero 而不是 === 0：Status 可能以字符串 "0" 的形式过来
    return toNumberOrZero(row.Status) === 0;
}

/** 发布订单：发布后不能取消，二次确认后批量提交 */
export const publishCommand: YupaiOrderCommandFactory = ({message, modal, getSelectedRows, activeRow, reload}) => {
    const targetOf = () => {
        const rows = getSelectedRows();
        if (rows.length === 0) return null;
        return {
            rowIds: rows.map((order) => order.ID),
            orders: rows.map((order) => ({
                orderCode: order.OrderCode ?? '',
                styleCode: order.StyleCode ?? '',
            })),
        };
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("请选择一条数据"));
        try {
            const succMsg = await yupaiApi.submit(target.rowIds);
            void message.success(succMsg.data);
            emitActiveUIEvent('action.outcome', {
                actionId: 'publish',
                outcome: 'confirmed',
                targetIds: target.rowIds,
                message: succMsg.data,
            });
            await reload();
        } catch (error) {
            const text = error instanceof ApiError ? error.message : '发布失败';
            void message.error(text);
            throw new Error(text);
        }
    };

    return {
        key: 'publish',
        label: t("发布"),
        icon: <SendOutlined/>,
        permission: '发布',
        // 真人点击只弹二次确认；分身模式审批通过后由桥直接调 execute
        waitConfirm: true,
        disabled: !canOpenSubmit(activeRow),
        menuCode: '80382851-5467-4E1D-AE1F-ECB532BC2542',
        onClick: () => {
            const target = targetOf();
            if (!target) {
                message.warning(t("请选择一条数据")).then();
                return;
            }
            const content = target.orders.length > 1
                ? '发布选中的这些订单款式,发布后不能取消'
                : `发布订单:${target.orders[0].orderCode} 款号: ${target.orders[0].styleCode}`;
            modal.confirm({
                icon: <ExclamationCircleOutlined/>,
                title: t("发布确认"),
                content,
                okText: t("确认"),
                okButtonProps: {danger: true},
                mask: {blur: true},
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'publish',
                        outcome: 'cancelled',
                        targetIds: target.rowIds,
                    });
                },
                onOk: () => execute(),
            });
        },
        execute,
        describeApproval: () => {
            const target = targetOf();
            if (!target) return null;
            const preview = target.orders
                .slice(0, 5)
                .map((order) => `${order.orderCode || '—'} / ${order.styleCode || '—'}`)
                .join('、');
            return {
                title: t("发布确认"),
                summary: `发布 ${target.rowIds.length} 条订单款式，发布后不能取消。`,
                danger: true,
                target: {
                    行数: target.rowIds.length,
                    订单: preview || '—',
                },
            };
        },
    };
};
