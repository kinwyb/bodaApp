import {DeleteOutlined} from '@ant-design/icons';
import {misProductionApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {ProduceDataCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0120_V0126");


export const deleteProduceDataCommand: ProduceDataCommandFactory = ({
                                                                        activeRow,
                                                                        isVietnam,
                                                                        clearDeletedRow,
                                                                        message,
                                                                        modal,
                                                                    }) => {
    const targetOf = () => {
        const target = activeRow;
        if (!target || !target.Barcode || !target.ID) return null;
        if (target.Flag !== 0) return null;
        return {
            id: target.ID,
            barcode: target.Barcode,
            status: String(target.Status ?? ''),
        };
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t("请先选中一条可删除的数据"));
        try {
            await misProductionApi.appletsDataDelete(target.id);
            clearDeletedRow(target.id);
            void message.success(t("删除成功"));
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
        permission: '删除',
        danger: true,
        disabled: !isVietnam || !activeRow || activeRow.Flag !== 0 || !activeRow.Barcode,
        waitConfirm: true,
        menuCode: 'A81DA853-FFA9-4FE7-B30F-8387E20C4F86',
        onClick: () => {
            const target = targetOf();
            if (!target) {
                void message.warning(t("请先选中一条可删除的数据"));
                return;
            }
            modal.confirm({
                title: t("确认删除选中数据?"),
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
                title: t("确认删除选中数据?"),
                summary: `删除条码 ${target.barcode} 的数据，删除后不可恢复。`,
                danger: true,
                target: {
                    数据ID: target.id,
                    条码: target.barcode,
                    状态: target.status || '—',
                },
            };
        },
    };
};
