/**
 * 销售报价 / 财务报价详情页的固定候选项（照旧站 `salesQuotationDetail` 的 data 原样搬）。
 *
 * 这些是**页面写死的字典**，不是后端下发的：旧站就是常量数组，
 * 所以不要改成接口查询 —— 变更要跟着版本走。
 */

/** 生产基地 */
export const WORK_PLACES = ['义乌基地', '越南基地', '义乌基地+越南基地'];

/** 样品类别 */
export const DESIGN_TYPES = ['开发样', '产前样', '全码样', '销售样', '确认样'];

/** 产品类别 */
export const PRODUCT_TYPES = ['OEM', 'ODM', 'OBM'];

/** 织造难度系数（大身） */
export const ND_LIST = ['12', '13', '15', '16', '16.5', '17'];

/** 缝制倍率 */
export const SEW_POWER_OPTIONS = ['1.3', '1.4', '1.5', '1.6', '1.7', '1.8', '1.9', '2'];

/** 检验 / 生产管理费（同一个候选表） */
export const RATE_OPTIONS = ['0.1', '0.15', '0.3'];

/**
 * 难度系数 → 工时与价格（旧站 `zhizaoPrice`）。
 *
 * 用在两处：`每天产量 = 3600 × Hours / 下机工时`、`织造工资 = Price / (3600 × Hours / 下机工时)`。
 */
export const ND_HOURS: ReadonlyArray<{ND: number; Price: number; Hours: number}> = [
    {ND: 12, Price: 66, Hours: 22},
    {ND: 13, Price: 70, Hours: 21},
    {ND: 15, Price: 72, Hours: 21},
    {ND: 16, Price: 74, Hours: 20},
    {ND: 16.5, Price: 80, Hours: 19},
    {ND: 17, Price: 108, Hours: 15},
];

/** 机型 → 制造费用（FeeOne = 常规，FeeTwo = 原料配比 7 时） */
export const MACHINE_FEES: ReadonlyArray<{MachineSize: number; FeeOne: number; FeeTwo: number}> = [
    {MachineSize: 12, FeeOne: 400, FeeTwo: 500},
    {MachineSize: 13, FeeOne: 400, FeeTwo: 500},
    {MachineSize: 14, FeeOne: 400, FeeTwo: 500},
    {MachineSize: 15, FeeOne: 400, FeeTwo: 500},
    {MachineSize: 16, FeeOne: 400, FeeTwo: 500},
    {MachineSize: 17, FeeOne: 450, FeeTwo: 550},
    {MachineSize: 18, FeeOne: 550, FeeTwo: 650},
    {MachineSize: 19, FeeOne: 650, FeeTwo: 750},
    {MachineSize: 20, FeeOne: 800, FeeTwo: 900},
    {MachineSize: 21, FeeOne: 900, FeeTwo: 1000},
];

/** 染色项目（点染色处理那格弹下拉，选中后带出颜色与单价） */
export const DYE_ITEMS: ReadonlyArray<{ProjectName: string; ColorRate: string; Price: number}> = [
    {ProjectName: '基础染色', ColorRate: '浅色', Price: 7},
    {ProjectName: '基础染色', ColorRate: '中色', Price: 9},
    {ProjectName: '基础染色', ColorRate: '深色', Price: 11},
    {ProjectName: 'HL吸排', ColorRate: '', Price: 1},
    {ProjectName: '普通吸排', ColorRate: '', Price: 0.5},
    {ProjectName: '抗静电', ColorRate: '', Price: 0.5},
    {ProjectName: '抗起球', ColorRate: '', Price: 0.5},
    {ProjectName: '无水印', ColorRate: '', Price: 1},
    {ProjectName: '去油', ColorRate: '', Price: 2},
    {ProjectName: '抗黄', ColorRate: '', Price: 0.5},
    {ProjectName: '高温抗黄', ColorRate: '', Price: 2},
    {ProjectName: '优养盾抑菌', ColorRate: '', Price: 1.5},
];

/**
 * 染色处理下拉的候选（按项目名去重；旧站是弹窗里选一行，这里用格子里的下拉）。
 *
 * 「基础染色」在旧站有浅色 / 中色 / 深色三条同价不同色，选中项目后颜色与单价仍可手改，
 * 所以下拉只列项目名，默认带出第一条的取值。
 */
export const DYE_OPTIONS = Array.from(
    new Map(DYE_ITEMS.map((item) => [item.ProjectName, item])).values(),
).map((item) => ({
    value: item.ProjectName,
    label: item.ProjectName,
    item,
}));

/** 其他费用项目 */
export const OTHER_ITEMS = ['预蒸定型', '经费/运费', '测试费', '验货费', '其他'];

/** 汇率（旧站写死 6.85，用在「费用合计」的美元换算展示） */
export const EXCHANGE_RATE = 6.85;

/**
 * 表格里数字列的显示格式：固定 4 位小数（旧站所有成本都是 `toFixed(4)`）。
 *
 * 空值显示空白，不要显示 `0.0000` —— 没算过的格子看起来「有值」更容易误判。
 */
export function formatCost(value: unknown): string {
    if (value === null || value === undefined || value === '') return '';
    const num = Number(value);
    return Number.isFinite(num) ? num.toFixed(4) : '';
}
