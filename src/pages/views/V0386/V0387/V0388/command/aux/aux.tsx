import {
    AppstoreOutlined,
    BgColorsOutlined,
    DollarOutlined,
    ExperimentOutlined,
    FileProtectOutlined,
    SettingOutlined,
    UploadOutlined,
} from '@ant-design/icons';
import type {DyOrderList} from '@/api/schemas/plm/dyOrder.ts';
import {isSuperAdminOrHasRole, ROLE_ID} from '@/services/dyOrder';
import {SIMPLE_TYPE_ID, SPECIAL_SETTING_TYPE_IDS} from '../../constants';
import type {DyOrderListCommandContext, DyOrderListCommandFactory} from '../types';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


/**
 * 难度系数能不能改。
 *
 * 三条禁令都来自旧系统，逐条对齐：已派工 / 缝制样 / 辅料染色样。
 * 「辅料染色样」的提示语与「缝制样」不同，别合并成一句。
 */
function assertCanEditDifficulty(row: DyOrderList | null, message: DyOrderListCommandContext['message']): boolean {
    if (!row) {
        void message.warning(t("没选中数据"));
        return false;
    }
    if (row.IsDispatch) {
        void message.warning(t("打样单已派工,不可以编辑难度系数"));
        return false;
    }
    if (row.SimpleTypeID === SIMPLE_TYPE_ID.SEW) {
        void message.warning(t("缝制样,不需要编辑难度系数和师傅"));
        return false;
    }
    if (row.SimpleTypeID === SIMPLE_TYPE_ID.DYE_MATERIAL) {
        void message.warning(t("辅料染色样,不需要编辑难度系数和师傅"));
        return false;
    }
    return true;
}

/** 特殊设置能不能用：未派工 + 样品类别在白名单内 */
function assertCanSpecial(row: DyOrderList | null, message: DyOrderListCommandContext['message']): boolean {
    if (!row) {
        void message.warning(t("没选中数据"));
        return false;
    }
    if (row.IsDispatch) {
        void message.warning(t("打样单已派工,不可以编辑难度系数"));
        return false;
    }
    if (!SPECIAL_SETTING_TYPE_IDS.includes(String(row.SimpleTypeID ?? ''))) {
        void message.warning(t("不可特殊处理"));
        return false;
    }
    return true;
}

/**
 * 辅助功能下拉。
 *
 * 旧界面是一个 split-button 的 dropdown，里面塞了 14 个动作。这里保持「一个下拉」，
 * 但每个子项都是独立命令（有自己的守卫与提示语）—— 守卫写在这一层而不是命令条上，
 * 因为「难度系数」和「特殊设置」的限制条件完全不同。
 */
export const auxCommand: DyOrderListCommandFactory = ({activeRow, userInfo, message, openDialog}) => {
    const canSpecial = isSuperAdminOrHasRole(userInfo, ROLE_ID.RND_CLERK);

    const children = [
        {
            key: 'aux.uploadAttach',
            label: t("上传附件"),
            icon: <UploadOutlined/>,
            onClick: () => openDialog('uploadAttach'),
        },
        {
            key: 'aux.difficulty',
            label: t("难度系数"),
            icon: <ExperimentOutlined/>,
            onClick: () => {
                if (assertCanEditDifficulty(activeRow, message)) openDialog('difficulty');
            },
        },
        {
            key: 'aux.workPrice',
            label: t("维护工价"),
            icon: <DollarOutlined/>,
            onClick: () => openDialog('workPrice'),
        },
        {
            key: 'aux.boardCheck',
            label: t("打样核板"),
            icon: <FileProtectOutlined/>,
            onClick: () => openDialog('boardCheck'),
        },
        {
            key: 'aux.tdQuality',
            label: t("TD确认品质"),
            icon: <ExperimentOutlined/>,
            onClick: () => openDialog('tdQuality'),
        },
        {
            key: 'aux.customerQuality',
            label: t("客户确认品质"),
            icon: <FileProtectOutlined/>,
            onClick: () => openDialog('customerQuality'),
        },
        {
            key: 'aux.category',
            label: t("设置分类"),
            icon: <AppstoreOutlined/>,
            onClick: () => openDialog('category'),
        },
        {
            key: 'aux.tdPlate',
            label: t("TD/制版"),
            icon: <FileProtectOutlined/>,
            onClick: () => openDialog('tdPlate'),
        },
        // 只有研发文员（角色 116）或超管能看到「特殊设置」
        ...(canSpecial
            ? [{
                key: 'aux.special',
                label: t("特殊设置"),
                icon: <SettingOutlined/>,
                onClick: () => {
                    if (assertCanSpecial(activeRow, message)) openDialog('special');
                },
            }]
            : []),
        {
            key: 'aux.fabric',
            label: t("面料设置"),
            icon: <BgColorsOutlined/>,
            onClick: () => openDialog('fabric'),
        },
        {
            // 旧系统这里是个「查看报价申请」弹窗，但它是纯前端假数据（循环造 10 条），
            // 没有任何接口。先保留入口做占位，等后端给真实接口再补内容。
            key: 'aux.viewQuotation',
            label: t("查看报价申请"),
            icon: <DollarOutlined/>,
            onClick: () => openDialog('quotation'),
        },
    ];

    return {
        key: 'aux',
        label: t("辅助功能"),
        icon: <SettingOutlined/>,
        disabled: !activeRow,
        dividerBefore: true,
        children,
    };
};
