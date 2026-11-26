import {ClearOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {AutoPlanCommandFactory} from './types';

const t = createPageTranslator('V0253_V0330_V0337');

export const resetCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'reset',
    label: t('重排'),
    icon: <ClearOutlined/>,
    dividerBefore: true,
    disabled: ctx.calculating,
    onClick: () => ctx.reset(),
});
