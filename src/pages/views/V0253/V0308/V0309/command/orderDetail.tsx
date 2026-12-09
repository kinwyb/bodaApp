import {ProfileOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {WeavingCapacityCommandFactory} from './types';

const t = createPageTranslator('V0253_V0308_V0309');

export const orderDetailCommand: WeavingCapacityCommandFactory = (ctx) => {
    const open = () => {
        if (!ctx.orderCode.trim()) {
            void ctx.message.warning(t('请输入订单号'));
            return;
        }
        ctx.openOrderDetail();
    };
    return {
        key: 'orderDetail',
        label: t('订单详情'),
        icon: <ProfileOutlined/>,
        onClick: open,
        execute: () => {
            if (!ctx.orderCode.trim()) throw new Error('请输入订单号');
            ctx.openOrderDetail();
            return '已打开订单详情';
        },
    };
};
