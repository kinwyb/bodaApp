import {CalculatorOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {AutoPlanCommandFactory} from './types';

const t = createPageTranslator('V0253_V0330_V0337');

export const calcScoreCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'calcScore',
    label: t('计算得分'),
    icon: <CalculatorOutlined/>,
    disabled: ctx.calculating,
    onClick: () => ctx.openScore(),
});
