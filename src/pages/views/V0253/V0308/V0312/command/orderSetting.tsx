import {SettingOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {SewingCapacityCommandFactory} from './types';

const t = createPageTranslator('V0253_V0308_V0312');

export const orderSettingCommand: SewingCapacityCommandFactory = (ctx) => ({
    key: 'orderSetting',
    label: t('订单设置'),
    icon: <SettingOutlined/>,
    permission: '订单状态设置',
    onClick: ctx.openOrderSetting,
    execute: ctx.openOrderSetting,
});
