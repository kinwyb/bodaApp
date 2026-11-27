import {PlusOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {MenuCommandFactory} from './types';

const t = createPageTranslator('V0017_V0185');

/**
 * 新增：把当前选中的功能作为父级，进入新增态（旧客户端 `addBtn_ItemClick`）。
 * 这里只清表单、开字段，真正落库要点「保存」。
 */
export const addCommand: MenuCommandFactory = ({canAdd, startAdd}) => ({
    key: 'add',
    label: t('新增'),
    icon: <PlusOutlined/>,
    disabled: !canAdd,
    onClick: startAdd,
});
