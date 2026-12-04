import {ThunderboltOutlined} from '@ant-design/icons';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");

const jjPowerID = 'A7DF8C0C-2F9B-464B-822D-D926FBD09CEF' //加急权限ID

/**
 * 打样加急 / 取消加急。
 */
export const urgentCommand: DyOrderListCommandFactory = ({activeRow, message, reload}) => {
    const run = async (isJJ: boolean) => {
        if (!activeRow) {
            void message.warning(t("没选中数据"));
            return;
        }
        try {
            await dyOrderFlowApi.urgent(activeRow.DyOrderID, isJJ);
            void message.success(isJJ ? t('加急成功') : t('取消成功'));
            await reload();
        } catch (error) {
            void message.error(ErrorMessage(error, t('操作失败')));
        }
    };

    return {
        key: 'urgent',
        label: t("打样加急"),
        icon: <ThunderboltOutlined/>,
        danger: true,
        disabled: !activeRow,
        menuCode: jjPowerID,
        children: [
            {key: 'urgent.on', label: t("加急"), icon: null, menuCode: jjPowerID, onClick: () => void run(true)},
            {key: 'urgent.off', label: t("取消加急"), icon: null, menuCode: jjPowerID, onClick: () => void run(false)},
        ],
    };
};
