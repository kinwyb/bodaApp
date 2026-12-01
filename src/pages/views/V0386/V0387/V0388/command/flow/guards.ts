import type {DyOrderList} from '@/api/schemas/plm/dyOrder.ts';
import type {DyOrderListCommandContext} from '../types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 审核 / 签字这类「一对反向操作」共用同一套前置校验。
 *
 * 旧系统的提示语逐条照搬 —— 这些话术业务已经用了几年，
 * 换了措辞反而会被当成需求变更。
 */
export function assertFlowable(
    row: DyOrderList | null,
    action: 'audit' | 'sign',
    message: DyOrderListCommandContext['message'],
): row is DyOrderList {
    if (!row) {
        void message.warning(t("没选中数据"));
        return false;
    }
    if (action === 'audit') {
        if (Number(row.Status) === 0) {
            void message.warning(t("打样单未发布"));
            return false;
        }
        if (row.IsSign) {
            void message.warning(t("打样单已签字"));
            return false;
        }
        return true;
    }
    if (!row.IsAudit) {
        void message.warning(t("打样单未审核!"));
        return false;
    }
    if (row.IsDispatch) {
        void message.warning(t("打样单已派工!"));
        return false;
    }
    return true;
}
