/** 缝制工序详情里写死的候选项与计算规则（旧站 b9f7 模块原样照搬） */

import {API_BASE_URL} from '@/utils/runtime-config';

/** 难易度：比缝制工艺页多一个 A+ */
export const ND_LIST = ['A', 'B', 'C', 'D', 'A+', 'AA', 'AAA', 'AAA+', 'AAJY'];

/** 难易度 → 折算系数（秒/件，旧站 getchangeCalculate 的除数） */
const ND_FACTOR: Record<string, number> = {
    A: 22,
    B: 20,
    C: 18,
    D: 16,
    'A+': 25,
    AA: 25,
    AAA: 32,
    'AAA+': 35,
};

/**
 * 难易度 + 报价工价 → 测试 S/PC。
 *
 * 旧站只在两者都有值时算，没有难度系数时不动 TestVal。
 */
export function calcTestVal(nd: string | null | undefined, gj: string | number | null | undefined): string | null {
    const factor = ND_FACTOR[String(nd ?? '').trim()];
    const price = Number(gj);
    if (!factor || !Number.isFinite(price) || price <= 0) return null;
    return ((3600 * price) / factor).toFixed(1);
}

/** 测试 S/PC → 标准产量；无效值按 0（旧站 getWorkQty） */
export function calcWorkQty(testVal: string | number | null | undefined): number {
    const value = Number(testVal);
    return value > 0 ? Math.trunc(3600 / value) : 0;
}

/** 四组工序：字段名 → 区块标题；顺序即表格顺序，也是序号跨组连续排列的顺序 */
export const STEP_GROUPS = [
    {field: 'FJStep', label: '分检工序'},
    {field: 'XJStep', label: '修剪工序'},
    {field: 'SewStep', label: '缝制工序'},
    {field: 'JYStep', label: '检验工序'},
] as const;

/** 图片资源读取地址（旧站 81 端口的 res/read，这里跟 API_BASE_URL 走统一前缀） */
export function resourceUrl(filename: string | null | undefined): string {
    if (!filename) return '';
    if (/^https?:\/\//i.test(filename)) return filename;
    return `${API_BASE_URL}/res/read?filename=${encodeURIComponent(filename)}`;
}
