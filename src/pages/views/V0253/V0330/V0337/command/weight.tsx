import {SlidersOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {AutoPlanCommandFactory} from './types';

const t = createPageTranslator('V0253_V0330_V0337');

export const weightCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'weight',
    label: t('权重设置'),
    icon: <SlidersOutlined/>,
    dividerBefore: true,
    disabled: ctx.calculating,
    onClick: () => ctx.openWeight(),
});
