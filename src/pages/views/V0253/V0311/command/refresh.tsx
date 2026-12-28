import {ReloadOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {PlanOrderNodeCommandFactory} from './types';

const t = createPageTranslator('V0253_V0311');

/**
 * 刷新：重新查库。
 *
 * 本页没有查询条（条件只有环境），刷新是用户拿最新数据的唯一入口 —— 必须迁
 * （见 `docs/命令条用法.md` 3.0.1）。
 */
export const refreshCommand: PlanOrderNodeCommandFactory = ({reload}) => ({
    key: 'refresh',
    label: t('刷新'),
    icon: <ReloadOutlined/>,
    dividerBefore: true,
    onClick: () => void reload(),
    execute: async () => {
        await reload();
        return '已刷新订单计划节点';
    },
});
