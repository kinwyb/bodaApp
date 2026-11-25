import {ClearOutlined} from '@ant-design/icons';
import type {AutoPlanCommandFactory} from './types';

export const resetCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'reset',
    label: '重排',
    icon: <ClearOutlined/>,
    dividerBefore: true,
    disabled: ctx.calculating,
    onClick: () => ctx.reset(),
});
