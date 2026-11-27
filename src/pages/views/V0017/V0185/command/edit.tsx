import {EditOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {MenuCommandFactory} from './types';

const t = createPageTranslator('V0017_V0185');

/**
 * 编辑：表单带出当前节点的值并解锁字段（旧客户端 `editBtn_ItemClick`）。
 * 旧客户端在这里把当前菜单转成一份 saveRequest 草稿，React 侧的等价物是 editor = edit + 表单值。
 */
export const editCommand: MenuCommandFactory = ({canEdit, startEdit}) => ({
    key: 'edit',
    label: t('编辑'),
    icon: <EditOutlined/>,
    disabled: !canEdit,
    onClick: startEdit,
});
