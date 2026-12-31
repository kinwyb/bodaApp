import {UserAddOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {UserCommandFactory} from './types';

const t = createPageTranslator('V0017_V0037');

/** 新增用户（旧客户端 `newUserBtn_ItemClick`）：打开空白的「用户新增」弹窗 */
export const addCommand: UserCommandFactory = ({openDialog}) => ({
    key: 'add',
    label: t('新增用户'),
    icon: <UserAddOutlined/>,
    onClick: () => openDialog('edit', null),
});
