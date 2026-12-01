import {TeamOutlined} from '@ant-design/icons';
import {isSuperAdminOrHasRole, ROLE_ID} from '@/services/dyOrder';
import type {DyOrderListCommandFactory} from '../types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 指派 TD。
 *
 * 唯一按**勾选**批量处理的命令（其余命令都作用于最后点选的那一行）。
 * 所以 disabled 看的是勾选数量，不是 activeRow。
 */
export const assignTdCommand: DyOrderListCommandFactory = ({userInfo, getSelectedRows, openDialog}) => {
    if (!isSuperAdminOrHasRole(userInfo, ROLE_ID.ASSIGN_TD)) return [];

    return {
        key: 'assignTD',
        label: t("指派TD"),
        icon: <TeamOutlined/>,
        disabled: getSelectedRows().length === 0,
        onClick: () => openDialog('assignTD'),
    };
};
