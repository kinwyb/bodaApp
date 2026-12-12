/**
 * 报价成本计算（销售报价 / 财务报价共用）。
 *
 * 全部照旧站 `salesQuotationDetail` 的 methods 搬过来，公式一个字都没改 ——
 * 这些数是业务方算账用的，改动哪怕一位小数都会和纸面单据对不上：
 *
 * - 织造材料成本 = 价格 / 1000 × (1 + 损耗%) × 克重
 * - 缝制 / 包装材料成本 = 价格 × (1 + 损耗%) × 单件用量
 * - 染色成本 = 单价 × 克重 × (1 + 损耗%) / 1000
 * - 工资成本 = (织造 + 缝制 + 检验 + 包装 + 生产管理费) × (1 + 损耗%)
 * - 制造成本 = 小计 / 每天产量 × 1.02
 * - 经营费用按行序滚动：第 2~4 行取上一行合计的百分比，第 5、6 行取除数
 *
 * 一律 `roundTo(…, 4)`：旧站每个成本都 `.toFixed(4)`，这里保持同样的精度语义。
 */

import type {DesignCostKnitMaterial, DesignCostSewMaterial} from '@/api';
import {roundTo, toNumberOrZero} from '@/utils';
import {MACHINE_FEES, ND_HOURS} from './constants';

/** 订单量 → 损耗基准比例（旧站 getOrderRate；没填按 6） */
export function orderRateOf(orderQty: unknown): number {
    const qty = toNumberOrZero(orderQty);
    if (qty <= 0) return 6;
    if (qty < 100) return 5;
    if (qty <= 499) return 6;
    if (qty <= 999) return 4;
    if (qty <= 4999) return 3;
    if (qty <= 9999) return 2;
    return 1;
}

/** 织造克重：来源打样单有值时才按「下机克重 × 比例」算，自制报价手填 */
export function knitQtyOf(row: DesignCostKnitMaterial, weight: unknown): number {
    return roundTo(toNumberOrZero(weight) * toNumberOrZero(row.Rate) / 100, 4);
}

/** 织造材料成本 */
export function knitCostOf(row: DesignCostKnitMaterial): number {
    return roundTo(
        toNumberOrZero(row.Price) / 1000
        * (toNumberOrZero(row.Sunhao) / 100 + 1)
        * toNumberOrZero(row.Qty),
        4,
    );
}

/** 缝制 / 包装材料成本 */
export function materialCostOf(row: DesignCostSewMaterial): number {
    return roundTo(
        toNumberOrZero(row.Price) * (toNumberOrZero(row.Sunhao) / 100 + 1) * toNumberOrZero(row.Qty),
        4,
    );
}

/** 染色成本 */
export function dyeCostOf(row: {Price?: unknown; Weight?: unknown; Sunhao?: unknown}): number {
    return roundTo(
        toNumberOrZero(row.Price) * toNumberOrZero(row.Weight)
        * (1 + toNumberOrZero(row.Sunhao) / 100) / 1000,
        4,
    );
}

/** 工资成本 */
export function laborCostOf(row: {
    Knit?: unknown;
    Sew?: unknown;
    Check?: unknown;
    Pack?: unknown;
    Manage?: unknown;
    Loss?: unknown;
}): number {
    const sum = toNumberOrZero(row.Knit) + toNumberOrZero(row.Sew) + toNumberOrZero(row.Check)
        + toNumberOrZero(row.Pack) + toNumberOrZero(row.Manage);
    return roundTo(sum * (1 + toNumberOrZero(row.Loss) / 100), 4);
}

/** 制造成本：每天产量为 0 时按 0 处理，不除零 */
export function manufactureCostOf(row: {Sum?: unknown; DayNum?: unknown}): number {
    const dayNum = toNumberOrZero(row.DayNum);
    if (dayNum <= 0) return 0;
    return roundTo(toNumberOrZero(row.Sum) / dayNum * 1.02, 4);
}

