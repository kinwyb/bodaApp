/**
 * 打样单页面的固定字典与业务常量。
 *
 * 这里的 GUID 是旧系统（智杰 MES）写死在页面里的样品类别 ID，业务上就是对
 * 这几个固定类别做特判（要不要订单号、要不要附件、能不能特殊设置）。
 * **不要按名字猜**：样品类别是后端字典表自由维护的，名字会改，ID 不变。
 */

/** 需要单独识别的样品类别 */
export const SIMPLE_TYPE_ID = {
    /** 缝制样：不允许维护难度系数和打样师 */
    SEW: 'EBAF88C2-7763-4B2E-BFCD-0279C518407F',
    /** 辅料染色样：不允许维护难度系数，且只有研发文员（角色 116）能新增 */
    DYE_MATERIAL: '0DD560FC-7CDD-4E0B-BC4B-AA2EA8BF2E48',
} as const;

/** 允许「特殊设置」的样品类别（旧代码 teshuTypeID） */
export const SPECIAL_SETTING_TYPE_IDS: readonly string[] = [
    'EBAF88C2-7763-4B2E-BFCD-0279C518407F',
    '0DD560FC-7CDD-4E0B-BC4B-AA2EA8BF2E48',
    'B56019D0-4125-4012-9CE1-6BA1377D66B1',
    '47A20932-D6FD-42C1-8DC1-B653D79E67EF',
    '306F5639-5EC8-46D1-B8D0-719DFF9FD1C9',
    'D257AB70-5373-4B21-B161-6DD92B1A69B0',
    '5BC7A042-F934-40E7-81F0-806D5B46E1B9',
    'C61D782E-D4DB-4A30-A313-982F4ED63359',
    'BC797E6D-456F-4A6F-B8ED-56DA96D16C67',
];

/** 这几类样品必须填订单号（旧代码 orderType） */
export const REQUIRE_ORDER_CODE_TYPE_IDS: readonly string[] = [
    '4C18392C-C5D5-4C4A-9985-357CD686C2B8',
    '5254D664-E371-45A6-BC29-4190FCCB709C',
    '40FB0D55-7EE1-4F4D-9D0A-C8E9601F6B79',
    'CC30B646-71E5-4B00-9BC9-E2423DEF9B02',
    '807D36E2-E1A6-4B20-967B-EC81C76DF75E',
    '0CA8DC88-7004-44F1-A804-29B165AD9353',
];

/**
 * 免上传附件的样品类别（旧代码 simpleValue）。
 * 提示语原文：「除打色筒布，颜色样，面料样，测试样，不需要上传附件外，其余样品类别必须上传附件」
 */
export const ATTACHMENT_EXEMPT_TYPE_IDS: readonly string[] = [
    '6BC8A1A4-1D44-45CD-9AB4-41D03BF49CA6',
    'FE41D756-BA91-42A9-951E-A720C855530D',
    '4847582C-32AF-4DD6-B936-0945565517F2',
    '5F85D591-27AE-4304-80F9-E3637CF512F4',
    '2432259E-28F0-4772-8FF6-D0F6F55AF62D',
    'B56019D0-4125-4012-9CE1-6BA1377D66B1',
];

/**
 * 角色码。旧系统靠 `userInfo.RoleIDs` 里是否含这几个值来决定按钮显隐。
 * 新系统的 `UserInfo.RoleIDs` 结构一致，先沿用；若角色体系调整，改这里即可。
 */
export const ROLE_ID = {
    /** 隐藏列表的「未审核」勾选框 */
    HIDE_UNAUDITED_FILTER: '71',
    /** 特殊设置、辅料染色样新增 */
    RND_CLERK: '116',
    /** 指派 TD */
    ASSIGN_TD: '124',
    /** 研发计划交期、打样加急 */
    RND_MANAGER: '125',
} as const;

/** 超级管理员工号（旧系统用这个值判超管，与 `UserInfo.EmpID` 同名同义） */
export const SUPER_ADMIN_EMP_ID = '000000';

/** 样品等级 */
export const YP_LEVEL_LABELS: Record<string, string> = {
    '1': '常规款',
    '2': '精品款',
};

/** 品质确认结果：1=不合格，2=合格 */
export const CHECK_STATUS_LABELS: Record<string, string> = {
    '1': '不合格',
    '2': '合格',
};

/** 品质确认的类型（对应后端 checkType） */
export const CHECK_TYPE = {
    /** 打样核板 */
    BOARD: 1,
    /** TD 确认品质 */
    TD: 2,
    /** 客户确认品质 */
    CUSTOMER: 3,
} as const;

/** 质检问题类别：TD 确认品质与异常记录用 */
export const QA_QUESTION_TYPES = ['织造问题', '染色问题', '缝制问题', '原料问题', '辅料问题'] as const;

/** 染色师傅意见的两个固定问题项 */
export const DYE_CHECK_QUESTIONS = [
    '光照色牢度是否能达客要求',
    '水洗色牢度是否能达客要求',
] as const;

/** 生产基地枚举（旧表单是单选） */
export const WORK_PLACES = ['义乌基地', '越南基地'] as const;

/**
 * 旧系统写死在报价通知收件人里的 6 个工号（打样师之外的人）。
 * 通知时再拼上打样师本人的工号（按姓名从员工表查）。
 */
export const EXTRA_NOTIFY_EMPLOYEES = ['000125', '016658', '000731', '000075', '017212', '023490'];

/**
 * 更新辅料（详情页「更新辅料」按钮，旧系统仅已审核单据显示）。
 *
 * 编辑区复用表单里的 `SewItemsTable`（GridTable，四列内联编辑 + 行右键菜单）。
 * 该控件是「挂载时读一次 value」的，所以弹窗 `destroyOnHidden` 才会重新读到最新值；
 * 别改成 `forceRender` 之类保留实例的写法，否则会显示上一次的辅料。
 *
 * 保存后额外发一条通知给旧系统写死的两个工号（022206 / 009846）——
 * 与旧系统 `saveUpateContent` 行为一致。
 */
export const SEWITEM_NOTIFY_EMPLOYEES = '022206,009846';
