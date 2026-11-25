import {ReloadOutlined} from '@ant-design/icons';
import type {AutoPlanCommandFactory} from './types';

export const refreshCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'refresh',
    label: '刷新',
    icon: <ReloadOutlined/>,
    dividerBefore: true,
    onClick: () => {
        void ctx.reload();
    },
});
