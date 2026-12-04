import {SafetyOutlined} from '@ant-design/icons';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';
import {SUPER_ADMIN_USER_ID} from "@/store/auth.tsx";

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 权限设置（旧站入口挂在打样单页，仅超管可见）。
 *
 * ⚠️ 它管的不是「这张单谁能看」，而是**给员工分配可访问的部门** ——
 * 弹窗里输工号、部门穿梭，走 /applyEmployee/departs + /employee/departmentChange。
 * 与单据本身无关，所以不需要选中行。
 */
export const authCommand: DyOrderListCommandFactory = ({userInfo, openDialog}) => {
    if (!userInfo?.IsSuperAdmin) return [];

    return {
        key: 'auth',
        label: t("权限设置"),
        icon: <SafetyOutlined/>,
        dividerBefore: true,
        menuCode: SUPER_ADMIN_USER_ID,
        onClick: () => openDialog('auth'),
    };
};
