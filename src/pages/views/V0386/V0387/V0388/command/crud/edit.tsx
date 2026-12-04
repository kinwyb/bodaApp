import {EditOutlined} from '@ant-design/icons';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';
import {dyOrderEditPowerID} from "@/pages/views/V0386/V0387/V0388/command/crud/add.tsx";

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 编辑。
 *
 * 唯一的硬限制：**已审核的单据不能改**（旧系统同样的提示语）。
 * 已派工不拦编辑 —— 派工的锁在「难度系数」上，不在这里。
 */
export const editCommand: DyOrderListCommandFactory = ({activeRow, openForm, message}) => ({
    key: 'edit',
    label: t("编辑"),
    icon: <EditOutlined/>,
    disabled: !activeRow,
    dividerBefore: true,
    menuCode: dyOrderEditPowerID,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t("没选中数据"));
            return;
        }
        if (activeRow.IsAudit) {
            void message.warning(t("打样单已审核，不可以编辑"));
            return;
        }
        openForm('edit', activeRow);
    },
});
