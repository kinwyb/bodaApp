import {MedicineBoxOutlined} from '@ant-design/icons';
import type {DyOrderDetailCommandFactory} from '../detailTypes';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


const dyeCheckPowerID = '4616747B-790D-4212-8200-020E82B64249' //染色师傅意见权限ID

/**
 * 染色师傅意见（详情页专属）。
 *
 * 旧系统无条件显示这个按钮；这里也一直显示——是否已有意见由弹窗自己查详情决定。
 */
export const dyeCheckCommand: DyOrderDetailCommandFactory = ({activeRow, openDialog, message}) => ({
    key: 'dyeCheck',
    label: t("染色师傅意见"),
    icon: <MedicineBoxOutlined/>,
    disabled: !activeRow,
    dividerBefore: true,
    menuCode: dyeCheckPowerID,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t("这张单的详情还没加载完"));
            return;
        }
        openDialog('dyeCheck');
    },
});
