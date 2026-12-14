import {DeleteOutlined} from '@ant-design/icons';
import {misProductionMonitorApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {rowIdFromRecord} from '../orderInfo';
import type {OrderInfoCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0120_V0121");


export const deleteCommand: OrderInfoCommandFactory = ({activeRow, loading, saving, modal, message, removeRow}) => {
    const targetOf = () => {
        const target = activeRow;
        const id = rowIdFromRecord(target);
        if (!target || id === null) return null;
        if (target.Flag !== 0 || target.Reason !== 999) return null;
        return {
            id,
            orderCode: toStringOrEmpty(target.OrderCode),
            machCode: toStringOrEmpty(target.MachCode),
        };
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("仅未审核且原因为 999 的新增记录可删除"));
        try {
            await misProductionMonitorApi.orderDel(target.id);
            removeRow(target.id);
            void message.success(t("删除成功"));
            emitActiveUIEvent('action.outcome', {
                actionId: 'delete',
                outcome: 'confirmed',
                rowId: String(target.id),
                message: t("删除成功"),
            });
        } catch (error) {
            const text = ErrorMessage(error, '删除失败');
            void message.error(text);
            emitActiveUIEvent('action.outcome', {
                actionId: 'delete',
                outcome: 'failed',
                rowId: String(target.id),
                message: text,
            });
            throw new Error(text);
        }
    };

    return {
        key: 'delete',
        label: t("删除"),
        icon: <DeleteOutlined/>,
        permission: '删除',
        danger: true,
        waitConfirm: true,
        dividerBefore: true,
        menuCode: '3318F664-69B3-4286-B3C3-477F282E78F8',
        disabled: !activeRow || activeRow.Flag !== 0 || activeRow.Reason !== 999 || loading || saving,
        onClick: () => {
            const target = targetOf();
            if (!target) {
                void message.warning(t("请先选中一条可删除的数据"));
                return;
            }
            modal.confirm({
                title: t("确认删除选中的数据?"),
                content: `订单号：${target.orderCode || '—'}；机台号：${target.machCode || '—'}`,
                okText: t("确认"),
                cancelText: t("取消"),
                okButtonProps: {danger: true},
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'delete',
                        outcome: 'cancelled',
                        rowId: String(target.id),
                    });
                },
                onOk: async () => {
                    await execute().catch(() => {
                    });
                },
            });
        },
        execute,
        describeApproval: () => {
            const target = targetOf();
            if (!target) return null;
            return {
                title: t("确认删除选中的数据?"),
                summary: `删除订单 ${target.orderCode || '—'}（机台 ${target.machCode || '—'}），删除后不可恢复。`,
                danger: true,
                target: {
                    订单号: target.orderCode || '—',
                    机台号: target.machCode || '—',
                },
            };
        },
    };
};
