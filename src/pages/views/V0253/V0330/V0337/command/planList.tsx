import {UnorderedListOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {AutoPlanCommandFactory} from './types';

const t = createPageTranslator('V0253_V0330_V0337');

export const planListCommand: AutoPlanCommandFactory = (ctx) => {
    const workLineID = ctx.selectedLineID || ctx.activePlan?.WorkLineID;
    return {
        key: 'planList',
        label: t('计划列表'),
        icon: <UnorderedListOutlined/>,
        disabled: ctx.calculating || !workLineID,
        onClick: () => {
            if (workLineID) ctx.openPlanList(String(workLineID));
        },
    };
};
