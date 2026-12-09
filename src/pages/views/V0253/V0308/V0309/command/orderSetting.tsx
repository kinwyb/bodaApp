import {SettingOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {WeavingCapacityCommandFactory} from './types';

const t = createPageTranslator('V0253_V0308_V0309');

export const orderSettingCommand: WeavingCapacityCommandFactory = (ctx) => {
    const open = () => ctx.openOrderSetting();
    return {
        key: 'orderSetting',
        label: t('订单设置'),
        icon: <SettingOutlined/>,
        onClick: open,
        execute: open,
    };
};
