import {EditOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {UserCommandFactory} from './types';

const t = createPageTranslator('V0017_V0037');

/** 编辑（旧客户端 `editUserBtn_ItemClick`）：带出选中行的「用户编辑」弹窗 */
export const editCommand: UserCommandFactory = ({activeRow, openDialog}) => ({
    key: 'edit',
    label: t('编辑'),
    icon: <EditOutlined/>,
    disabled: !activeRow,
    onClick: () => {
        if (activeRow) openDialog('edit', activeRow);
    },
});
