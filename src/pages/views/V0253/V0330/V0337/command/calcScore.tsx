import {CalculatorOutlined} from '@ant-design/icons';
import type {AutoPlanCommandFactory} from './types';

export const calcScoreCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'calcScore',
    label: '计算得分',
    icon: <CalculatorOutlined/>,
    disabled: ctx.calculating,
    onClick: () => ctx.openScore(),
});
