import {SafetyOutlined} from '@ant-design/icons';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 权限设置（旧站入口挂在打样单页，仅超管可见）。
 *
 * 这里是**打样单的部门权限**：给员工配置在打样单里可访问哪些部门。
 * 弹窗里输工号、部门穿梭，走 /produce/dy/order/power/query + /produce/dy/order/power/save。
 * 不挂在某一张单上，所以不需要选中行。
 */
export const authCommand: DyOrderListCommandFactory = ({userInfo, openDialog}) => {
    if (!userInfo?.IsSuperAdmin) return [];

    return {
        key: 'auth',
        label: t("权限设置"),
        icon: <SafetyOutlined/>,
        dividerBefore: true,
        onClick: () => openDialog('auth'),
    };
};
