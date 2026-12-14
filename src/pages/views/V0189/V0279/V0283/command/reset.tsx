import {ExclamationCircleOutlined, UndoOutlined} from '@ant-design/icons';
import {yupaiApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import type {YupaiCancelledCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0189_V0279_V0283");


/** 恢复：可批量恢复选中的已取消预订单 */
export const resetCommand: YupaiCancelledCommandFactory = ({
                                                               message,
                                                               modal,
                                                               getSelectedRows,
                                                               hasSelection,
                                                               reload,
                                                           }) => {
    const targetOf = () => {
        const rows = getSelectedRows();
        if (rows.length === 0) return null;
        return {
            rowIds: rows.map((row) => row.ID),
            orderCodes: rows
                .map((row) => row.OrderCode)
                .filter((code): code is string => Boolean(code)),
        };
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("请先选中要恢复的数据"));
        try {
            await yupaiApi.reset(target.rowIds);
            void message.success(t("已恢复"));
            emitActiveUIEvent('action.outcome', {
                actionId: 'reset',
                outcome: 'confirmed',
                targetIds: target.rowIds,
                message: t("已恢复"),
            });
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, '恢复失败');
            void message.error(text);
            emitActiveUIEvent('action.outcome', {
                actionId: 'reset',
                outcome: 'failed',
                targetIds: target.rowIds,
                message: text,
            });
            throw new Error(text);
        }
    };

    return {
        key: 'reset',
        label: t("恢复"),
        icon: <UndoOutlined/>,
        waitConfirm: true,
        disabled: !hasSelection,
        permission: '恢复',
        menuCode: '7EAF9AA2-5C23-456E-84CB-9E0EE11F10E3',
        onClick: () => {
            const target = targetOf();
            if (!target) {
                void message.warning(t("请先选中要恢复的数据"));
                return;
            }
            modal.confirm({
                icon: <ExclamationCircleOutlined/>,
                title: `确认恢复选中的 ${target.rowIds.length} 条预排数据？`,
                content: t("恢复后这些记录会重新回到预排列表。"),
                okText: t("确认恢复"),
                cancelText: t("取消"),
                mask: {blur: true},
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'reset',
                        outcome: 'cancelled',
                        targetIds: target.rowIds,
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
                title: `确认恢复选中的 ${target.rowIds.length} 条预排数据？`,
                summary: `恢复 ${target.rowIds.length} 条已取消的预排数据，恢复后会重新回到预排列表。`,
                target: {
                    行数: target.rowIds.length,
                    订单号: target.orderCodes.join('、') || '—',
                },
            };
        },
    };
};
