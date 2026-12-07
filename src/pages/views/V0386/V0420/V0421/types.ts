import type {MaterialClassTree, Part} from '@/api';
import {toStringOrEmpty} from '@/utils';

/**
 * 部件档案（V0386_V0420_V0421）的类型定义。
 *
 * 接口 DTO 直接用 schema 生成出来的 `Part`（见 `@/api/schemas/plm/part.ts`），
 * 这里只放本页自己的概念：查询条件、弹窗模式、物料分类的选中值。
 */

/** 查询条件：只有部件名称一个（旧站 `queryparams.partName`） */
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

/**
 * 物料分类的选中值。
 *
 * `value` 是分类编码（存进 Part 的 `BPMaterialClass` / `MPMaterialClass`），
 * `label` 是分类名称（存进 `*MaterialClassName`，也是列表与弹窗显示的那个）。
 * 两者一起存：只存名称的话后端拿不到编码，后续按分类汇总 / 过滤都对不上。
 */
export type MaterialClassValue = {
    value: string;
    label: string;
};

/**
 * 弹窗表单值：编码、名称、白坯物料分类、毛坯物料分类。
 *
 * 两个分类在表单里是对象（编码 + 名称成对），提交时再拆成 Part 上的四个字段。
 */
export type PartFormValues = {
    Code: string;
    Name: string;
    BPClass: MaterialClassValue | null;
    MPClass: MaterialClassValue | null;
};

/** 编码 + 名称 -> 选中值；两者都空才算「没选」 */
export function toClassValue(code: unknown, name: unknown): MaterialClassValue | null {
    const classCode = toStringOrEmpty(code).trim();
    const className = toStringOrEmpty(name).trim();
    if (!classCode && !className) return null;
    return {value: classCode, label: className || classCode};
}

/**
 * 在分类树里按编码或名称找节点：先比编码、再精确比名称、最后按名称模糊匹配。
 *
 * 找不到时返回 `{value: '', label: 输入文本}` —— 保留用户 / 模型写进来的文字（弹窗上仍能看见），
 * 但不编造一个编码出来。
 */
export function findClassValue(tree: MaterialClassTree[], raw: string): MaterialClassValue | null {
    const key = raw.trim();
    if (!key) return null;
    const flat: MaterialClassValue[] = [];
    const walk = (nodes: MaterialClassTree[] | null | undefined) => {
        for (const node of nodes ?? []) {
            const code = toStringOrEmpty(node.Code).trim();
            const name = toStringOrEmpty(node.Name).trim();
            if (code || name) flat.push({value: code, label: name || code});
            walk(node.Children);
        }
    };
    walk(tree);
    return flat.find((item) => item.value !== '' && item.value === key)
        ?? flat.find((item) => item.label === key)
        ?? flat.find((item) => item.label.includes(key))
        ?? {value: '', label: key};
}

/** 从列表行取弹窗初值 */
export function toFormValues(record: Part | null): PartFormValues {
    return {
        Code: toStringOrEmpty(record?.Code),
        Name: toStringOrEmpty(record?.Name),
        BPClass: toClassValue(record?.BPMaterialClass, record?.BPMaterialClassName),
        MPClass: toClassValue(record?.MPMaterialClass, record?.MPMaterialClassName),
    };
}
