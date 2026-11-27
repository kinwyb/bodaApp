import {DownOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {MenuCommandFactory} from './types';

const t = createPageTranslator('V0017_V0185');

/**
 * 下移：把**后一个同级节点**改 SortIndex 后重新保存，再把当前节点挪后一格
 * （旧客户端 `nextBtn_ItemClick` 改的是 nextMenu 的 SortIndex，照原样搬）。
 */
export const downCommand: MenuCommandFactory = ({canMoveDown, move}) => ({
    key: 'down',
    label: t('下移'),
    icon: <DownOutlined/>,
    disabled: !canMoveDown,
    onClick: () => void move('down'),
});
