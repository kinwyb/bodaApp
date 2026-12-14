import {PlusOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import {PLMStyleEditPowerID} from '../types';
import type {StyleListCommandFactory} from './types';

const t = createPageTranslator('V0386_V0420_V0438');

/**
 * 创建款式：新开一个详情页签（`type=add`）。
 *
 * 旧站把「创建款式」放在查询条左边；本项目统一放命令条第一个。
 * 页签用固定 tabKey，重复点只激活同一张「创建款式」页签，不会堆出一排空白页。
 */
export const createCommand: StyleListCommandFactory = ({openCreate}) => ({
    key: 'create',
    label: t('创建款式'),
    icon: <PlusOutlined/>,
    type: 'primary',
    menuCode: PLMStyleEditPowerID,
    onClick: openCreate,
});
