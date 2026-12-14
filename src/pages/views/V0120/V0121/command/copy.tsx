import {CopyOutlined} from '@ant-design/icons';
import {misProductionMonitorApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {copyOrderRow, rowIdFromRecord} from '../orderInfo';
import type {OrderInfoCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0120_V0121");


export const copyCommand: OrderInfoCommandFactory = ({activeRow, loading, saving, modal, message, insertCopy}) => {
    const targetOf = () => {
        const target = activeRow;
        const id = rowIdFromRecord(target);
        if (!target || id === null) return null;
        return {
            id,
            row: target,
            orderCode: toStringOrEmpty(target.OrderCode),
            machCode: toStringOrEmpty(target.MachCode),
        };
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("请先选中一条数据"));
        try {
            const result = await misProductionMonitorApi.orderCopy(target.id);
            const newId = result.data;
            if (typeof newId !== 'number' || !Number.isInteger(newId) || newId <= 0) {
                throw new Error('复制失败：接口没有返回有效的新数据 ID');
            }
            insertCopy(target.id, copyOrderRow(target.row, newId));
            void message.success(t("复制成功"));
            emitActiveUIEvent('action.outcome', {
                actionId: 'copy',
                outcome: 'confirmed',
                rowId: String(target.id),
                newRowId: String(newId),
                message: t("复制成功"),
            });
        } catch (error) {
            const text = ErrorMessage(error, '复制失败');
            void message.error(text);
            emitActiveUIEvent('action.outcome', {
                actionId: 'copy',
                outcome: 'failed',
                rowId: String(target.id),
                message: text,
            });
            throw new Error(text);
        }
    };

    return {
        key: 'copy',
        label: t("复制"),
        icon: <CopyOutlined/>,
        permission: '复制',
        waitConfirm: true,
        dividerBefore: true,
        menuCode: '044693BB-2276-4646-A165-45B1C4D64E71',
        disabled: !activeRow || loading || saving,
        onClick: () => {
            const target = targetOf();
            if (!target) {
                void message.warning(t("请先选中一条数据"));
                return;
            }
            modal.confirm({
                title: t("确认复制选中的数据?"),
                content: `订单号：${target.orderCode || '—'}；机台号：${target.machCode || '—'}`,
                okText: t("确认"),
                cancelText: t("取消"),
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'copy',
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
                title: t("确认复制选中的数据?"),
                summary: `复制订单 ${target.orderCode || '—'}（机台 ${target.machCode || '—'}），将新增一条数据。`,
                target: {
                    订单号: target.orderCode || '—',
                    机台号: target.machCode || '—',
                },
            };
        },
    };
};
