import {ThunderboltOutlined} from '@ant-design/icons';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {isSuperAdminOrHasRole, ROLE_ID} from '@/services/dyOrder';
import type {DyOrderListCommandFactory} from '../types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 打样加急 / 取消加急。
 *
 * 只有研发经理（角色 125）或超管能看到这个按钮 —— 旧系统是整块隐藏，
 * 这里返回空数组（命令工厂支持「这个角色没有这条命令」），不是灰掉。
 */
export const urgentCommand: DyOrderListCommandFactory = ({activeRow, userInfo, message, reload}) => {
    if (!isSuperAdminOrHasRole(userInfo, ROLE_ID.RND_MANAGER)) return [];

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
        children: [
            {key: 'urgent.on', label: t("加急"), icon: null, onClick: () => void run(true)},
            {key: 'urgent.off', label: t("取消加急"), icon: null, onClick: () => void run(false)},
        ],
    };
};
