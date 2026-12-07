import type {Part} from '@/api';
import {toStringOrEmpty} from '@/utils';

/**
 * 部位档案（V0386_V0420_V0422）的类型定义。
 *
 * 接口 DTO 直接用 schema 生成出来的 `Part`（见 `@/api/schemas/plm/part.ts`），
 * 这里只放本页自己的概念：查询条件与弹窗模式。
 */

/** 查询条件：只有部位名称一个（旧站 `queryparams.partName`） */
export type PartQuery = {
    partName: string;
};

/** 查询条的表单值（Form 里的字段都是可选的，提交时统一归一成 PartQuery） */
export type PartSearchValues = {
    partName?: string;
};

/** 表单值 -> 查询条件：去空格，空串表示不过滤 */
export function toQuery(values: PartSearchValues): PartQuery {
    return {partName: toStringOrEmpty(values.partName).trim()};
}

/**
 * 弹窗模式。
 *
 * - `add`：新增，编码与名称都是空的；
 * - `edit`：改选中行带出来的那条（编码与名称都可能被改，旧站也不锁编码）。
 */
export type PartFormMode = 'add' | 'edit';

/** 弹窗表单值：只有编码与名称两个字段（旧站 dialog 里的两项） */
export type PartFormValues = {
    Code: string;
    Name: string;
};

/** 从列表行取弹窗初值 */
export function toFormValues(record: Part | null): PartFormValues {
    return {
        Code: toStringOrEmpty(record?.Code),
        Name: toStringOrEmpty(record?.Name),
    };
}
