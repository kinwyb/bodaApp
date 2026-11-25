import {UnorderedListOutlined} from '@ant-design/icons';
import type {AutoPlanCommandFactory} from './types';

export const planListCommand: AutoPlanCommandFactory = (ctx) => {
    const workLineID = ctx.selectedLineID || ctx.activePlan?.WorkLineID;
    return {
        key: 'planList',
        label: '计划列表',
        icon: <UnorderedListOutlined/>,
        disabled: ctx.calculating || !workLineID,
        onClick: () => {
            if (workLineID) ctx.openPlanList(String(workLineID));
        },
    };
};
