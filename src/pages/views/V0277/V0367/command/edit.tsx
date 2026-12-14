import {EditOutlined} from '@ant-design/icons';
import type {ProcessRouteMatrixCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';
import {V0367EditPowerID} from "@/pages/views/V0277/V0367/command/add.tsx";

const t = createPageTranslator("V0277_V0367");


/** 编辑：取选中的那一行，打开编辑表单 */
export const editCommand: ProcessRouteMatrixCommandFactory = ({message, activeRow, hasSelection, openForm}) => ({
    key: 'edit',
    label: t("编辑"),
    icon: <EditOutlined/>,
    disabled: !hasSelection,
    menuCode: V0367EditPowerID,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t("请先选中一份工艺路线矩阵"));
            return;
        }
        openForm('edit', activeRow);
    },
});
