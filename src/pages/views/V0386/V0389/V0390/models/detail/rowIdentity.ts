/**
 * 明细行的身份字段：复制行 / 复制工艺时必须剥掉。
 *
 * 这些主键属于来源单据，原样复制后：
 * - 删除复制出来的行会按来源主键调后端，删掉**别的工艺**的明细；
 * - 保存时也可能把来源明细 ID 回传，覆盖来源数据。
 * 保存由后端重新分配主键，所以复制时一律不带这些字段。
 */
export const DETAIL_IDENTITY_FIELDS = [
    'KnitProcessID',
    'KnitProcessSizeSpecID',
    'KnitProcessMaterialID',
] as const;

/** 复制明细行时剥掉身份字段，保留其余业务字段（含 __key，供调用方按需覆盖） */
export function stripRowIdentity<T extends Record<string, unknown>>(row: T): T {
    const next = {...row};
    DETAIL_IDENTITY_FIELDS.forEach((field) => {
        Reflect.deleteProperty(next, field);
    });
    return next;
}
