import {SafetyOutlined} from '@ant-design/icons';
import {isSuperAdmin} from '@/services/dyOrder';
import type {DyOrderListCommandFactory} from '../types';

/**
 * 权限设置（给这张单授权谁能看/改）。
 *
 * 只有超管可见。弹窗本体在批 6 的后续里补（后端是 power/query + power/save 一对）。
 */
export const authCommand: DyOrderListCommandFactory = ({userInfo, openDialog}) => {
    if (!isSuperAdmin(userInfo)) return [];

    return {
        key: 'auth',
        label: '权限设置',
        icon: <SafetyOutlined/>,
        dividerBefore: true,
        onClick: () => openDialog('auth'),
    };
};
