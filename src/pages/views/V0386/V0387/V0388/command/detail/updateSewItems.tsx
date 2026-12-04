import {HddOutlined} from '@ant-design/icons';
import type {DyOrderDetailCommandFactory} from '../detailTypes';

import {createPageTranslator} from '@/i18n';
import {dyOrderEditPowerID} from "@/pages/views/V0386/V0387/V0388/command/crud/add.tsx";

const t = createPageTranslator("V0386_V0387_V0388");

/**
 * 更新辅料（详情页专属）。
 *
 * 旧系统只在 `IsAudit`（已审核）时显示——审核后的单不能走表单编辑，
 * 但辅料允许单独更新，所以留了这一个口子。这里保留同样的门槛：
 * 未审核时命令禁用，并说明原因。
 */
export const updateSewItemsCommand: DyOrderDetailCommandFactory = ({activeRow, openDialog, message}) => ({
    key: 'updateSewItems',
    label: t("更新辅料"),
    icon: <HddOutlined/>,
    disabled: !activeRow || !activeRow.IsAudit,
    disabledReason: activeRow && !activeRow.IsAudit ? t('打样单未审核，不能更新辅料') : undefined,
    menuCode: dyOrderEditPowerID,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t("这张单的详情还没加载完"));
            return;
        }
        if (!activeRow.IsAudit) {
            void message.warning(t("打样单未审核，不能更新辅料"));
            return;
        }
        openDialog('updateSewItems');
    },
});
