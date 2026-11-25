import {SlidersOutlined} from '@ant-design/icons';
import type {AutoPlanCommandFactory} from './types';

export const weightCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'weight',
    label: '权重设置',
    icon: <SlidersOutlined/>,
    dividerBefore: true,
    disabled: ctx.calculating,
    onClick: () => ctx.openWeight(),
});