/** 难度系数对应的工时与价格（找不到就返回 null，调用方不动现有值） */
export function ndPriceOf(nd: unknown): {Price: number; Hours: number} | null {
    const value = toNumberOrZero(nd);
    const matched = ND_HOURS.find((item) => item.ND === value);
    return matched ? {Price: matched.Price, Hours: matched.Hours} : null;
}

/** 每天产量 = 3600 × 工时 / 下机工时（旧站 parseInt 截断） */
export function dayNumOf(gs: unknown, nd: unknown): number {
    const price = ndPriceOf(nd);
    const workTime = toNumberOrZero(gs);
    if (!price || workTime <= 0) return 0;
    return Math.trunc((3600 * price.Hours) / workTime);
}

/** 织造工资 = 难度价格 / (3600 × 工时 / 下机工时) */
export function knitWageOf(gs: unknown, nd: unknown): number {
    const price = ndPriceOf(nd);
    const workTime = toNumberOrZero(gs);
    if (!price || workTime <= 0) return 0;
    return roundTo(price.Price / ((3600 * price.Hours) / workTime), 4);
}

/**
 * 按机型取制造费用小计（旧站：大身 / 裤身的机型优先，取不到就用第一个机型）。
 * 原料配比为 `7` 时取 FeeTwo。
 */
export function machineSumOf(
    machineSizes: Record<string, unknown> | null | undefined,
    ratioMemo: unknown,
): number {
    if (!machineSizes) return 0;
    const sizes = Object.values(machineSizes);
    if (sizes.length === 0) return 0;
    const feeOf = (size: unknown) => MACHINE_FEES.find((fee) => fee.MachineSize === toNumberOrZero(size));
    // 大身 / 裤身优先；两个都取不到时退回第一个机型
    const main = feeOf(machineSizes['大身']) ?? feeOf(machineSizes['裤身']) ?? feeOf(sizes[0]);
    if (!main) return 0;
    return String(ratioMemo) === '7' ? main.FeeTwo : main.FeeOne;
}

/**
 * 经营费用整条链的「费用合计」。
 *
 * 第 2 行从生产成本合计起算，之后每行都取**上一行刚刚算出来的值** ——
 * 不能读 `rows[i - 1].Cost`：那是加载时后端给的值，用户改了比例它不会跟着变，
 * 第 3 行以后就会一直按旧值滚。
 *
 * 返回与 rows 等长的数组（第 1 行「生产成本合计」固定 0，实际值由调用方展示 totalCost）。
 */
export function managerCostChainOf(
    rows: ReadonlyArray<{Value?: unknown}>,
    totalCost: number,
): number[] {
    const costs: number[] = [];
    rows.forEach((row, index) => {
        if (index <= 0) {
            costs.push(0);
            return;
        }
        const value = toNumberOrZero(row.Value);
        const previous = index === 1 ? totalCost : costs[index - 1] ?? 0;
        switch (index) {
            case 1:
                costs.push(roundTo(totalCost * (value / 100), 4));
                break;
            case 2:
            case 3:
            case 4:
                costs.push(roundTo(previous * (value / 100), 4));
                break;
            case 5:
                costs.push(value > 0 ? roundTo(previous / value, 4) : 0);
                break;
            case 6:
                costs.push(value > 0 ? roundTo(previous / (value / 100), 4) : 0);
                break;
            default:
                costs.push(roundTo(previous * (value / 100), 4));
                break;
        }
    });
    return costs;
}

/** 明细合计（材料 + 工资 + 制造），经营费用第 1 行「生产成本合计」用它 */
export function produceCostOf(input: {
    knit: number;
    sew: number;
    pack: number;
    dye: number;
    other: number;
    labor: number;
    manufacture: number;
}): number {
    return roundTo(
        input.knit + input.sew + input.pack + input.dye + input.other + input.labor + input.manufacture,
        4,
    );
}
