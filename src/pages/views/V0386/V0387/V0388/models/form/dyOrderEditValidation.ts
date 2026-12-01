import type {UserInfo} from '@/api/modules/login';
import {hasRole, ROLE_ID} from '@/services/dyOrder';
import {ATTACHMENT_EXEMPT_TYPE_IDS, REQUIRE_ORDER_CODE_TYPE_IDS, SIMPLE_TYPE_ID,} from '../../constants';
import type {DyOrderColorSize, DyOrderSewItem} from "@/api/schemas/plm/dyOrder.ts";
import {createPageTranslator} from '@/i18n';

const t = createPageTranslator('V0386_V0387_V0388');

/** 表单里能拿到的值（与 Form.Item 的 name 一一对应） */
export type DyOrderFormValues = {
    StyleCode: string;
    ProductName: string;
    SimpleTypeID: string;
    /** 下拉值是字符串（'1' 常规款 / '2' 精品款），与界面上 Select 的 option value 一致 */
    YPLevel?: string;
    WorkPlace?: string;
    ProductType?: string;
    OrderCode?: string;
    EndDate?: unknown;
    Ywy: string;
    YwyNo?: string;
    DyUser?: string;
    Customer?: string;
    CustomerMemo?: string;
    DyeMemo?: string;
    Memo?: string;
    SewMemo?: string;
    ExtendFile?: string;
    ExtendFileName?: string;
    Image?: string;
    ColorSize?: DyOrderColorSize[];
    SewItems?: DyOrderSewItem[];
};

/**
 * 保存前的业务校验。
 *
 * 顺序**照抄旧系统**（见旧 `saveData`）：先颜色数量，再辅料空白行、订单号、
 * 附件、样品等级、生产基地，最后才是辅料染色样的角色限制。
 * 顺序有意义 —— 用户一次只看到第一条错误，顺序变了就是另一种体验。
 *
 * 8 条必填（款号 / 款名称 / 样品类别 / 日期 / 业务员 / 样品等级 / 生产基地 / 产品类型）
 * 由 antd Form 的 rules 负责，这里不重复。
 *
 * @returns 出错时返回提示语，通过返回 null
 */
export function validateDyOrderForm(
    values: DyOrderFormValues,
    userInfo: UserInfo | null | undefined,
): string | null {
    const colorSize = values.ColorSize ?? [];
    if (colorSize.length === 0) return t('颜色,数量不能为空');

    const sewItems = values.SewItems ?? [];
    if (sewItems.length > 0 && sewItems.some((item) => !String(item.ItemType ?? '').trim())) {
        return t('缝制辅料类别空白行,请删除多余行');
    }

    const simpleTypeID = String(values.SimpleTypeID ?? '');
    if (REQUIRE_ORDER_CODE_TYPE_IDS.includes(simpleTypeID) && !String(values.OrderCode ?? '').trim()) {
        return t('请填写订单号');
    }

    if (!ATTACHMENT_EXEMPT_TYPE_IDS.includes(simpleTypeID) && !values.ExtendFile) {
        return t('您忘记上传附件了！');
    }

    if (!values.YPLevel) return t('选择样品等级');
    if (!String(values.WorkPlace ?? '').trim()) return t('选择生产基地');

    // 辅料染色样只能由研发文员（角色 116）或超管开单
    if (simpleTypeID === SIMPLE_TYPE_ID.DYE_MATERIAL
        && !userInfo?.IsSuperAdmin
        && !hasRole(userInfo, ROLE_ID.RND_CLERK)) {
        return t('辅料染色，由研发文员新增');
    }

    return null;
}
