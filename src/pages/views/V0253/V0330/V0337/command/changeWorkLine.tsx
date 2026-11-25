import {SwapOutlined} from '@ant-design/icons';
import type {AutoPlanCommandFactory} from './types';

export const changeWorkLineCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'changeWorkLine',
    label: '更换产线',
    icon: <SwapOutlined/>,
    disabled: ctx.calculating || !ctx.activePlan,
    onClick: () => {
        if (ctx.activePlan) ctx.openChangeWorkLine(ctx.activePlan);
    },
});
