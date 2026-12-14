import {DeleteOutlined, ExclamationCircleOutlined} from '@ant-design/icons';
import {yupaiApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import type {YupaiCancelledCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0189_V0279_V0283");


/** 彻底删除：只处理当前激活行，删除后无法恢复 */
export const deleteCommand: YupaiCancelledCommandFactory = ({
                                                                message,
                                                                modal,
                                                                activeRow,
                                                                reload,
                                                            }) => {
    const targetOf = () => {
        if (!activeRow?.ID) return null;
        return {
            id: toStringOrEmpty(activeRow.ID),
            orderCode: toStringOrEmpty(activeRow.OrderCode),
            styleCode: toStringOrEmpty(activeRow.StyleCode),
        };
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("请先选中要删除的数据"));
        try {
            await yupaiApi.remove(target.id);
            void message.success(t("已删除"));
            emitActiveUIEvent('action.outcome', {
                actionId: 'delete',
                outcome: 'confirmed',
                targetIds: [target.id],
                message: t("已删除"),
            });
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, '删除失败');
            void message.error(text);
            emitActiveUIEvent('action.outcome', {
                actionId: 'delete',
                outcome: 'failed',
                targetIds: [target.id],
                message: text,
            });
            throw new Error(text);
        }
    };

    return {
        key: 'delete',
        label: t("删除"),
        icon: <DeleteOutlined/>,
        danger: true,
        dividerBefore: true,
        waitConfirm: true,
        disabled: !activeRow,
        permission: '删除',
        menuCode: '11054E6E-799E-491E-8CBA-F73EE888402B',
        onClick: () => {
            const target = targetOf();
            if (!target) {
                void message.warning(t("请先选中要删除的数据"));
                return;
            }
            modal.confirm({
                icon: <ExclamationCircleOutlined/>,
                title: t("确认彻底删除该数据？"),
                content: (
                    <div>
                        <div>{t("订单号：")}{target.orderCode || '—'}</div>
                        <div>{t("款号：")}{target.styleCode || '—'}</div>
                        <div style={{marginTop: 8, color: 'rgba(0, 0, 0, 0.45)'}}>{t("删除后无法恢复")}</div>
                    </div>
                ),
                okText: t("确认删除"),
                cancelText: t("取消"),
                okButtonProps: {danger: true},
                mask: {blur: true},
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'delete',
                        outcome: 'cancelled',
                        targetIds: [target.id],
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
                title: t("确认彻底删除该数据？"),
                summary: `彻底删除订单 ${target.orderCode || '—'}（款号 ${target.styleCode || '—'}），删除后无法恢复。`,
                danger: true,
                target: {
                    订单号: target.orderCode || '—',
                    款号: target.styleCode || '—',
                },
            };
        },
    };
};
