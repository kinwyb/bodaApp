import {CopyOutlined} from '@ant-design/icons';
import type {ProcessRouteMatrixCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';
import {V0367EditPowerID} from "@/pages/views/V0277/V0367/command/add.tsx";

const t = createPageTranslator("V0277_V0367");


/** 复制：以选中的那一行为底稿新建（提交时不带主键，落成一份新矩阵） */
export const copyCommand: ProcessRouteMatrixCommandFactory = ({message, activeRow, hasSelection, openForm}) => ({
    key: 'copy',
    label: t("复制"),
    icon: <CopyOutlined/>,
    disabled: !hasSelection,
    menuCode: V0367EditPowerID,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t("请先选中一份工艺路线矩阵"));
            return;
        }
        openForm('copy', activeRow);
    },
});
