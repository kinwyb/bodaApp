import {z} from 'zod';
import {http, request} from '../../request';
import type {ApiResponse} from '../../types';
import {
    type PackBomMatrix,
    type PackBomMatrixRule,
    PackBomMatrixRuleSchema,
    PackBomMatrixSchema,
} from '../../schemas/nc/bomMatrix.ts';
import {DATE_FORMAT, toDayjs, toNumberOrNull, toStringOrEmpty} from '@/utils';

/**
 * 工艺包 BOM 矩阵的保存 / 发布（PLM）。
 *
 * **矩阵形状与 NC 包装 BOM 完全一致**（明细行、配色 / 配码嵌套字典、颜色 / 尺码排序、
 * 单位 / 项目），所以不另定义一套 schema：PLM 返回先在边界做一次字段名归一，
 * 再交给 `PackBomMatrixSchema` 校验。下游页面 / 弹窗 / 界面桥 / 共享矩阵组件
 * （`components/nc/bomMatrix`）拿到的就是 `PackBomMatrix`，与 V0354 同一套。
 *
 * 两侧只有这几处名字 / 类型差异（归一就是**直接改名**：PLM 只会送左边那套名字，
 * 不做双名兼容，改完把原字段去掉；PLM 独有而 NC 没有的字段原样保留）：
 * - 主键与物料：`BomMatrixID / MaterialVID / MaterialCode / MaterialName` ↔
 *   `PackBomMatrixID / PackMaterialVID / PackMaterialCode / PackMaterialName`；
 *   明细行主键 `BomMatrixDetailID` ↔ `PackBomMatrixDetailID`（共享组件的行标识）；
 * - 单位主键大小写：PLM 按 Swagger 落 `CMeasureID / CassmeasureID`，NC 是
 *   `CMeasureid / Cassmeasureid`（保存时按 C# 一直在用的 `CMeasureid` 写法提交，Go json 大小写不敏感）；
 * - `MatrixVersion`：PLM 是字符串、NC 是数字，归一时转数字（组件不读它，保存也不提交）。
 * PLM 独有的 `MaterialType / ExtendVal5 / SrcBomMatrixID` 等字段经 `.loose()` 原样透传，
 * 保存时再取出来提交。
 */

/** 明细行归一：行主键与单位主键直接改名（日期由 NC schema 的 transform 处理） */
function normalizeDetail(row: unknown): unknown {
    if (!row || typeof row !== 'object') return row;
    const {BomMatrixDetailID, CMeasureID, CassmeasureID, ...rest} = row as Record<string, unknown>;
    return {
        ...rest,
        PackBomMatrixDetailID: BomMatrixDetailID,
        CMeasureid: CMeasureID,
        Cassmeasureid: CassmeasureID,
    };
}

/** 矩阵头归一：主键 / 物料 / 单位主键直接改名，MatrixVersion 转数字 */
function normalizeMatrix(raw: unknown): unknown {
    if (!raw || typeof raw !== 'object') return raw;
    const {
        BomMatrixID, MaterialVID, MaterialCode, MaterialName,
        CMeasureID, CassmeasureID, MatrixVersion, Detail,
        ...rest
    } = raw as Record<string, unknown>;
    return {
        ...rest,
        PackBomMatrixID: BomMatrixID,
        PackMaterialVID: MaterialVID,
        PackMaterialCode: MaterialCode,
        PackMaterialName: MaterialName,
        CMeasureid: CMeasureID,
        Cassmeasureid: CassmeasureID,
        MatrixVersion: toNumberOrNull(MatrixVersion),
        Detail: Array.isArray(Detail) ? Detail.map(normalizeDetail) : Detail,
    };
}

/**
 * PLM 矩阵响应 = 归一 + NC schema。`processPack.ts` 的三个 convertBom 接口也用它。
 * 不是第二套 schema：形状只由 `PackBomMatrixSchema` 定义，这里只抹平字段名差异。
 */
export const PlmBomMatrixSchema = z.preprocess(normalizeMatrix, PackBomMatrixSchema);

/**
 * 规则行归一：主键直接改名、MatrixVersion 转数字。
 * PLM 规则用 `Color / Size` 两列表达特征组合，NC 规则用 `Feature` 一列 ——
 * 共享发布表（`MatrixPushView`）按 `Feature` 渲染，这里把颜色 / 尺码拼成特征码
 * （语义就是特征组合），Color / Size 是 PLM 独有字段，原样保留。
 */
function normalizeRule(raw: unknown): unknown {
    if (!raw || typeof raw !== 'object') return raw;
    const src = raw as Record<string, unknown>;
    const {BomMatrixRuleID, BomMatrixID, MatrixVersion, ...rest} = src;
    const feature = toStringOrEmpty(src.Feature)
        || [toStringOrEmpty(src.Color), toStringOrEmpty(src.Size)].filter((text) => text !== '').join(' / ');
    return {
        ...rest,
        PackBomMatrixRuleID: BomMatrixRuleID,
        PackBomMatrixID: BomMatrixID,
        MatrixVersion: toNumberOrNull(MatrixVersion),
        Feature: feature || undefined,
    };
}

