import {CloseOutlined, EditOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import {V0325_EDIT_POWER_ID} from './power';
import type {PlanOrderNodeBatchCommandFactory} from './types';

const t = createPageTranslator('V0253_V0325');

/**
 * 编辑 / 取消编辑：旧客户端只有一个 `editBtn`，点一次进入编辑态并把标题改成「取消编辑」，
 * 再点一次退出（`OptionsBehavior.ReadOnly` 与 `Editable` 同步切换）。
 */
export const editCommand: PlanOrderNodeBatchCommandFactory = (ctx) => ({
    key: 'edit',
    label: ctx.editing ? t('取消编辑') : t('编辑'),
    icon: ctx.editing ? <CloseOutlined/> : <EditOutlined/>,
    menuCode: V0325_EDIT_POWER_ID,
    onClick: () => ctx.toggleEdit(),
});
