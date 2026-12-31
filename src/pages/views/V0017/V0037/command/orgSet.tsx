import {ApartmentOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {UserCommandFactory} from './types';

const t = createPageTranslator('V0017_V0037');

/**
 * 分配组织（旧客户端 `barLargeButtonItem1_ItemClick` → `UserAccountOrgSet`）。
 *
 * 超级管理员工号 000000 不能分配组织：旧客户端直接禁用这个按钮并在点击里再判一次，
 * 这里把同一条规则收在 `canOrgSet` 上。
 */
export const orgSetCommand: UserCommandFactory = ({activeRow, canOrgSet, openDialog}) => ({
    key: 'orgSet',
    label: t('分配组织'),
    icon: <ApartmentOutlined/>,
    disabled: !canOrgSet,
    dividerBefore: true,
    onClick: () => {
        if (activeRow && canOrgSet) openDialog('orgSet', activeRow);
    },
});
