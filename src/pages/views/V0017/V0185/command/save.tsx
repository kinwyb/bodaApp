import {SaveOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {MenuCommandFactory} from './types';

const t = createPageTranslator('V0017_V0185');

/**
 * 保存：把右侧表单提交到 `/power/desktopMenu`（新增与修改同一个接口）。
 * 校验、提示、重新取整棵树都在页面的 `save()` 里，命令与界面桥共用同一条路径。
 */
export const saveCommand: MenuCommandFactory = ({canSave, save}) => ({
    key: 'save',
    label: t('保存'),
    icon: <SaveOutlined/>,
    disabled: !canSave,
    onClick: () => void save(),
});
