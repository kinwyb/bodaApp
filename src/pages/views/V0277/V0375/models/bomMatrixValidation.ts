/**
 * 保存前的校验 —— 对齐 C# `BomMatrixForm.saveBtn_ItemClick` + `BomMatrixSubView.subItemVFreeCheck`：
 *
 * ```
 * if (bomMatrix.Material == null)  → 请选择物料
 * subItemVFreeCheck()              → 逐行按物料启用的辅助属性核一遍（色号 vfree6 / 尺码 vfree7 除外）
 * ```
 *
 * 与 V0354 的差别：原系统这里**只校验子项明细行**的辅助属性，配色 / 配码的格子不查
 * （那两份从矩阵带出来，C# 注释写明「颜色尺码辅助属性忽略，因为从后续 bom 矩阵中获取」）。
 * 所以本文件不校验 colorRows / sizeRows，保持与原系统一致。
 *
 * 这里不改任何数据、不弹窗：只回「哪里不对」，弹什么由调用方决定
 * （界面用 modal.warning，界面桥把原因写进 form.submit 的回执）。
 */

import {isBlank, toStringOrEmpty} from '@/utils';
import {BOMMATRIX_COLOR_VFREE_FIELD, BOMMATRIX_SIZE_VFREE_FIELD} from '@/components/nc/bomMatrix/common.ts';
import {rowHasMaterial, rowKeyOf} from '@/components/nc/bomMatrix/rows.ts';
import {ensureUseVFrees, readUseVFrees} from '@/components/nc/bomMatrix/vfreeCache.ts';
import type {BomMatrixCellIssue} from '@/components/nc/bomMatrix/cellIssues.ts';

/** 校验要看的东西：表单值 + 子项明细当前行（含未保存的增删改，含末尾空行） */
export type BomMatrixCheckInput = {
    /** 表单值（form.getFieldsValue()） */
    values: Record<string, unknown>;
    /** 子项物料表的当前行 */
    detail: Array<Record<string, unknown>>;
};

/** 校验结论：要么过，要么给一批人话原因 + 结构化格子问题（交给表格标红） */
export type BomMatrixCheckResult =
    | { ok: true }
    | { ok: false; messages: string[]; issues: BomMatrixCellIssue[] };

/** vfree{n} → 界面上的列名（报错时说清哪一项没填，与 C# 列 Caption 一致） */
const VFREE_LABELS: Record<string, string> = {
    vfree1: '款号',
    vfree4: '批号',
    vfree5: '季度号/通用',
    vfree8: '特性',
    vfree9: '色纱色',
};

/** 头部必填：物料（C# 判 bomMatrix.Material == null） */
export function checkRequiredFields(values: Record<string, unknown>): string[] {
    const messages: string[] = [];
    if (isBlank(values.PackMaterialCode) && isBlank(values.PackMaterialVID)) {
        messages.push('请选择物料');
    }
    return messages;
}

/**
 * 子项明细按每行物料的 useVFree 逐项校验是否填全（色号 / 尺码除外）。
 *
 * 口径与 C# 一致：
 * - 只看**有物料**的行（末尾待输入的空行不算，rowHasMaterial 统一判）；
 * - 物料启用了哪个 vfree，对应的列就要有值（VFree{n} 与 VFree{n}Name 有一个就够）；
 * - 取不到物料字典时如实说「无法校验」，不静默放过。
 */
export async function checkVFreeComplete(
    detail: Array<Record<string, unknown>>,
): Promise<{ messages: string[]; issues: BomMatrixCellIssue[] }> {
    const messages: string[] = [];
    const issues: BomMatrixCellIssue[] = [];
    const rows = detail.filter(rowHasMaterial);

    // 一次把要用到的物料字典查全（ensureUseVFrees 自带去重与失败冷却），逐行查会重复发请求
    const vids = [...new Set(rows
        .map((row) => toStringOrEmpty(row.MaterialVID).trim())
        .filter((vid) => vid !== ''))];
    const loaded = await Promise.all(vids.map(async (vid) => {
        const cached = readUseVFrees(vid);
        return [vid, cached ?? await ensureUseVFrees(vid)] as const;
    }));
    const useVFreeByVID = new Map<string, string[] | null>(loaded);

    rows.forEach((row) => {
        const rowNo = toStringOrEmpty(row.VRowNo) || '空';
        const vid = toStringOrEmpty(row.MaterialVID).trim();
        if (!vid) return; // 只有编码没有 VID 的历史行：C# Material 为 null 时跳过
        const fields = useVFreeByVID.get(vid);
        if (!fields) {
            messages.push(`第${rowNo}行物料的辅助属性没取到，无法校验是否填全，请重试`);
            return;
        }
        const missing = fields
            .filter((field) => field !== BOMMATRIX_COLOR_VFREE_FIELD && field !== BOMMATRIX_SIZE_VFREE_FIELD)
            .filter((field) => {
                const key = field.replace('vfree', 'VFree');
                return isBlank(row[key]) && isBlank(row[`${key}Name`]);
            });
        if (missing.length === 0) return;
        const rowKey = rowKeyOf(row);
        missing.forEach((field) => {
            const label = VFREE_LABELS[field] ?? field;
            messages.push(`第${rowNo}行辅助属性[${label}]值不能为空`);
            issues.push({
                section: 'items',
                rowKey,
                field: `${field.replace('vfree', 'VFree')}Name`,
                message: `请填「${label}」`,
            });
        });
    });

    return {messages, issues};
}

/** 整套保存校验：必填 → 辅助属性填全。必填不过就不再往下查 */
export async function validateBomMatrix(input: BomMatrixCheckInput): Promise<BomMatrixCheckResult> {
    const required = checkRequiredFields(input.values);
    if (required.length > 0) return {ok: false, messages: required, issues: []};
    const cells = await checkVFreeComplete(input.detail);
    if (cells.messages.length > 0 || cells.issues.length > 0) {
        return {ok: false, messages: cells.messages, issues: cells.issues};
    }
    return {ok: true};
}
