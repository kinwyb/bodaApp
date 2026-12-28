import {CloseOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import {V0311_EDIT_POWER_ID} from './power';
import type {PlanOrderNodeCommandFactory} from './types';

const t = createPageTranslator('V0253_V0311');

/** 取消编辑：退出编辑态（旧客户端 `cancelBtn_ItemClick`：CloseEditor + ReadOnly = true） */
export const cancelEditCommand: PlanOrderNodeCommandFactory = (ctx) => ({
    key: 'cancelEdit',
    label: t('取消编辑'),
    icon: <CloseOutlined/>,
    disabled: !ctx.editing,
    menuCode: V0311_EDIT_POWER_ID,
    onClick: () => ctx.cancelEdit(),
});
