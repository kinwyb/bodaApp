import type {DyOrderColorSize} from "@/api/schemas/plm/dyOrder.ts";

/** 颜色 × 尺码矩阵的只读视图模型 */
export type ColorSizeMatrix = {
    colors: string[];
    sizes: string[];
    /** 取数量；没有这个组合返回 null（表格里显示空白，不显示 0） */
    qtyOf: (color: string, size: string) => number | null;
};

/**
 * 把扁平的「颜色 + 尺码 + 数量」行折成矩阵。
 *
 * 顺序按**首次出现**排，不排序：旧系统就是按录单顺序显示的，
 * 排序会把用户熟悉的颜色排列打乱。
 */
export function buildColorSizeMatrix(rows: DyOrderColorSize[] | null | undefined): ColorSizeMatrix {
    const list = rows ?? [];
    const colors: string[] = [];
    const sizes: string[] = [];
    const qty = new Map<string, number>();
    list.forEach((row) => {
        const color = String(row.Color ?? '');
        const size = String(row.Size ?? '');
        if (!colors.includes(color)) colors.push(color);
        if (!sizes.includes(size)) sizes.push(size);
        const key = `${color}|${size}`;
        // 同一组合出现多次时累加（旧系统是覆盖，累加更符合「数量」的语义）
        qty.set(key, (qty.get(key) ?? 0) + (Number(row.Qty) || 0));
    });
    return {
        colors,
        sizes,
        qtyOf: (color, size) => qty.get(`${color}|${size}`) ?? null,
    };
}

/** 日期只显示到天：后端返回的时间戳带着 T00:00:00 / 时分秒，单据上不需要 */
export function toDayText(value: unknown): string {
    const text = String(value ?? '');
    if (!text) return '';
    return text.length >= 10 ? text.slice(0, 10) : text;
}

/**
 * 时间显示到分钟。
 *
 * 客户要求变更记录必须用它：同一天改两次（09:00 与 16:00）只显示日期的话，
 * 两条记录看起来一模一样，分不出先后。
 */
export function toMinuteText(value: unknown): string {
    const text = String(value ?? '');
    if (!text) return '';
    return text.length >= 16 ? text.slice(0, 16) : text;
}

/** 数量合计（详情页脚与打印都要） */
export function totalQty(rows: DyOrderColorSize[] | null | undefined): number {
    return (rows ?? []).reduce((total, row) => total + (Number(row.Qty) || 0), 0);
}
