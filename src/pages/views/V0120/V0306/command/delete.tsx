import {DeleteOutlined} from '@ant-design/icons';
import {ErrorMessage} from '@/api/request';
import {misProductionApi} from '@/api';
import type {OutStoreCommandFactory} from './types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0120_V0306");


export const deleteOutStoreCommand: OutStoreCommandFactory = ({
    selected,
    reload,
    message,
    modal,
}) => {
    const targetOf = () => {
        const billId = selected?.BillID;
        return billId ? {billId} : null;
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("单据ID获取失败"));
        try {
            await misProductionApi.productOutStoreBillDelete(target.billId);
            void message.success(t("删除成功"));
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, '删除失败');
            void message.error(text);
            throw new Error(text);
        }
    };

    return {
        key: 'delete',
        label: t("删除"),
        icon: <DeleteOutlined/>,
        danger: true,
        disabled: !selected,
        waitConfirm: true,
        onClick: () => {
            if (!targetOf()) {
                void message.warning(t("单据ID获取失败"));
                return;
            }
            modal.confirm({
                title: t("确定删除选中数据?"),
                okText: t("确认"),
                cancelText: t("取消"),
                okButtonProps: {danger: true},
                onOk: () => execute(),
            });
        },
        execute,
        describeApproval: () => {
            const target = targetOf();
            if (!target) return null;
            return {
                title: t("确定删除选中数据?"),
                summary: `删除出库单据 ${target.billId}，删除后不可恢复。`,
                danger: true,
                target: {单据ID: target.billId},
            };
        },
    };
};