/** PLM 规则响应 = 归一 + NC 规则 schema（发布弹窗 / 发布情况表共用） */
export const PlmBomMatrixRuleSchema = z.preprocess(normalizeRule, PackBomMatrixRuleSchema);

/** 模型里的日期（Dayjs）→ 接口要的 YYYY-MM-DD；没有日期给 null（空串后端转 datetime 会报错） */
function dateText(value: unknown): string | null {
    const day = toDayjs(value);
    return day ? day.format(DATE_FORMAT) : null;
}

/** 未落库的新行主键前缀（共享组件 rows.ts 的 nextDraftRowKey），不提交 */
const DRAFT_ID_PREFIX = 'draft-';

/**
 * 业务模型（PackBomMatrix 形态）→ PLM 保存接口的线上格式。
 *
 * 与 C# `saveBtn_ItemClick` 组的 `BomMatrixMain` 同一份字段：名字换回 PLM 的
 * （`BomMatrixID / MaterialVID / ...`），单位主键按 C# 一直在用的 `CMeasureid` 写法提交，
 * 明细日期转回 `Cbeginperiod / Cendperiod`，`draft-N` 临时行主键不提交。
 * `MatrixVersion` 不提交（C# 保存也不带它，版本由后端管）。
 */
export function toPlmSavePayload(matrix: PackBomMatrix): Record<string, unknown> {
    const m = matrix as Record<string, unknown>;
    const detail = (matrix.Detail ?? []).map((row) => {
        const {PackBomMatrixDetailID, BeginDate, EndDate, CMeasureid, Cassmeasureid, ...rest} =
            row as Record<string, unknown>;
        const detailID = toStringOrEmpty(PackBomMatrixDetailID);
        return {
            ...rest,
            // 行主键换回 PLM 名字；界面造的临时主键后端不认识
            BomMatrixDetailID: detailID && !detailID.startsWith(DRAFT_ID_PREFIX) ? detailID : undefined,
            // 单位主键按 C# 写法提交（后端大小写不敏感）
            CMeasureid,
            Cassmeasureid,
            Cbeginperiod: dateText(BeginDate),
            Cendperiod: dateText(EndDate),
        };
    });
    return {
        BomMatrixID: m.PackBomMatrixID || undefined,
        MaterialVID: m.PackMaterialVID,
        MaterialCode: m.PackMaterialCode,
        MaterialName: m.PackMaterialName,
        Cassmeasureid: m.Cassmeasureid,
        Cassmeasure: m.Cassmeasure,
        CMeasureid: m.CMeasureid,
        CMeasure: m.CMeasure,
        VChangerate: m.VChangerate,
        ProjectID: m.ProjectID,
        ProjectCode: m.ProjectCode,
        // PLM 独有的头字段：归一时透传进来的，原样交回
        MaterialType: m.MaterialType,
        ExtendVal5: m.ExtendVal5,
        ColorSort: m.ColorSort,
        SizeSort: m.SizeSort,
        ColorMatch: m.ColorMatch,
        SizeMatch: m.SizeMatch,
        Detail: detail,
    };
}

/**
 * 发布三件套（push / cancelPush / updatePush）收的都是**规则主键**数组，不是矩阵主键 ——
 * 与 NC 包装 BOM 同一套语义，页面直接复用 `MatrixPushModal`
 * （只是 push 还要带矩阵主键，由页面按当前矩阵绑一层）。
 */
export const plmBomMatrixApi = {

    /** 保存 BOM 矩阵 POST /plm/design/bomMatrix/save（返回矩阵主键） */
    save: (matrix: PackBomMatrix): Promise<ApiResponse<string>> =>
        http.post('/plm/design/bomMatrix/save', toPlmSavePayload(matrix)),

    /** 矩阵详情 GET /plm/design/processPack/bomMatrix/info?bomID=xxx（保存后按新主键重取） */
    info: (bomMatrixID: string): Promise<ApiResponse<PackBomMatrix>> =>
        http.getSchema('/plm/design/processPack/bomMatrix/info', PlmBomMatrixSchema, {bomID: bomMatrixID}),

    /** 矩阵装配规则（发布情况）GET /plm/design/bomMatrix/rule?bomMatrixID=xxx */
    rule: (bomMatrixID: string): Promise<ApiResponse<PackBomMatrixRule[]>> =>
        http.getSchema('/plm/design/bomMatrix/rule', PlmBomMatrixRuleSchema.array(), {bomMatrixID}),

    /** 发布 POST /plm/design/bomMatrix/push?bomMatrixID=xxx，body 是规则主键数组 */
    push: (bomMatrixID: string, ruleIDs: string[]): Promise<ApiResponse<string>> =>
        http.post('/plm/design/bomMatrix/push', ruleIDs, {params: {bomMatrixID}}),

    /** 取消发布 DELETE /plm/design/bomMatrix/push/cancel，body 是规则主键数组 */
    cancelPush: (ruleIDs: string[]): Promise<ApiResponse<string>> =>
        request<string>('DELETE', '/plm/design/bomMatrix/push/cancel', {body: ruleIDs}),

    /** 更新发布 POST /plm/design/bomMatrix/update，body 是规则主键数组 */
    updatePush: (ruleIDs: string[]): Promise<ApiResponse<string>> =>
        http.post('/plm/design/bomMatrix/update', ruleIDs),
}
