import {CloseOutlined, ExclamationCircleOutlined} from '@ant-design/icons';
import {Input} from 'antd';
import {ApiError, yupaiApi, type YupaiOrder} from '@/api';
import {emitActiveUIEvent, registerConfirmDialog} from '@/pages/agent/ui-bridge';
import type {YupaiOrderCommandFactory} from './types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0189_V0279_V0280");

/** 分身审批时由模型按用户原话传入的删除原因 */
export const CANCEL_REASON_PARAM = 'reason';

function readCancelReason(params?: Record<string, unknown>): string {
    const raw = params?.[CANCEL_REASON_PARAM];
    return typeof raw === 'string' ? raw.trim() : '';
}

function assertCancelReason(reason: string): void {
    if (!reason) {
        throw new Error('取消订单必须填写删除原因：请先向用户确认原因，再用 params.reason 传入');
    }
}

/** 取消（删除）订单：支持批量，确认时必须填写删除原因 */
export const deleteCommand: YupaiOrderCommandFactory = ({message, modal, getSelectedRows, hasSelection, reload}) => {
    /** 真正的删除入口：真人确认与分身审批共用；失败向上抛，由调用方决定提示方式 */
    const cancelOrders = async (targets: YupaiOrder[], reason: string) => {
        await yupaiApi.delete({ID: targets.map((order) => order.ID), Memo: reason});
        void message.success(t("已删除"));
        emitActiveUIEvent('action.outcome', {
            actionId: 'cancel',
            outcome: 'confirmed',
            targetIds: targets.map((order) => order.ID),
            message: t("已删除"),
        });
        await reload();
    };

    return {
        key: 'cancel',
        label: t("取消"),
        icon: <CloseOutlined/>,
        // 真人点击仍走页面确认框；分身模式审批通过后由桥直接调 execute；
        // 非分身模式下 agent 传来的 params 用来预填确认框（用户仍要手动点确认）
        waitConfirm: true,
        disabled: !hasSelection,
        menuCode:'B956B76C-387B-4898-8B19-D457DDCB51C0',
        params: [{
            name: CANCEL_REASON_PARAM,
            type: 'text',
            required: true,
            hint: '删除原因，必须来自用户明确给出的原因；不能由模型自行编造',
        }],
        onClick: (params) => {
            const targets = getSelectedRows();
            if (targets.length < 1) {
                message.warning(t("请选择至少一条数据")).then();
                return;
            }
            /*
             * 非分身模式：用户已在对话里说过原因，桥把 ui_act 的 params 交给 onClick，
             * 这里把原因预填进输入框，省得用户再敲一遍。确认仍由用户在弹窗里手动点。
             */
            const presetReason = readCancelReason(params);
            const title = targets.length > 1
                ? '确定删除选中的订单'
                : `确认删除订单: ${targets[0].OrderCode} 款式: ${targets[0].StyleCode} ？`;
            /*
             * 确认框自己的桥：弹窗打开期间 ui_observe 返回这张描述，
             * 不再把下面的列表快照重复发给模型。
             */
            const dialog = registerConfirmDialog({
                id: 'confirm:cancel',
                title,
                summary: targets.length > 1
                    ? `确认删除选中的 ${targets.length} 条订单，删除后不可恢复。`
                    : `确认删除订单 ${targets[0].OrderCode || '—'}（款式 ${targets[0].StyleCode || '—'}），删除后不可恢复。`,
                danger: true,
                confirmText: t("确认删除"),
                cancelText: t("取消"),
                fields: [{
                    label: '删除原因',
                    type: 'textarea',
                    required: true,
                    value: presetReason || undefined,
                    hint: '用户必须在弹窗里确认，最多 200 字；对话里给出的原因会预填、可修改；agent 不能代点确认',
                }],
            });
            // 删除原因：confirm 是命令式调用，外部拿不到输入框的 state，用闭包变量带出提交值
            let memo = presetReason;
            modal.confirm({
                icon: <ExclamationCircleOutlined/>,
                title,
                afterClose: dialog.close,
                content: (
                    <div className="delete-confirm-reason">
                        <Input.TextArea
                            rows={4}
                            autoFocus
                            maxLength={200}
                            showCount
                            defaultValue={presetReason}
                            placeholder={t("请填写删除原因")}
                            onChange={(event) => {
                                memo = event.target.value;
                            }}
                        />
                    </div>
                ),
                okText: t("确认删除"),
                okButtonProps: {danger: true},
                mask: {blur: true},
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'cancel',
                        outcome: 'cancelled',
                        targetIds: targets.map((order) => order.ID),
                    });
                },
                onOk: async () => {
                    const value = memo.trim();
                    if (!value) {
                        void message.warning(t("请填写删除原因"));
                        // 返回 rejected promise，弹窗保持打开，不丢已填内容
                        return Promise.reject();
                    }
                    try {
                        await cancelOrders(targets, value);
                    } catch (error) {
                        void message.error(error instanceof ApiError ? error.message : '删除失败');
                        // 失败同样保留弹窗，方便改完原因重试
                        return Promise.reject();
                    }
                },
            });
        },
        /**
         * 分身审批的执行入口：原因已随 `params.reason` 传入，审批卡也展示了同一个值，
         * 用户批准即代表认可“目标 + 原因”，这里不再弹页面确认框。
         */
        execute: async (params) => {
            const reason = readCancelReason(params);
            assertCancelReason(reason);
            const targets = getSelectedRows();
            if (targets.length < 1) {
                throw new Error('没有选中订单：请先用 data.select 选中要取消的订单');
            }
            try {
                await cancelOrders(targets, reason);
            } catch (error) {
                throw new Error(error instanceof ApiError ? error.message : '删除失败');
            }
        },
        describeApproval: (params) => {
            const targets = getSelectedRows();
            if (targets.length < 1) return null;
            const reason = readCancelReason(params);
            // 原因缺失时直接给模型可执行的下一步，不能带着空原因进审批、批准后才失败
            assertCancelReason(reason);
            const preview = targets
                .slice(0, 5)
                .map((order) => `${order.OrderCode || '—'} / ${order.StyleCode || '—'}`)
                .join('、');
            return {
                title: t("确认删除"),
                summary: `取消 ${targets.length} 条订单（${preview}）。删除原因：${reason}`,
                danger: true,
                target: {
                    行数: targets.length,
                    订单: preview || '—',
                    删除原因: reason,
                },
            };
        },
    };
};
