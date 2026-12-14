import dayjs, {type Dayjs} from 'dayjs';
import type {NCDefdoc, Style} from '@/api';
import type {UIActionApprovalDraft} from '@/pages/agent/ui-bridge';
import {toDateString, toStringOrEmpty} from '@/utils';

/**
 * V0386_V0420_V0438 款式库（PLM 基础档案）的页面类型与纯函数。
 *
 * 页面分两种形态，共用同一个 View：
 * - 列表：从菜单进来（无 params）
 * - 详情：列表打开 `openView('<view>_<StyleID>', {styleID, type})`，`type` 为 look / edit / add
 * 参数不同各开一个页签，`registry.resolveViewPath` 会解析回本目录。
 */

/**
 * 尺码表「编码」列的档案编辑器名。
 * 必须与 NC 颜色列用的 `DEFDOC_PICKER_EDITOR` 不同 —— 注册表同名先到先得，
 * 同页两个实例共用名字时只有先注册的那个能生效。
 */
export const SIZE_DICT_EDITOR = 'v0438-size-dict-editor';

/** 产品类型：旧站写死这三个值，后端不校验，按字典走 */
export const STYLE_TYPES = ['OEM', 'ODM', 'OBM'] as const;
/** 季节：旧站写死，落在 `StyleTag`（款式标签）上 */
export const STYLE_SEASONS = ['春季', '夏季', '秋季', '冬季'] as const;

/** 列表每页条数与可选值：沿用旧站的 100 / 200 / 300 / 400 / 500 */
export const DEFAULT_PAGE_SIZE = 100;
export const PAGE_SIZE_OPTIONS = [100, 200, 300, 400, 500];

/**
 * 系统菜单里「款式编辑」按钮的 MenuCode（后端菜单动作 GUID）。
 * 创建 / 编辑 / 复制 / 保存都归它管：列表的创建命令、卡片的编辑按钮、详情页的命令条都按它显隐。
 */
export const PLMStyleEditPowerID = '5F2BFC49-8E82-426D-9C84-DA01BF320083';
/** 系统菜单里「款式删除」按钮的 MenuCode：卡片上的删除按钮按它显隐 */
export const PLMStyleDeletePowerID = 'A6F51BA2-01E3-45D8-9BA3-2737B5BCF809';

/**
 * 列表默认日期区间：旧站是「半个月前 ~ 明天」。
 *
 * 结束给到「明天」是为了把今天新建的款式都带出来（创建时间是当天，
 * 后端按日期比较时用 «结束日 00:00» 会漏掉今天）。
 */
export function defaultDateRange(): [Dayjs, Dayjs] {
    return [dayjs().subtract(15, 'day'), dayjs().add(1, 'day')];
}

/** 列表查询条件（字段名与后端 StyleListQuery 对齐） */
export type StyleQuery = {
    styleCode: string;
    styleName: string;
    styleType: string;
    styleTag: string;
    customer: string;
    startDate: string;
    endDate: string;
};

/** 查询条表单的值（日期用 RangePicker 的两端） */
export type StyleSearchValues = {
    dateRange?: Array<Dayjs | null> | null;
    styleCode?: string;
    styleName?: string;
    styleType?: string;
    styleTag?: string;
    customer?: string;
};

/** 详情页参数 */
export type StyleViewParams = {
    styleID?: string;
    type?: 'look' | 'edit' | 'add';
};

/** 表单值 → 查询条件。日期为空时不传开始日期、结束日期给 2099（旧站的兜底） */
export function toStyleQuery(values: StyleSearchValues): StyleQuery {
    const [start, end] = values.dateRange ?? [];
    return {
        styleCode: toStringOrEmpty(values.styleCode).trim(),
        styleName: toStringOrEmpty(values.styleName).trim(),
        styleType: toStringOrEmpty(values.styleType),
        styleTag: toStringOrEmpty(values.styleTag),
        customer: toStringOrEmpty(values.customer).trim(),
        startDate: toDateString(start ?? undefined),
        endDate: toDateString(end ?? undefined) || '2099-12-31',
    };
}

/** 查询条件 → 表单值（界面桥改查询条件后回填查询条） */
export function toStyleSearchValues(query: StyleQuery): StyleSearchValues {
    const start = query.startDate ? dayjs(query.startDate) : null;
    const end = query.endDate && query.endDate !== '2099-12-31' ? dayjs(query.endDate) : null;
    return {
        dateRange: start || end ? [start, end] : null,
        styleCode: query.styleCode,
        styleName: query.styleName,
        styleType: query.styleType,
        styleTag: query.styleTag,
        customer: query.customer,
    };
}

