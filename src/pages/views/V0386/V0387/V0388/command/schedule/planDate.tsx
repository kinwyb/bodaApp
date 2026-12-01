import {CalendarOutlined} from '@ant-design/icons';
import {isSuperAdminOrHasRole, ROLE_ID} from '@/services/dyOrder';
import type {DyOrderListCommandFactory} from '../types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 研发计划交期。
 *
 * 只有研发经理（角色 125）或超管能设 —— 这是研发部给业务的口头承诺，
 * 不该由任何人代填。角色不够时整条命令不渲染（返回空数组）。
 */
export const planDateCommand: DyOrderListCommandFactory = ({activeRow, userInfo, openDialog}) => {
    if (!isSuperAdminOrHasRole(userInfo, ROLE_ID.RND_MANAGER)) return [];

    return {
        key: 'planDate',
        label: t("研发计划交期"),
        icon: <CalendarOutlined/>,
        disabled: !activeRow,
        onClick: () => openDialog('planDate'),
    };
};
