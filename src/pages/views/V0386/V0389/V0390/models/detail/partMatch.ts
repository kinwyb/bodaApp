/** 部位档案里参与匹配的最小字段；用结构类型，测试不必依赖 API DTO */
export type PartKeywordRecord = {
    Code?: string | null;
    Name?: string | null;
};

const normalized = (value: unknown): string => String(value ?? '').trim().toLowerCase();

/**
 * 按用户输入从部位档案里挑一条。
 *
 * 顺序与尺寸规格表的录入习惯一致：先认编码完全相等，再认名称完全相等，
 * 最后才接受「编码 / 名称里只有一个包含该输入」的模糊匹配。
 * 输入为空、或模糊命中多条时返回 undefined，调用方保留用户手输的内容。
 */
export function pickPartByKeyword<T extends PartKeywordRecord>(
    parts: readonly T[],
    keyword: string,
): T | undefined {
    const needle = normalized(keyword);
    if (!needle) return undefined;
    const codeOf = (part: T): string => normalized(part.Code);
    const nameOf = (part: T): string => normalized(part.Name);
    const byCode = parts.find((part) => codeOf(part) === needle);
    if (byCode) return byCode;
    const byName = parts.find((part) => nameOf(part) === needle);
    if (byName) return byName;
    const fuzzy = parts.filter((part) => codeOf(part).includes(needle) || nameOf(part).includes(needle));
    return fuzzy.length === 1 ? fuzzy[0] : undefined;
}
