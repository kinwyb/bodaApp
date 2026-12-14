import {FileAddOutlined} from '@ant-design/icons';
import type {ProcessRouteMatrixCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0277_V0367");

export const V0367EditPowerID = '12F9D2BF-1282-458D-9191-2F7659F3CE4D'


/**
 * 新增：打开空白的矩阵表单。
 *
 * 没有 `menuCode`：工艺路线矩阵的菜单权限编码还没拿到（包装 BOM 那边是后端给的 GUID），
 * 先不做按钮级权限 —— 菜单本身已经挡了一层。等后端给出编码，只补这一个字段。
 */
export const addCommand: ProcessRouteMatrixCommandFactory = ({openForm}) => ({
    key: 'add',
    label: t("新增"),
    icon: <FileAddOutlined/>,
    menuCode: V0367EditPowerID,
    onClick: () => openForm('add', null),
});
