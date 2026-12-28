import {CopyOutlined} from '@ant-design/icons';
import {Input} from 'antd';
import {ApiError, type YupaiOrder} from '@/api';
import {emitActiveUIEvent, registerConfirmDialog} from '@/pages/agent/ui-bridge';
import {yupaiService} from '@/services/yupai';
import type {YupaiOrderCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0189_V0279_V0280");

/** 非分身模式下由 agent 从对话里带进来的订单号（只用于预填确认框） */
const COPY_ORDER_CODE_PARAM = 'orderCode';

/**
 * 已下订单复制：先按订单号把订单查出来，再打开一份「复制」表单。
 *
 * 与「新增」的分工：新增是用户自己点「检测」把订单号查一遍（那条路还要查重、带默认业务员），
 * 这里由按钮先把订单号查出来，回答的只是一个问题 —— **这个号到底有没有单**：
 * - 没查到：提示「订单不存在」，弹窗保持打开让用户改完重试，表单不必打开；
 * - 查到了：不管它是否已下单都允许复制（业务上就是要拿已下单的单再来一份），
 *   把它当底稿打开表单 —— 订单号不复制（新单必须换新号），明细带出原单全部款式。
 *
 * 表单自己还会按订单号再查一次（要的是**全部**款式），这里的查询只做存在性校验：
 * 查到的数据不带走，避免把「命令层查到的快照」和「表单打开时的实时数据」两份混着用。
 */
export const copyOrderedCommand: YupaiOrderCommandFactory = ({message, modal, openForm}) => ({
    key: 'copyOrdered',
    label: t("已下订单复制"),
    icon: <CopyOutlined/>,
    // 点下去只弹「输入订单号」的确认框，表单在弹窗关闭后才打开：agent 调它只会收到「已触发、等用户确认」
    waitConfirm: true,
    params: [{
        name: COPY_ORDER_CODE_PARAM,
        type: 'text',
        hint: '用户已给出要复制的订单号时传入，会预填到确认框；用户没给就不要编，留给用户在弹窗里填',
    }],
    onClick: (params) => {
        /*
         * 非分身模式：桥把 ui_act 的 params 交给 onClick，用户已在对话里给过的订单号
         * 直接预填进输入框，省得再敲一遍。查询仍由用户在弹窗里手动点。
         */
        const rawOrderCode = params?.[COPY_ORDER_CODE_PARAM];
        const presetOrderCode = typeof rawOrderCode === 'string' ? rawOrderCode.trim() : '';
        // confirm 是命令式弹窗，外部拿不到输入框的 state，用闭包变量带出输入值（同 delete 的删除原因）
        let orderCode = presetOrderCode;
        /**
         * 校验通过的订单。
         *
         * 不在 onOk 里直接开表单，而是等确认弹窗**完全关闭**（afterClose）再开：
         * 两个弹窗叠在一起的瞬间会有两层遮罩，而且新弹窗的滚动锁（scrollLock）与
         * 正在关闭的旧弹窗互相计数，容易把 body 的 overflow 留在错误的状态上。
         */
        let pending: YupaiOrder | null = null;
        const dialog = registerConfirmDialog({
            id: 'confirm:copyOrdered',
            title: t("已下订单复制"),
            summary: '输入已下订单号并查询；查到后打开复制表单，订单号本身不会复制。',
            confirmText: t("查询"),
            cancelText: t("取消"),
            fields: [{
                label: '订单号',
                type: 'text',
                required: true,
                value: presetOrderCode || undefined,
                hint: '用户必须在弹窗里确认查询，对话里给出的订单号会预填、可修改；查询通过后才会打开复制表单，agent 不能代点查询',
            }],
        });
        modal.confirm({
            title: t("已下订单复制"),
            icon: <CopyOutlined/>,
            content: (
                <div className="copy-order-confirm">
                    <Input
                        autoFocus
                        allowClear
                        defaultValue={presetOrderCode}
                        placeholder={t("请输入要复制的订单号")}
                        onChange={(event) => {
                            orderCode = event.target.value;
                        }}
                    />
                </div>
            ),
            okText: t("查询"),
            mask: {blur: true},
            onCancel: () => {
                emitActiveUIEvent('action.outcome', {
                    actionId: 'copyOrdered',
                    outcome: 'cancelled',
                });
            },
            afterClose: () => {
                dialog.close();
                const target = pending;
                pending = null;
                if (target) {
                    openForm('copy', target);
                }
            },
            onOk: async () => {
                const code = orderCode.trim();
                if (!code) {
                    void message.warning(t("请输入订单号"));
                    // 返回 rejected promise，弹窗保持打开，不丢已输入的内容
                    return Promise.reject();
                }
                try {
                    const res = await yupaiService.queryOrder(code);
                    if (!res.data || res.data.length === 0) {
                        void message.error(`订单号 ${code} 不存在`);
                        return Promise.reject();
                    }
                    // 同一订单号可能有多条款式，取一条当代表即可 ——
                    // 表单会按订单号把全部款式取回来，这里带哪一条都不影响结果
                    pending = res.data[0];
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'copyOrdered',
                        outcome: 'confirmed',
                        targetIds: res.data.map((order) => order.ID),
                        orderCode: code,
                    });
                } catch (error) {
                    void message.error(error instanceof ApiError ? error.message : '订单查询失败');
                    // 失败同样保留弹窗，方便改完重试
                    return Promise.reject();
                }
            },
        });
    },
});

/** 演示占位（发布按钮之前）：复制 / 变更日志，接入业务时拆出去单独成文件即可。
 *  「已下订单复制」已接入业务，见 ./copyOrdered.tsx */
export const copyCommand: YupaiOrderCommandFactory = ({message, getSelectedRows, hasSelection, openForm}) => ({
    key: 'copy',
    label: t("复制"),
    icon: <CopyOutlined/>,
    disabled: !hasSelection,
    dividerBefore: true,
    menuCode: 'A1449617-681E-4D06-9F0F-BADC138B6BFE',
    onClick: () => {
        const targets = getSelectedRows();
        if (targets.length < 1) {
            void message.warning(t("请选择一条数据"));
            return;
        }
        const orderCode = targets[0].OrderCode;
        if (!orderCode) {
            void message.warning(t("目标数据订单号空,无法复制"))
            return;
        }
        openForm('copy', targets[0]);
    }
})
