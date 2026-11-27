import {UpOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {MenuCommandFactory} from './types';

const t = createPageTranslator('V0017_V0185');

/**
 * 上移：把当前节点改 SortIndex 后重新保存，并挪到同级前一个位置
 * （旧客户端 `preBtn_ItemClick`）。禁用条件由页面按 `PrevNode` 算好。
 */
export const upCommand: MenuCommandFactory = ({canMoveUp, move}) => ({
    key: 'up',
    label: t('上移'),
    icon: <UpOutlined/>,
    disabled: !canMoveUp,
    onClick: () => void move('up'),
});
