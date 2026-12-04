import {AuditOutlined} from '@ant-design/icons';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';
import {assertFlowable} from './guards';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");

const auditPowerID = 'CFE3B96E-82C2-4022-86B3-EEFDE3DDEE10'

/**
 * 审核 / 取消审核。
 *
 * 做成下拉：主操作是审核，取消审核是反向操作，放一起避免误点。
 * 两道闸门（先发布才能审核、已签字不能再审核）见 `guards.ts`。
 */
export const auditCommand: DyOrderListCommandFactory = ({activeRow, message, reload}) => {
    const run = async (isAudit: boolean) => {
        const row = activeRow;
        if (!assertFlowable(row, 'audit', message)) return;
        try {
            await dyOrderFlowApi.audit(row.DyOrderID, isAudit);
            void message.success(isAudit ? t('审核成功') : t('取消审核成功'));
            await reload();
        } catch (error) {
            void message.error(ErrorMessage(error, t('操作失败')));
        }
    };

    return {
        key: 'audit',
        label: t("审核"),
        icon: <AuditOutlined/>,
        disabled: !activeRow,
        dividerBefore: true,
        menuCode: auditPowerID,
        children: [
            {key: 'audit.confirm', label: t("审核"), icon: null, menuCode: auditPowerID, onClick: () => void run(true)},
            {
                key: 'audit.cancel',
                label: t("取消审核"),
                icon: null,
                menuCode: auditPowerID,
                onClick: () => void run(false)
            },
        ],
    };
};
