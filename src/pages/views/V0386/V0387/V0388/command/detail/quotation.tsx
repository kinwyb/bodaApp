import {DollarCircleOutlined} from '@ant-design/icons';
import type {DyOrderDetailCommandFactory} from '../detailTypes';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 发起报价（详情页专属）。
 *
 * 旧系统只在 `CreateTime > 2026-04-15` 的单上显示——那是这个功能上线的日期，
 * 早于它的历史单没有报价流程。这里保留同样的门槛，避免对老单发出无效请求。
 * 真正的「有没有产生任务」校验（IsSign）在弹窗里做，与旧系统一致。
 */
const QUOTATION_ENABLED_FROM = '2026-04-15';

export const quotationCommand: DyOrderDetailCommandFactory = ({activeRow, openDialog, message}) => {
    const available = Boolean(activeRow && String(activeRow.CreateTime ?? '') > QUOTATION_ENABLED_FROM);
    return {
        key: 'quotation',
        label: t("发起报价"),
        icon: <DollarCircleOutlined/>,
        disabled: !available,
        disabledReason: activeRow && !available
            ? t('该单据创建时间早于报价功能上线日期')
            : undefined,
        onClick: () => {
            if (!activeRow) {
                void message.warning(t("这张单的详情还没加载完"));
                return;
            }
            if (!available) {
                void message.warning(t("该单据不支持发起报价"));
                return;
            }
            openDialog('quotation');
        },
    };
};
