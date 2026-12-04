import {ScheduleOutlined} from '@ant-design/icons';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


const dispatchPowerID = '14293BAC-BB69-4CF8-88F9-CC52B86F0ADC' //派工权限ID

/**
 * 派工。
 *
 * 派工要求先维护「难度系数」和「打样师」—— 这两个字段决定派给谁、算多少工钱，
 * 缺任何一个后端都会拒。旧系统在点派工时逐条提示，这里保持同样的顺序。
 */
export const dispatchCommand: DyOrderListCommandFactory = ({activeRow, message, reload}) => ({
    key: 'dispatch',
    label: t("派工"),
    icon: <ScheduleOutlined/>,
    disabled: !activeRow,
    dividerBefore: true,
    menuCode: dispatchPowerID,
    onClick: async () => {
        if (!activeRow) {
            void message.warning(t("没选中数据"));
            return;
        }
        if (!activeRow.DiffcultyName) {
            void message.warning(t("维护难度系数"));
            return;
        }
        if (!activeRow.DyUser) {
            void message.warning(t("维护打样师"));
            return;
        }
        try {
            await dyOrderFlowApi.dispatch(activeRow.DyOrderID);
            void message.success(t("派工成功"));
            await reload();
        } catch (error) {
            void message.error(ErrorMessage(error, t('派工失败')));
        }
    },
});
