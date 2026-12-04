import {PlusOutlined} from '@ant-design/icons';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");

export const dyOrderEditPowerID = 'D4E3AF90-C653-45AD-A291-CC23E32536D9' //打样单编辑权限

/** 新增打样单：不依赖选中行 */
export const addCommand: DyOrderListCommandFactory = ({openForm}) => ({
    key: 'add',
    label: t("新增"),
    icon: <PlusOutlined/>,
    menuCode: dyOrderEditPowerID,
    onClick: () => openForm('add', null),
});
