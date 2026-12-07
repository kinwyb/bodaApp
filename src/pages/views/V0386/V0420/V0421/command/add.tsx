import {PlusOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {PartCommandFactory} from './types';

const t = createPageTranslator('V0386_V0420_V0421');

export const v0421EditPowerID = '069385A6-1661-4295-8242-6665C970294A' //编辑器权限

/**
 * 新增部件：打开空白弹窗。
 *
 * 旧站把「新建」放在查询条左边；本项目统一放命令条第一个 —— 位置变了，
 * 行为不变：弹窗里填编码 + 名称，确定才入库。
 */
export const addCommand: PartCommandFactory = ({openForm}) => ({
    key: 'add',
    label: t('新增'),
    icon: <PlusOutlined/>,
    menuCode: v0421EditPowerID,
    onClick: () => openForm('add', null),
});
