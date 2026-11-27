import {CalendarOutlined} from '@ant-design/icons';
import {isSuperAdminOrHasRole, ROLE_ID} from '@/services/dyOrder';
import type {DyOrderListCommandFactory} from '../types';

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
        label: '研发计划交期',
        icon: <CalendarOutlined/>,
        disabled: !activeRow,
        onClick: () => openDialog('planDate'),
    };
};
