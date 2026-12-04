import {EditOutlined} from '@ant-design/icons';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';
import {assertFlowable} from './guards';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");

const signPowerID = 'BEAFF077-FFCD-4D6E-85B8-CA2C1C01B4E1' //签字权限ID

/**
 * 签字 / 取消签字。
 *
 * 序：发布 → 审核 → 签字 → 派工。所以签字要求「已审核且未派工」，
 * 派工之后要取消签字得先收回派工。
 */
export const signCommand: DyOrderListCommandFactory = ({activeRow, message, reload}) => {
    const run = async (isSign: boolean) => {
        const row = activeRow;
        if (!assertFlowable(row, 'sign', message)) return;
        try {
            await dyOrderFlowApi.sign(row.DyOrderID, isSign);
            void message.success(isSign ? t('签字成功') : t('取消签字成功'));
            await reload();
        } catch (error) {
            void message.error(ErrorMessage(error, t('操作失败')));
        }
    };

    return {
        key: 'sign',
        label: t("签字"),
        icon: <EditOutlined/>,
        disabled: !activeRow,
        menuCode: signPowerID,
        children: [
            {key: 'sign.confirm', label: t("签字"), icon: null, menuCode: signPowerID, onClick: () => void run(true)},
            {
                key: 'sign.cancel',
                label: t("取消签字"),
                icon: null,
                menuCode: signPowerID,
                onClick: () => void run(false)
            },
        ],
    };
};
