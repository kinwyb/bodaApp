import {AuditOutlined} from '@ant-design/icons';
import type {ProcessRouteMatrixCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0277_V0367");

/** 旧客户端「审核」按钮的权限 GUID（菜单树 V0277_V0367_V0373） */
export const V0367AuditPowerID = '7E04FB91-AEF0-432A-BB56-400980EDBE06';

/**
 * 审核：打开工序明细审核弹窗。
 *
 * 与旧客户端一致，只有选中矩阵的工序明细真正加载出来后才可点 ——
 * 明细为空时打开一个没有勾选项的弹窗没有意义。
 */
export const auditCommand: ProcessRouteMatrixCommandFactory = ({
    message,
    activeRow,
    hasSelection,
    hasAuditRows,
    openAudit,
}) => ({
    key: 'audit',
    label: t("审核"),
    icon: <AuditOutlined/>,
    dividerBefore: true,
    disabled: !hasSelection || !hasAuditRows,
    menuCode: V0367AuditPowerID,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t("请先选中一份工艺路线矩阵"));
            return;
        }
        if (!hasAuditRows) {
            void message.warning(t("当前矩阵还没有可审核的工序明细"));
            return;
        }
        openAudit();
    },
});
