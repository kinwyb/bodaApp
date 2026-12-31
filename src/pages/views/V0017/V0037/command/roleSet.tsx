import {TeamOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {UserCommandFactory} from './types';

const t = createPageTranslator('V0017_V0037');

/** 分配角色（旧客户端 `roleSetBtn_ItemClick`）：打开「{工号}角色设置」弹窗 */
export const roleSetCommand: UserCommandFactory = ({activeRow, openDialog}) => ({
    key: 'roleSet',
    label: t('分配角色'),
    icon: <TeamOutlined/>,
    disabled: !activeRow,
    onClick: () => {
        if (activeRow) openDialog('roleSet', activeRow);
    },
});
