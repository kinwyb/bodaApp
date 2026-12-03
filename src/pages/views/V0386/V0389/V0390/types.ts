import type {KnitProcessQuery} from '@/api';

/** 查询条的值（与列表 query 同构，额外带一个「停用」勾选） */
export type SearchValues = {
    StyleCode?: string;
    ProgramName?: string;
    ProductName?: string;
    CreateUser?: string;
    /** 勾选 = 查含停用的（Enable=-1） */
    disabled?: boolean;
};

/** 详情表单暴露给命令 / 界面桥的写口 */
export type KnitProcessFormApi = {
    /** 保存；失败时抛错（命令会弹原因） */
    save: () => Promise<void>;
    /** 把另一张工艺的字段与明细套到当前表单（身份字段保留） */
    copyFrom: (processID: string) => Promise<void>;
    /** 当前明细行（行号带 __key，保存时会剥掉） */
    materials: () => Array<Record<string, unknown>>;
    sizeSpecs: () => Array<Record<string, unknown>>;
};

/** 页面入口参数：列表页无参打开，详情页由列表传 knitProcessID（有它 = 详情页签）。 */
export type KnitProcessViewParams = {
    knitProcessID?: string;
    styleCode?: string;
    programName?: string;
};

export const toQuery = (values: SearchValues): KnitProcessQuery => ({
    StyleCode: values.StyleCode ?? '',
    ProgramName: values.ProgramName ?? '',
    ProductName: values.ProductName ?? '',
    CreateUser: values.CreateUser ?? '',
    Enable: values.disabled ? -1 : 1,
});
