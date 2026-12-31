import {ReloadOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {UserCommandFactory} from './types';

const t = createPageTranslator('V0017_V0037');

/**
 * 刷新（旧客户端 `refreshBtn_ItemClick` → `UserLoad`）。
 *
 * 本页没有查询条：用户列表整表取回，筛选只是表格的前端过滤，
 * 不迁刷新的话用户想拿最新数据只能关掉页签重开。
 */
export const refreshCommand: UserCommandFactory = ({reload}) => ({
    key: 'refresh',
    label: t('刷新'),
    icon: <ReloadOutlined/>,
    dividerBefore: true,
    onClick: () => void reload(),
});
