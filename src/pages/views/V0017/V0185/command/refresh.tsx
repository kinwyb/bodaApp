import {ReloadOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {MenuCommandFactory} from './types';

const t = createPageTranslator('V0017_V0185');

/**
 * 刷新：重新取整棵功能树（旧客户端 `refreshBtn_ItemClick` 只调 LoadData，不重取权限菜单）。
 * 这一页没有查询条，刷新必须保留，否则想拿最新数据只能关掉页签重开。
 */
export const refreshCommand: MenuCommandFactory = ({reload}) => ({
    key: 'refresh',
    label: t('刷新'),
    icon: <ReloadOutlined/>,
    onClick: () => void reload(),
});
