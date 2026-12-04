import {DeleteOutlined} from '@ant-design/icons';
import {dyOrderApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");

const deletePowerID = 'A12D6B56-7C4C-4130-84A6-F19767826003' //删除权限ID

/**
 * 删除。
 *
 * 旧系统没有二次确认，点了就删。这里补一个 `modal.confirm` —— 单据删掉不可恢复，
 * 加一次确认的收益远大于「少点一下」的便利。`waitConfirm` 让界面桥知道
 * 「弹框了不等于删完了」。
 */
export const deleteCommand: DyOrderListCommandFactory = ({activeRow, message, modal, reload}) => {
    const targetOf = () => {
        if (!activeRow) return null;
        return {
            dyOrderId: activeRow.DyOrderID,
            styleCode: activeRow.StyleCode ?? '',
        };
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("没选中数据"));
        try {
            await dyOrderApi.del(target.dyOrderId);
            void message.success(t("删除成功"));
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, t('删除失败'));
            void message.error(text);
            throw new Error(text);
        }
    };

    return {
        key: 'delete',
        label: t("删除"),
        icon: <DeleteOutlined/>,
        danger: true,
        disabled: !activeRow,
        waitConfirm: true,
        menuCode: deletePowerID,
        onClick: () => {
            const target = targetOf();
            if (!target) {
                void message.warning(t("没选中数据"));
                return;
            }
            modal.confirm({
                title: t("删除打样单"),
                content: t('确定删除打样单「{code}」吗？删除后不可恢复。', {
                    vars: {code: target.styleCode},
                }),
                okText: t("删除"),
                okButtonProps: {danger: true},
                cancelText: t("取消"),
                onOk: async () => {
                    // 真人路径保持原行为：失败关框，原因交给 message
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
                title: t("删除打样单"),
                summary: `删除打样单「${target.styleCode || '—'}」，删除后不可恢复。`,
                danger: true,
                target: {
                    打样单ID: target.dyOrderId,
                    款号: target.styleCode || '—',
                },
            };
        },
    };
};
