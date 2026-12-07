import {PlusOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {PartCommandFactory} from './types';

const t = createPageTranslator('V0386_V0420_V0422');

/**
 * 新增部位：打开空白弹窗。
 *
 * 旧站把「新建」放在查询条左边；本项目统一放命令条第一个 —— 位置变了，
 * 行为不变：弹窗里填编码 + 名称，确定才入库。
 */
export const addCommand: PartCommandFactory = ({openForm}) => ({
    key: 'add',
    label: t('新增'),
    icon: <PlusOutlined/>,
    // 权限名取菜单里的按钮名；本菜单没配按钮节点时页面会退化成「按钮都显示」（见 index.tsx）
    permission: '新增',
    onClick: () => openForm('add', null),
});
