import {CopyOutlined} from '@ant-design/icons';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';
import {dyOrderEditPowerID} from "@/pages/views/V0386/V0387/V0388/command/crud/add.tsx";

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 复制打样单。
 *
 * 与编辑的区别在表单侧：清主键、清打样师、交期推到 8 天后、颜色数量原样带过来。
 * 旧系统复制不受「已审核」限制（审核过的单经常要复制成新单），这里保持一致。
 */
export const copyCommand: DyOrderListCommandFactory = ({activeRow, openForm, message}) => ({
    key: 'copy',
    label: t("复制"),
    icon: <CopyOutlined/>,
    disabled: !activeRow,
    menuCode: dyOrderEditPowerID,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t("没选中数据"));
            return;
        }
        openForm('copy', activeRow);
    },
});
