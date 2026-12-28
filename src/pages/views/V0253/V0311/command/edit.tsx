import {EditOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import {V0311_EDIT_POWER_ID} from './power';
import type {PlanOrderNodeCommandFactory} from './types';

const t = createPageTranslator('V0253_V0311');

/**
 * 编辑：进入行内编辑态（旧客户端 `barLargeButtonItem1_ItemClick` 把 ReadOnly 置 false）。
 *
 * 权限两档（「编辑」|「编辑缝制分组」）由页面做或判断后再把允许的 MenuCode 挂到命令上
 * （见 index.tsx）；两个都没有时整条命令不出现。
 */
export const editCommand: PlanOrderNodeCommandFactory = (ctx) => ({
    key: 'edit',
    label: t('编辑'),
    icon: <EditOutlined/>,
    disabled: ctx.editing,
    menuCode: V0311_EDIT_POWER_ID,
    onClick: () => ctx.startEdit(),
});
