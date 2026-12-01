import {DeleteOutlined} from '@ant-design/icons';
import {dyOrderApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 删除。
 *
 * 旧系统没有二次确认，点了就删。这里补一个 `modal.confirm` —— 单据删掉不可恢复，
 * 加一次确认的收益远大于「少点一下」的便利。`waitConfirm` 让界面桥知道
 * 「弹框了不等于删完了」。
 */
export const deleteCommand: DyOrderListCommandFactory = ({activeRow, message, modal, reload}) => ({
    key: 'delete',
    label: t("删除"),
    icon: <DeleteOutlined/>,
    danger: true,
    disabled: !activeRow,
    waitConfirm: true,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t("没选中数据"));
            return;
        }
        const target = activeRow;
        modal.confirm({
            title: t("删除打样单"),
            content: t('确定删除打样单「{code}」吗？删除后不可恢复。', {
                vars: {code: target.StyleCode ?? ''},
            }),
            okText: t("删除"),
            okButtonProps: {danger: true},
            cancelText: t("取消"),
            onOk: async () => {
                try {
                    await dyOrderApi.del(target.DyOrderID);
                    void message.success(t("删除成功"));
                    await reload();
                } catch (error) {
                    void message.error(ErrorMessage(error, t('删除失败')));
                }
            },
        });
    },
});
