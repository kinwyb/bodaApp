import {PlusOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {PartCommandFactory} from './types';
import {v0421EditPowerID} from "@/pages/views/V0386/V0420/V0421/command/add.tsx";

const t = createPageTranslator('V0386_V0420_V0422');

export const v0422EditPowerID = '55F42D85-0461-45A9-BBBC-DEA60D4460DC'; //编辑权限ID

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
    menuCode: v0421EditPowerID,
    onClick: () => openForm('add', null),
});
