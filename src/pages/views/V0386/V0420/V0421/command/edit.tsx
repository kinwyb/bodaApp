import {EditOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {PartCommandFactory} from './types';

const t = createPageTranslator('V0386_V0420_V0421');

/**
 * 编辑部件：把当前激活行带进弹窗。
 *
 * 作用于**激活行**（鼠标最后点选的那一行），与旧站表格里那一行的编辑按钮等价。
 */
export const editCommand: PartCommandFactory = ({activeRow, openForm, message}) => ({
    key: 'edit',
    label: t('编辑'),
    icon: <EditOutlined/>,
    permission: '编辑',
    disabled: !activeRow,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t('请先选择要编辑的部件'));
            return;
        }
        openForm('edit', activeRow);
    },
});
