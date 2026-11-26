import {ReloadOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {AutoPlanCommandFactory} from './types';

const t = createPageTranslator('V0253_V0330_V0337');

export const refreshCommand: AutoPlanCommandFactory = (ctx) => ({
    key: 'refresh',
    label: t('刷新'),
    icon: <ReloadOutlined/>,
    dividerBefore: true,
    onClick: () => {
        void ctx.reload();
    },
});
