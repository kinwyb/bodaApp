import {RollbackOutlined} from '@ant-design/icons';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");

const dispatchPowerID = '14293BAC-BB69-4CF8-88F9-CC52B86F0ADC' //派工权限ID

/** 收回派工：只有已派工的单据可点 */
export const revokeDispatchCommand: DyOrderListCommandFactory = ({activeRow, message, reload}) => ({
    key: 'revokeDispatch',
    label: t("收回派工"),
    icon: <RollbackOutlined/>,
    disabled: !activeRow?.IsDispatch,
    menuCode: dispatchPowerID,
    onClick: async () => {
        if (!activeRow) {
            void message.warning(t("没选中数据"));
            return;
        }
        if (!activeRow.IsDispatch) {
            void message.warning(t("打样单未派工"));
            return;
        }
        try {
            await dyOrderFlowApi.revokeDispatch(activeRow.DyOrderID);
            void message.success(t("收回成功"));
            await reload();
        } catch (error) {
            void message.error(ErrorMessage(error, t('收回失败')));
        }
    },
});
