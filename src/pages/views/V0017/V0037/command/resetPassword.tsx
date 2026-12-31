import {KeyOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {UserCommandFactory} from './types';

const t = createPageTranslator('V0017_V0037');

/** 重置密码（旧客户端 `resetPwdBtn_ItemClick`）：打开「{工号}密码重置」弹窗 */
export const resetPasswordCommand: UserCommandFactory = ({activeRow, openDialog}) => ({
    key: 'resetPassword',
    label: t('重置密码'),
    icon: <KeyOutlined/>,
    disabled: !activeRow,
    dividerBefore: true,
    onClick: () => {
        if (activeRow) openDialog('changePassword', activeRow);
    },
});
