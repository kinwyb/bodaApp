import {ReloadOutlined} from '@ant-design/icons';
import type {DayangCommandFactory} from '../types';

/** 刷新：按当前查询条件重新拉列表 */
export const refreshCommand: DayangCommandFactory = ({reload, message}) => ({
    key: 'refresh',
    label: '刷新',
    icon: <ReloadOutlined/>,
    onClick: async () => {
        await reload();
        void message.success('已刷新');
    },
});
