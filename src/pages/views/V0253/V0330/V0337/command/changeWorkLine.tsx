import {SwapOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {AutoPlanCommandFactory} from './types';

const t = createPageTranslator('V0253_V0330_V0337');

export const changeWorkLineCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'changeWorkLine',
    label: t('更换产线'),
    icon: <SwapOutlined/>,
    disabled: ctx.calculating || !ctx.activePlan,
    onClick: () => {
        if (ctx.activePlan) ctx.openChangeWorkLine(ctx.activePlan);
    },
});