/**
 * 一次列表请求落地的结果。
 *
 * 桥的 query.set / page.set 要拿它写回执：行数必须来自**这次请求落地后的列表**，
 * 不能从桥闭包里读 state —— 请求返回时桥可能还是上一次渲染的实例，读到的是旧行数。
 */
export type StyleListLoadResult = {
    /** true = 新数据已提交到列表；false = 超时、失败或被新查询取代 */
    landed: boolean;
    /** 落地后当前页的行数 */
    count: number;
    /** 落地后的匹配总数 */
    total: number;
};

/** 删除款式的分身审批描述：目标必须来自当前卡片行，审批期间换页 / 重新查询会让它失效 */
export function toDeleteApproval(row: Style): UIActionApprovalDraft {
    const styleCode = toStringOrEmpty(row.StyleCode);
    const customer = toStringOrEmpty(row.Customer);
    return {
        title: '删除款式',
        summary: `将永久删除款式 ${styleCode || toStringOrEmpty(row.StyleID)}`
            + (customer ? `（客户：${customer}）` : '')
            + '，删除后不可恢复。',
        danger: true,
        target: {styleID: toStringOrEmpty(row.StyleID), styleCode},
    };
}

/** 颜色 / 尺码行的最小形状（`__key` 只在本表内当行标识，提交前剥掉） */
export type ColorSizeRow = {
    __key: string;
    Code: string;
    CodeID: string;
    Name: string;
    /** 是否启用（旧站表里是一列勾选框） */
    Enable: boolean;
    StyleID: string;
    StyleInfoID: string;
    NCID: string;
    NCName: string;
    CreateUser?: string;
    CreateTime?: string;
    UpdateUser?: string;
    UpdateTime?: string;
};

/** `__key` 由页面生成，与后端无关 */
let rowSeq = 0;
export function nextRowKey(): string {
    rowSeq += 1;
    return `row-${rowSeq}`;
}

/** 后端返回的颜色 / 尺码行 → 表格行（补齐本地字段） */
export function toColorSizeRow(source: Record<string, unknown>): ColorSizeRow {
    return {
        __key: nextRowKey(),
        Code: toStringOrEmpty(source.Code),
        CodeID: toStringOrEmpty(source.CodeID),
        Name: toStringOrEmpty(source.Name),
        Enable: source.Enable !== false,
        StyleID: toStringOrEmpty(source.StyleID),
        StyleInfoID: toStringOrEmpty(source.StyleInfoID),
        NCID: toStringOrEmpty(source.NCID),
        NCName: toStringOrEmpty(source.NCName),
        CreateUser: toStringOrEmpty(source.CreateUser),
        CreateTime: toStringOrEmpty(source.CreateTime),
        UpdateUser: toStringOrEmpty(source.UpdateUser),
        UpdateTime: toStringOrEmpty(source.UpdateTime),
    };
}

/** 提交前剥掉只在本表内有效的字段 */
export function stripColorSizeRow(row: ColorSizeRow): Record<string, unknown> {
    const {__key, ...rest} = row;
    void __key;
    return rest;
}

export type ColorSizeTableName = 'colors' | 'sizes';

/** 两类档案表在界面上真正可改的字段（隐藏主键由档案匹配带出） */
export const COLOR_SIZE_WRITABLE_FIELDS = ['Code', 'Name', 'Enable'] as const;
export const COLOR_WRITABLE_FIELDS = [...COLOR_SIZE_WRITABLE_FIELDS, 'NCName'] as const;

export function colorSizeWritableFields(name: ColorSizeTableName): readonly string[] {
    return name === 'colors' ? COLOR_WRITABLE_FIELDS : COLOR_SIZE_WRITABLE_FIELDS;
}

export function findDefdocByCode(dictionary: NCDefdoc[], code: string): NCDefdoc | undefined {
    const text = code.trim();
    if (!text) return undefined;
    return dictionary.find((item) => toStringOrEmpty(item.code) === text);
}

export function findDefdocByName(dictionary: NCDefdoc[], name: string): NCDefdoc | undefined {
    const text = name.trim();
    if (!text) return undefined;
    return dictionary.find((item) => toStringOrEmpty(item.name) === text);
}

/**
 * 把桥 / 行编辑给的原始值按界面规则补全。
 *
 * - 编码变了：按编码带出名称与 CodeID；
 * - 名称变了：按名称带出编码与 CodeID（尺码找不到时拒绝，颜色允许保留自由输入）；
 * - 颜色 NCName 变了：按名称带出 NCID。
 *
 * `applyRow` 只写这里返回的字段，所以隐藏主键必须在同一份 patch 里带出去。
 */
