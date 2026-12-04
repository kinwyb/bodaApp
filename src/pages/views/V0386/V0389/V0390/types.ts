import type {KnitProcessMaterial, KnitProcessQuery, KnitProcessSizeSpec} from '@/api';
import type {EditableTableApi} from './models/detail/EditableDetailTable';

/** 尺寸规格表的行：直接继承接口结构，__key 只在本表内当 rowId 用 */
export type SizeSpecRow = KnitProcessSizeSpec & {__key: string};

/** BOM 表的行：直接继承接口结构，__key 只在本表内当 rowId 用 */
export type MaterialRow = KnitProcessMaterial & {__key: string};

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
    /** 当前明细行（带 __key 供界面桥定位；保存时会剥掉） */
    materials: () => MaterialRow[];
    sizeSpecs: () => SizeSpecRow[];
    /** 两张明细表的行级写口；界面桥据此执行 update / add / remove */
    materialTable: () => EditableTableApi<MaterialRow> | null;
    sizeSpecTable: () => EditableTableApi<SizeSpecRow> | null;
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
