import {EditOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {PartCommandFactory} from './types';
import {v0421EditPowerID} from "@/pages/views/V0386/V0420/V0421/command/add.tsx";

const t = createPageTranslator('V0386_V0420_V0422');

/**
 * 编辑部位：把当前激活行带进弹窗。
 *
 * 作用于**激活行**（鼠标最后点选的那一行），与旧站表格里那一行的编辑按钮等价。
 */
export const editCommand: PartCommandFactory = ({activeRow, openForm, message}) => ({
    key: 'edit',
    label: t('编辑'),
    icon: <EditOutlined/>,
    menuCode: v0421EditPowerID,
    disabled: !activeRow,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t('请先选择要编辑的部位'));
            return;
        }
        openForm('edit', activeRow);
    },
});