export function resolveColorSizePatch(
    name: ColorSizeTableName,
    dictionary: NCDefdoc[],
    current: Pick<ColorSizeRow, 'Code' | 'Name'> | undefined,
    values: Record<string, unknown>,
): Partial<Omit<ColorSizeRow, '__key'>> {
    const kind = name === 'colors' ? 'color' : 'size';
    const allowed = colorSizeWritableFields(name);
    const unknown = Object.keys(values).filter((key) => values[key] !== undefined && !allowed.includes(key));
    if (unknown.length > 0) {
        throw new Error(`不能写字段 ${unknown.join(' / ')}；可写字段：${allowed.join(' / ')}`);
    }

    const patch: Partial<Omit<ColorSizeRow, '__key'>> = {};
    if (values.Code !== undefined) patch.Code = toStringOrEmpty(values.Code).trim();
    if (values.Name !== undefined) patch.Name = toStringOrEmpty(values.Name).trim();
    if (values.Enable !== undefined) {
        if (typeof values.Enable !== 'boolean') throw new Error('Enable 只能是 true / false');
        patch.Enable = values.Enable;
    }
    if (kind === 'color' && values.NCName !== undefined) {
        patch.NCName = toStringOrEmpty(values.NCName).trim();
    }

    const prevCode = toStringOrEmpty(current?.Code);
    const prevName = toStringOrEmpty(current?.Name);
    if (patch.Code !== undefined && patch.Code !== prevCode) {
        const hit = findDefdocByCode(dictionary, patch.Code);
        if (hit) {
            if (patch.Name === undefined) patch.Name = toStringOrEmpty(hit.name);
            patch.CodeID = toStringOrEmpty(hit.pk_defdoc);
        } else if (patch.Code && kind === 'size') {
            throw new Error('尺码不存在：先从尺码档案里选一条');
        }
    } else if (patch.Name !== undefined && patch.Name !== prevName) {
        const hit = findDefdocByName(dictionary, patch.Name);
        if (hit) {
            if (patch.Code === undefined) patch.Code = toStringOrEmpty(hit.code);
            patch.CodeID = toStringOrEmpty(hit.pk_defdoc);
        } else if (patch.Name && kind === 'size') {
            throw new Error('尺码不存在：先从尺码档案里选一条');
        }
    }

    if (kind === 'color' && patch.NCName !== undefined) {
        const hit = findDefdocByName(dictionary, patch.NCName);
        if (hit) patch.NCID = toStringOrEmpty(hit.pk_defdoc);
        else if (patch.NCName) throw new Error('NC颜色不存在：先从颜色档案里选一条');
    }

    return patch;
}

/** 详情页表单覆盖的字段（颜色 / 尺码 / 附件 / 图片不在 Form 里，各自用 state） */
export type StyleFormValues = {
    StyleCode: string;
    StyleName: string;
    /** 分类名称（界面上显示的那个） */
    MaterialClassName: string;
    /** 分类主键（`MaterialClass`，隐藏字段，随分类名称一起写） */
    MaterialClass: string;
    Customer: string;
    StyleType: string;
    StyleTag: string;
    Measdoc: string;
    Ywy: string;
    YwyNo: string;
    CostPrice: number | null;
    CustMinPrice: number | null;
};

/** 后端 Style → 表单初值（null 统一成空串，InputNumber 留 null） */
export function toStyleFormValues(detail: Style | null | undefined): StyleFormValues {
    const source = detail ?? {};
    return {
        StyleCode: toStringOrEmpty(source.StyleCode),
        StyleName: toStringOrEmpty(source.StyleName),
        MaterialClassName: toStringOrEmpty(source.MaterialClassName),
        MaterialClass: toStringOrEmpty(source.MaterialClass),
        Customer: toStringOrEmpty(source.Customer),
        StyleType: toStringOrEmpty(source.StyleType),
        StyleTag: toStringOrEmpty(source.StyleTag),
        Measdoc: toStringOrEmpty(source.Measdoc),
        Ywy: toStringOrEmpty(source.Ywy),
        YwyNo: toStringOrEmpty(source.YwyNo),
        CostPrice: typeof source.CostPrice === 'number' ? source.CostPrice : null,
        CustMinPrice: typeof source.CustMinPrice === 'number' ? source.CustMinPrice : null,
    };
}
