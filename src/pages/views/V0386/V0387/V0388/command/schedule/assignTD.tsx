import {TeamOutlined} from '@ant-design/icons';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");

const tdAssignPowerID = 'D4D8D5DF-C117-4E19-A260-6EB7E2D444CE' //指派TD权限ID
/**
 * 指派 TD。
 *
 * 唯一按**勾选**批量处理的命令（其余命令都作用于最后点选的那一行）。
 * 所以 disabled 看的是勾选数量，不是 activeRow。
 */
export const assignTdCommand: DyOrderListCommandFactory = ({getSelectedRows, openDialog}) => {
    return {
        key: 'assignTD',
        label: t("指派TD"),
        icon: <TeamOutlined/>,
        disabled: getSelectedRows().length === 0,
        menuCode: tdAssignPowerID,
        onClick: () => openDialog('assignTD'),
    };
};
