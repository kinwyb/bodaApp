import {ReloadOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {PlanOrderNodeBatchCommandFactory} from './types';

const t = createPageTranslator('V0253_V0325');

/** 刷新：按当前组织重新查库（旧客户端 `refreshBtn_ItemClick`） */
export const refreshCommand: PlanOrderNodeBatchCommandFactory = ({reload}) => ({
    key: 'refresh',
    label: t('刷新'),
    icon: <ReloadOutlined/>,
    dividerBefore: true,
    onClick: () => void reload(),
    execute: async () => {
        await reload();
        return t('已刷新订单计划节点(分批)');
    },
});
