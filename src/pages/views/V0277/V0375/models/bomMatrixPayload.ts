/**
 * 点「保存」时，把界面上的表单 + 三张表组合成一份完整的矩阵（PackBomMatrix 形态）。
 *
 * 与 V0354 同一套口径（明细只认表格行、配色 / 配码由表格行反推、身份字段跟模式走），
 * 差别是这里没有包装方式 / 数量 / 产成品那些包装专有字段，头字段就是物料 + 单位 + 项目。
 *
 * 组合出来的是**业务模型**（明细日期还是 Dayjs）；真正提交时由接口层
 * `plmBomMatrixApi.save`（toPlmSavePayload）换回 PLM 字段名并把日期转成
 * Cbeginperiod / Cendperiod —— 装配这一层不碰线上格式。
 *
 * 这里只管装配，必填 / 辅助属性校验在 ./bomMatrixValidation。
 */

import type {PackBomMatrix, PackBomMatrixDetail} from '@/api/schemas/nc/bomMatrix.ts';
import {rebuildColorMatch, rebuildSizeMatch} from '@/components/nc/bomMatrix/match.ts';
import {rowHasMaterial} from '@/components/nc/bomMatrix/rows.ts';
import {toStringOrEmpty} from '@/utils';

/** 表单上会落到矩阵头的字段（物料 + 单位 + 项目，名字与归一后的记录一致） */
const MATRIX_HEAD_FIELDS = [
    'PackMaterialVID',
    'PackMaterialCode',
    'PackMaterialName',
    'CMeasure',
    'CMeasureid',
    'Cassmeasure',
    'Cassmeasureid',
    'VChangerate',
    'ProjectID',
    'ProjectCode',
] as const;

/** 新增 / 复制时要抹掉的身份字段：它们属于「原来那一份」 */
const IDENTITY_FIELDS = [
    'PackBomMatrixID',
    'MatrixVersion',
    'CreateTime',
    'CreateUser',
    'CreateUserNo',
    'UpdateTime',
    'UpdateUser',
    'UpdateUserNo',
] as const;

/** 未落库的新行主键前缀（共享组件 rows.ts 的 nextDraftRowKey） */
const DRAFT_ID_PREFIX = 'draft-';

export type BomMatrixPayloadInput = {
    /** 底稿（弹窗派生出来的那份矩阵）：界面没管的字段（MaterialType / ExtendVal5…）从它带回来 */
    base?: PackBomMatrix | null;
    /** 表单值，form.getFieldsValue() 原样给进来 */
    values: Record<string, unknown>;
    /** 子项物料表的当前行（含未保存的增删改） */
    detail: Array<Record<string, unknown>>;
    /** 配色表的当前行 */
    colorRows: Array<Record<string, unknown>>;
    /** 配码表的当前行 */
    sizeRows: Array<Record<string, unknown>>;
    /** 颜色列（matrix.ColorSort） */
    colorSort?: Array<string | null | undefined> | null;
    /** 尺码列（matrix.SizeSort） */
    sizeSort?: Array<string | null | undefined> | null;
    /** 这份矩阵的主键（编辑 / 保存成功后拿到的那个）；新增 / 复制传空 */
    matrixID?: string;
    /**
     * 是否沿用身份（编辑已落库的那份 = true；新增 / 复制 = false）。
     * 复制永远是一份新的：拿的是原来那份的主键，必须抹掉（与 V0354 装配同一规则）。
     */
    keepIdentity: boolean;
};

/** 一行明细：清掉界面临时主键，行号统一成字符串 */
function toDetailRow(row: Record<string, unknown>, keepIdentity: boolean): PackBomMatrixDetail {
    const next: Record<string, unknown> = {...row};
    const detailID = toStringOrEmpty(next.PackBomMatrixDetailID);
    next.PackBomMatrixDetailID = keepIdentity && detailID && !detailID.startsWith(DRAFT_ID_PREFIX)
        ? detailID
        : undefined;
    next.VRowNo = toStringOrEmpty(next.VRowNo);
    return next as PackBomMatrixDetail;
}

/** 组合一份完整的矩阵（只装配、不校验） */
export function buildBomMatrix(input: BomMatrixPayloadInput): PackBomMatrix {
    const {base, values, detail, colorRows, sizeRows, colorSort, sizeSort, keepIdentity} = input;
    const matrixID = keepIdentity ? toStringOrEmpty(input.matrixID) : '';

    const rows = detail.filter(rowHasMaterial).map((row) => toDetailRow(row, keepIdentity));

    const payload: PackBomMatrix = {
        // 打底：界面上没有入口的字段（MaterialType / ExtendVal5 / 审计字段…）原样带回去
        ...(base ?? {}),
        Detail: rows,
        ColorMatch: rebuildColorMatch(colorRows, colorSort ?? []),
        SizeMatch: rebuildSizeMatch(sizeRows, sizeSort ?? []),
        ColorSort: (colorSort ?? []).map((item) => toStringOrEmpty(item)).filter((item) => item !== ''),
        SizeSort: (sizeSort ?? []).map((item) => toStringOrEmpty(item)).filter((item) => item !== ''),
    };

    // 表单字段无条件覆盖打底：用户清空过的字段也要如实变成「没有」
    const head = payload as Record<string, unknown>;
    MATRIX_HEAD_FIELDS.forEach((field) => {
        head[field] = values[field];
    });
    head.PackBomMatrixID = matrixID || undefined;

    if (!keepIdentity) {
        IDENTITY_FIELDS.forEach((field) => {
            head[field] = undefined;
        });
    }

    return payload;
}
