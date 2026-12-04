/**
 * 打样单「新增 / 编辑 / 复制」表单弹窗的界面桥（页面 V0386_V0387_V0388 的 form 那一层）。
 *
 * 弹窗一打开，它顶掉页面的工具栏动作 / 查询条件 / 列表数据，成为 agent 此刻的视野；
 * 关闭后自动让位 —— 覆盖规则由桥统一实现（见 ui-bridge/handler.ts 的 composeSnapshot），
 * 这里只回答「这个弹窗有哪些字段、怎么填、提交意味着什么」，以及「下面两张明细怎么读写」。
 *
 * ## 字段表是唯一真相
 *
 * `DY_ORDER_FORM_FIELDS` 同时被弹窗的 JSX 与桥使用（`DyOrderEdit.tsx` 从这里 import
 * 并 `map` 渲染）：界面上少一个字段、agent 那儿也少一条，不会出现平行维护的两份。
 *
 * ## 哪些字段不是「填一个值」
 *
 * - **业务员**：界面是姓名输入框，失焦查人员档案回填工号（`YwyNo`）。桥写姓名时走同一条路，
 *   查不到就拒绝 —— 只写姓名会让保存带着旧工号入库。
 * - **样品类别 / 样品等级**：界面上是下拉，值分别是类别 ID 与 1/2，模型手里只有名称，
 *   所以接受名称并解析成值，解析不唯一就拒绝。
 * - **颜色尺码矩阵 / 缝制辅料**：两张明细，走 `items.*` 命令，不走 `form.set`。
 * - **样品图片 / 打样单附件**：上传控件的产物（URL），手填等于造脏数据，标成只读。
 * - **YwyNo / ExtendFileName / Image / ExtendFile**：隐藏字段，由上面的入口带出。
 */

import type {FormInstance} from 'antd';
import {findEmployeeNoByName} from '@/services/employee';
import type {UIAction, UIField, UIFieldType, UIForm, UIGuide} from '@/pages/agent/protocol';
import {
    createFormWriteHandlers,
    createFormWriter,
    type FieldOutcome,
    type FormFieldSpec,
    toAgentValue,
    type UIDialogHost,
} from '@/pages/agent/ui-bridge';
import {toNumberOrNull, toStringOrEmpty} from '@/utils';
import type {FormMode} from '../../types';
import type {ColorSizeMatrixApi} from './ColorSizeMatrix';
import type {SewItemsTableApi} from './SewItemsTable';

/** 下拉候选的来源：由弹窗把已经取到的数据传进来（桥不自己请求字典） */
export type DyOrderOptionSource = 'simpleTypes' | 'productTypes' | 'dyUsers' | 'workPlaces' | 'ypLevels';

/** 一个候选：`value` 是写进表单的值，`label` 是界面上显示的文字 */
export type DyOrderOptionPair = {label: string; value: string};

/** 字段的控件形态：既决定 JSX 怎么渲染，也决定桥怎么对待它 */
export type DyOrderFormControl =
    | 'input'
    | 'textarea'
    | 'select'
    | 'date'
    /** 颜色 × 尺码 × 数量矩阵（明细，走 items.*） */
    | 'colorMatrix'
    /** 缝制辅料表（明细，走 items.*） */
    | 'sewItems'
    /** 样品图片：上传控件 */
    | 'imageUpload'
    /** 打样单附件：上传控件 */
    | 'fileUpload'
    /** 隐藏字段：由其它入口带出 */
    | 'hidden';

export type DyOrderFormField = {
    /** 字段 id，就是 Form.Item 的 name */
    id: string;
    label: string;
    control: DyOrderFormControl;
    type: UIFieldType;
    /** 栅格宽度（一行三列 = 8）；不给就整行 */
    span?: number;
    required?: boolean;
    /** antd 校验提示语（与界面上原来的文案一致，改动了就是改了用户体验） */
    requiredMessage?: string;
    placeholder?: string;
    /** 下拉候选来源 */
    optionSource?: DyOrderOptionSource;
    showSearch?: boolean;
    /** textarea 的行数 */
    rows?: number;
    readOnly?: boolean;
    readOnlyReason?: string;
    /** 给 agent 的补充说明（快照里的 hint） */
    hint?: string;
};

/** 上传产物的统一原因：这三个都是「文件传完才有值」，手填等于造脏数据 */
const UPLOAD_READONLY = '界面是上传控件，这里的值（URL / 文件名）由上传结果带出；要换图 / 换附件请让用户在界面上传';

/** 明细字段的统一原因：它们不是「一个值」，而是两张表 */
const DETAIL_READONLY = '这是明细表：用 items.get 读、items.update / items.add / items.remove 改，不要用 form.set 写';

/**
 * 表单字段（顺序 = 界面顺序）。
 *
 * 前 12 个是顶部三列栅格；其余按顺序整行排下来（图片、两段要求、矩阵、备注、辅料、附件）。
 * `YwyNo` / `Image` / `ExtendFile` / `ExtendFileName` 隐藏，但仍要登记：隐藏不等于不存在，
 * 桥要让模型看到「工号回填了没有」「附件传了没有」。
 */
export const DY_ORDER_FORM_FIELDS: DyOrderFormField[] = [
    {id: 'StyleCode', label: '款号', control: 'input', type: 'text', span: 8, required: true, requiredMessage: '请输入款号', placeholder: '请输入款号'},
    {id: 'ProductName', label: '款名称', control: 'input', type: 'text', span: 8, required: true, requiredMessage: '请输入款名称', placeholder: '请输入款名称'},
    {id: 'SimpleTypeID', label: '样品类别', control: 'select', type: 'select', span: 8, required: true, requiredMessage: '请选样品类别', optionSource: 'simpleTypes'},
    {
        id: 'YPLevel',
        label: '样品等级',
        control: 'select',
        type: 'select',
        span: 8,
        required: true,
        requiredMessage: '请选样品等级',
        optionSource: 'ypLevels',
        hint: '界面下拉：常规款 / 精品款（值是 1 / 2）',
    },
    {id: 'WorkPlace', label: '生产基地', control: 'select', type: 'select', span: 8, required: true, requiredMessage: '请选样基地', optionSource: 'workPlaces'},
    {
        id: 'ProductType',
        label: '产品类型',
        control: 'select',
        type: 'select',
        span: 8,
        required: true,
        requiredMessage: '请选样产品类型',
        optionSource: 'productTypes',
        showSearch: true,
        hint: '候选是从当前列表数据里派生出来的（不是独立字典），列表里没出现过的类型这里也选不到',
    },
    {id: 'OrderCode', label: '订单号', control: 'input', type: 'text', span: 8, placeholder: '请输入订单号', hint: '部分样品类别必填（保存时会校验）'},
    {id: 'EndDate', label: '样品交期', control: 'date', type: 'date', span: 8, required: true, requiredMessage: '请选择日期'},
    {
        id: 'Ywy',
        label: '业务员',
        control: 'input',
        type: 'text',
        span: 8,
        required: true,
        requiredMessage: '请输入姓名',
        placeholder: '请输入姓名',
        hint: '填**姓名**：写完会去人员档案里查工号（YwyNo），查不到会拒绝',
    },
    {id: 'DyUser', label: '打样师', control: 'select', type: 'select', span: 8, optionSource: 'dyUsers', showSearch: true},
    {id: 'Customer', label: '客户代号', control: 'input', type: 'text', span: 8, placeholder: '客户代号'},
    {id: 'Image', label: '样品图片', control: 'imageUpload', type: 'readonly', readOnly: true, readOnlyReason: UPLOAD_READONLY},
    {id: 'CustomerMemo', label: '客户要求', control: 'textarea', type: 'textarea', rows: 2, placeholder: '客户要求'},
    {id: 'DyeMemo', label: '染色要求', control: 'textarea', type: 'textarea', rows: 2, placeholder: '染色要求'},
    {
        id: 'ColorSize',
        label: '样衣[颜色/尺码/数量]',
        control: 'colorMatrix',
        type: 'readonly',
        required: true,
        readOnly: true,
        readOnlyReason: DETAIL_READONLY,
        hint: '保存前要求至少一格数量大于 0（界面上会说「颜色,数量不能为空」）',
    },
    {id: 'Memo', label: '打样备注', control: 'textarea', type: 'textarea', rows: 2, placeholder: '备注是重要内容信息，研发部必须重视'},
    {id: 'SewItems', label: '缝制辅料', control: 'sewItems', type: 'readonly', readOnly: true, readOnlyReason: DETAIL_READONLY},
    {id: 'SewMemo', label: '缝制工艺要求', control: 'textarea', type: 'textarea', rows: 2, placeholder: '缝制工艺要求'},
    {
        id: 'ExtendFile',
        label: '上传打样单附件',
        control: 'fileUpload',
        type: 'readonly',
        readOnly: true,
        readOnlyReason: UPLOAD_READONLY,
        hint: '除打色筒布 / 颜色样 / 面料样 / 测试样等免附件类别外，保存时必须有附件（必须在界面上传）',
    },
    {id: 'ExtendFileName', label: '附件文件名', control: 'hidden', type: 'readonly', readOnly: true, readOnlyReason: UPLOAD_READONLY},
    {
        id: 'YwyNo',
        label: '业务员工号',
        control: 'hidden',
        type: 'readonly',
        readOnly: true,
        readOnlyReason: '由「业务员」姓名查人员档案带出：写 Ywy 就够，别单独写它',
    },
];

/** 顶部三列栅格区的字段（有 span 的那些），JSX 用它们铺 Row */
export const DY_ORDER_GRID_FIELDS: DyOrderFormField[] = DY_ORDER_FORM_FIELDS.filter((field) => Boolean(field.span));

/** 整行块（图片 / 文本域 / 两张明细 / 附件 / 隐藏字段），JSX 按顺序排下来 */
export const DY_ORDER_STACK_FIELDS: DyOrderFormField[] = DY_ORDER_FORM_FIELDS.filter((field) => !field.span);

const FIELD_BY_ID = new Map(DY_ORDER_FORM_FIELDS.map((field) => [field.id, field]));

/** 明细里的两张表：命令里的 `table` 参数就认这两个值 */
const DETAIL_TABLES = ['colorSize', 'sewItems'] as const;
type DetailTable = (typeof DETAIL_TABLES)[number];

/** 颜色矩阵的列目录（一行 = 某颜色某尺码的数量） */
const COLOR_SIZE_COLUMNS = [
    {field: 'Color', title: '颜色'},
    {field: 'Size', title: '尺码'},
    {field: 'Qty', title: '数量', type: 'number' as const},
];

/** 缝制辅料表的列目录（与 `SewItemsTable` 的四列一致） */
const SEW_ITEM_COLUMNS = [
    {field: 'ItemType', title: '辅料类别'},
    {field: 'ItemColor', title: '辅料颜色'},
    {field: 'ItemVendor', title: '指定供应商'},
    {field: 'ExtendVal1', title: '备注'},
];

const FORM_GUIDE: UIGuide = {
    summary: '打样单表单弹窗：上半是单据头（款号 / 款名称 / 样品类别 / 交期 / 业务员…），'
        + '下半是两张明细（颜色尺码数量矩阵、缝制辅料）与上传区',
    steps: [
        '先用 form.setMany 一次把单据头填齐：款号（StyleCode）/ 款名称（ProductName）/ 样品类别（SimpleTypeID）/'
            + '样品等级（YPLevel）/ 生产基地（WorkPlace）/ 产品类型（ProductType）/ 样品交期（EndDate）/ 业务员（Ywy）都是必填',
        '样品类别与样品等级可以直接写名称（「缝制样」「常规款」），桥会解析成值；写 ID / 1 / 2 也认',
        '业务员写**姓名**：桥会查人员档案把工号（YwyNo）一起带出；查不到会拒绝，让你确认姓名',
        '再看看样品类别的附加要求：某些类别必须填订单号（OrderCode），除打色筒布 / 颜色样 / 面料样 / 测试样外必须有附件',
        '明细用 items.get 看当前有什么；加 / 改 / 删用 items.add / items.update / items.remove（table 选 colorSize 或 sewItems）',
        '颜色矩阵一行 = 某颜色某尺码的数量（rowId 形如「红色/M」）；尺码列不存在时写一格会自动补上',
        '最后 form.submit 保存：先跑界面同一套校验（必填 / 明细 / 附件 / 角色），再落库；失败原因原样回给你',
        '不保存就 form.cancel 关掉弹窗',
    ],
    terms: {
        颜色矩阵: 'ColorSize，一行 = 颜色 + 尺码 + 数量；数量为 0 的组合不提交（等于删掉那一格）',
        缝制辅料: 'SewItems，一行 = 辅料类别 / 辅料颜色 / 指定供应商 / 备注',
        业务员: 'Ywy（姓名）+ YwyNo（工号）：界面上只填姓名，工号是查档案带出的',
        样品等级: 'YPLevel，1=常规款，2=精品款',
        复制: 'copy 模式：拉原单内容、清主键、交期推到 8 天后（旧系统同样口径）',
    },
    cautions: [
        '明细改动（items.*）只活在弹窗里，**点保存才入库**；关掉弹窗这些改动就没了',
        '样品图片与打样单附件是上传控件：桥不能把文件塞进去，要换附件只能让用户在界面上传',
        '颜色矩阵的「颜色」与「尺码」是行 / 列的标识：改名会把整行 / 整列一起改，改之前先确认没有重名',
        '缝制辅料表末尾那行是**等输入的空行**，不是明细（items.get 不会列它，保存时会被滤掉）',
        '业务员姓名必须能在人员档案里查到；查不到时桥不会硬写，请让用户确认姓名或改由界面选择',
        '保存失败时原因在回执里（必填项、明细为空、缺附件、角色限制、后端原话），照着改完再提交',
    ],
};

/** 明细的写入门槛与「读到的是不是真的空」 */
function detailApiOf<T>(api: T | null, name: string): T {
    if (!api) {
        throw new Error(`${name}还没渲染出来：稍后重试；反复不行就让用户在界面上看一眼`);
    }
    return api;
}

/** 颜色矩阵的 rowId：`颜色/尺码`。业务上说的「红色 M 码几件」就是这一格 */
function colorCellKey(color: string, size: string): string {
    return `${color}/${size}`;
}

/** 解析颜色矩阵的 rowId；颜色里含 `/` 时会被截断，所以提醒写完整值 */
function parseColorCellKey(key: string): { color: string; size: string } | null {
    const index = key.indexOf('/');
    if (index <= 0 || index === key.length - 1) return null;
    return {color: key.slice(0, index), size: key.slice(index + 1)};
}

/** 取整并夹到区间内 */
function clampInt(value: unknown, fallback: number, min: number, max: number): number {
    if (value === null || value === undefined || value === '') return fallback;
    const num = Math.floor(toNumberOrNull(value) ?? fallback);
    if (num < min) return min;
    if (num > max) return max;
    return num;
}

/** 解析 `{字段: 新值}`：对象，或它的 JSON 字符串（模型常把结构化数据序列化后再传） */
function parseValues(input: unknown): Record<string, unknown> | null {
    let source = input;
    if (typeof source === 'string') {
        try {
            source = JSON.parse(source) as unknown;
        } catch {
            return null;
        }
    }
    if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
    return source as Record<string, unknown>;
}

/** `table` 参数：省略时按颜色矩阵处理（模型最常改的是数量），但值必须能认出来 */
function parseTable(raw: unknown): DetailTable {
    const text = toStringOrEmpty(raw).trim();
    if (!text) return 'colorSize';
    if ((DETAIL_TABLES as readonly string[]).includes(text)) return text as DetailTable;
    throw new Error(`table 只能是 ${DETAIL_TABLES.join(' / ')}，收到「${text}」`);
}

/** 候选 → 一句对照（`名称=值`）：模型按名称也能选对 */
function describeOptions(pairs: DyOrderOptionPair[]): string {
    if (pairs.length === 0) return '（当前没有候选）';
    const text = pairs
        .slice(0, 20)
        .map((pair) => (pair.value === pair.label ? pair.label : `${pair.label}=${pair.value}`))
        .join('、');
    return pairs.length > 20 ? `${text} 等 ${pairs.length} 个` : text;
}

/**
 * 下拉值解析：先认值，再认界面上的名称，最后才按唯一包含匹配。
 *
 * 与列表页查询桥同一条规则：模型看的是界面（「缝制样」「常规款」），
 * 不会先去查 GUID；而零条 / 多条一律拒绝 —— 替它挑一条等于赌运气。
 */
function matchOption(
    raw: unknown,
    pairs: DyOrderOptionPair[],
    label: string,
): { ok: true; value: string } | { ok: false; message: string } {
    const keyword = toStringOrEmpty(raw).trim();
    if (!keyword) return {ok: true, value: ''};
    const lower = keyword.toLowerCase();
    const exact = pairs.filter(
        (pair) => pair.value.toLowerCase() === lower || pair.label.toLowerCase() === lower,
    );
    const hit = exact.length > 0
        ? exact
        : pairs.filter(
            (pair) => pair.value.toLowerCase().includes(lower) || pair.label.toLowerCase().includes(lower),
        );
    if (hit.length === 1) return {ok: true, value: hit[0].value};
    if (hit.length === 0) {
        return {
            ok: false,
            message: `未设置「${label}」= ${keyword}：不在候选里，可选 ${describeOptions(pairs)}`,
        };
    }
    return {
        ok: false,
        message: `未设置「${label}」= ${keyword}：匹配到 ${hit.length} 个候选，请写完整值，可选 ${describeOptions(pairs)}`,
    };
}

/**
 * 业务员：写姓名 + 查工号。
 *
 * 与界面上「输入姓名 → 失焦」同一条路。查不到就**不写**：只写姓名会让保存带着旧工号入库，
 * 界面上还会留一句「姓名错误或员工不存在」，两处都不对。
 */
async function setYwy(
    ctx: DyOrderEditBridgeContext,
    value: unknown,
): Promise<FieldOutcome> {
    const name = toStringOrEmpty(value).trim();
    if (!name) {
        return {
            ok: false,
            message: '未设置「业务员」：业务员必填，清空请让用户在界面上改（工号要一起清）',
        };
    }
    let employeeNo = '';
    try {
        employeeNo = (await findEmployeeNoByName(name)) ?? '';
    } catch {
        return {
            ok: false,
            message: `未设置「业务员」= ${name}：查人员档案失败了（网络 / 后端），稍后重试`,
        };
    }
    if (!employeeNo) {
        return {
            ok: false,
            message: `未设置「业务员」= ${name}：人员档案里查不到这个人（姓名要完全一致）。` +
                '请让用户确认姓名，或由用户在界面上改',
        };
    }
    ctx.form.setFieldsValue({Ywy: name, YwyNo: employeeNo});
    return {ok: true, message: `已设置「业务员」= ${name}（工号 ${employeeNo} 一并带出）`};
}

/** 样品类别：名称 / ID 都能写，落库前统一成 TypeID */
function setSimpleType(
    ctx: DyOrderEditBridgeContext,
    value: unknown,
): FieldOutcome {
    const hit = matchOption(value, ctx.optionsOf('simpleTypes'), '样品类别');
    if (!hit.ok) return {ok: false, message: hit.message};
    if (!hit.value) {
        return {ok: false, message: '未设置「样品类别」：它是必填项，清空请让用户在界面上改'};
    }
    ctx.form.setFieldsValue({SimpleTypeID: hit.value});
    return {ok: true, message: `已设置「样品类别」= ${hit.value}`};
}

/** 样品等级：1 / 2 或「常规款」/「精品款」 */
function setYpLevel(
    ctx: DyOrderEditBridgeContext,
    value: unknown,
): FieldOutcome {
    const hit = matchOption(value, ctx.optionsOf('ypLevels'), '样品等级');
    if (!hit.ok) return {ok: false, message: hit.message};
    if (!hit.value) {
        return {ok: false, message: '未设置「样品等级」：它是必填项，清空请让用户在界面上改'};
    }
    ctx.form.setFieldsValue({YPLevel: hit.value});
    return {ok: true, message: `已设置「样品等级」= ${hit.value}`};
}

/** 顺序字段：写完之后界面还要做一件事（查工号 / 解析候选） */
const SEQUENCED_IDS = new Set(['Ywy', 'SimpleTypeID', 'YPLevel']);

/** 交给写入引擎的字段表：与快照里的字段目录同源 */
function writerFields(ctx: DyOrderEditBridgeContext): FormFieldSpec[] {
    return DY_ORDER_FORM_FIELDS.map((field) => ({
        id: field.id,
        label: field.label,
        type: field.type,
        // 下拉的候选每次调用时取：产品类型是从列表数据派生的，会变
        options: field.optionSource
            ? ctx.optionsOf(field.optionSource).map((pair) => pair.value)
            : undefined,
        required: field.required,
        readOnly: field.readOnly,
        readOnlyReason: field.readOnlyReason,
    }));
}

/** 字段此刻的样子：取值、锁、报错、候选 */
function currentFields(ctx: DyOrderEditBridgeContext): UIField[] {
    const values = ctx.form.getFieldsValue() as Record<string, unknown>;
    const errorMap = new Map<string, string[]>();
    ctx.form.getFieldsError().forEach((item) => {
        if (item.errors.length === 0) return;
        errorMap.set(String(item.name), item.errors);
    });

    return DY_ORDER_FORM_FIELDS.map((field) => {
        const spec: UIField = {
            id: field.id,
            label: field.label,
            type: field.type,
            /*
             * 明细字段不给 value：它们不是「一个值」，给一个数组只会让模型以为
             * 那就是可以直接 form.set 的东西。要读明细走 items.get。
             */
            value: field.control === 'colorMatrix' || field.control === 'sewItems'
                ? undefined
                : toAgentValue(values[field.id]),
            readOnly: field.readOnly || ctx.fieldLock(field.id) !== null,
            errors: errorMap.get(field.id),
        };
        if (field.required) spec.required = true;
        if (field.optionSource) {
            spec.options = ctx.optionsOf(field.optionSource).map((pair) => pair.value);
        }
        if (field.readOnly) spec.hint = field.readOnlyReason;
        else if (field.optionSource) {
            spec.hint = `${field.hint ? `${field.hint}；` : ''}可写名称或值：${describeOptions(ctx.optionsOf(field.optionSource))}`;
        } else if (field.hint) {
            spec.hint = field.hint;
        } else if (field.control === 'textarea') {
            spec.hint = '多行文本（自由填写）';
        }
        return spec;
    });
}

/** 弹窗打开时的动作表：改字段 / 读明细 / 改明细 / 保存 / 关闭 */
function formActions(): UIAction[] {
    return [
        {
            id: 'form.setMany',
            label: '一次性设置多个字段',
            group: 'form',
            effect: 'action',
            params: [
                {
                    name: 'values',
                    type: 'object',
                    required: true,
                    hint:
                        '字段 id → 新值的对象（也接受它的 JSON 字符串），例如 ' +
                        '{"StyleCode":"DY2026001","ProductName":"圆领T恤","SimpleTypeID":"缝制样","YPLevel":"常规款"}' +
                        '。字段 id 见 form.fields[].id；**一次传齐，不要一个字段调一次**。' +
                        '明细（ColorSize / SewItems）不在这里，用 items.*',
                },
            ],
        },
        {
            id: 'form.set',
            label: '设置单个字段',
            group: 'form',
            effect: 'action',
            params: [
                {name: 'field', type: 'text', required: true, hint: '字段 id（见 form.fields[].id），例如 Ywy'},
                {name: 'value', type: 'text', hint: '新值；日期用 YYYY-MM-DD；业务员填姓名'},
            ],
        },
        {
            id: 'items.get',
            label: '读取明细（颜色矩阵 / 缝制辅料）',
            group: 'form',
            returns: 'result',
            effect: 'read',
            params: [
                {
                    name: 'table',
                    type: 'text',
                    options: [...DETAIL_TABLES],
                    hint: '只读哪张表：colorSize（默认）或 sewItems；不给 = 两张都给',
                },
                {
                    name: 'limit',
                    type: 'number',
                    hint: '每张表最多返回多少行，默认 100、上限 200',
                },
            ],
        },
        {
            id: 'items.update',
            label: '改明细的一行',
            group: 'form',
            effect: 'action',
            params: [
                {
                    name: 'table',
                    type: 'text',
                    required: true,
                    options: [...DETAIL_TABLES],
                    hint: 'colorSize（颜色矩阵）或 sewItems（缝制辅料）',
                },
                {
                    name: 'rowId',
                    type: 'text',
                    required: true,
                    hint: '行标识（items.get 返回的 rowId）：颜色矩阵形如「红色/M」，辅料表是内部行号',
                },
                {
                    name: 'values',
                    type: 'object',
                    required: true,
                    hint: '字段 → 新值。颜色矩阵可写 Color / Size / Qty（改 Color 或 Size = 把这一格搬到新颜色 / 新尺码）；' +
                        '辅料表可写 ItemType / ItemColor / ItemVendor / ExtendVal1',
                },
            ],
        },
        {
            id: 'items.add',
            label: '加一行明细',
            group: 'form',
            effect: 'action',
            params: [
                {
                    name: 'table',
                    type: 'text',
                    required: true,
                    options: [...DETAIL_TABLES],
                    hint: 'colorSize（颜色矩阵）或 sewItems（缝制辅料）',
                },
                {
                    name: 'values',
                    type: 'object',
                    required: true,
                    hint: '颜色矩阵要 Color + Size + Qty（Qty 必须大于 0；颜色 / 尺码不存在会自动补行 / 补列）；' +
                        '辅料表给 ItemType 等四列',
                },
                {
                    name: 'afterRowId',
                    type: 'text',
                    hint: '辅料表：插在这一行后面（不给就接在最后一行有内容的后面）；颜色矩阵不需要',
                },
            ],
        },
        {
            id: 'items.remove',
            label: '删明细的一行',
            group: 'form',
            effect: 'action',
            params: [
                {
                    name: 'table',
                    type: 'text',
                    required: true,
                    options: [...DETAIL_TABLES],
                    hint: 'colorSize（颜色矩阵）或 sewItems（缝制辅料）',
                },
                {name: 'rowId', type: 'text', required: true, hint: '要删的行 rowId（items.get 返回的）'},
            ],
        },
        {id: 'form.submit', label: '保存', group: 'form', effect: 'action'},
        {id: 'form.cancel', label: '取消（关闭弹窗）', group: 'form', effect: 'action'},
    ];
}

/** 弹窗交给桥的东西：只有状态与能力，没有桥的结构 */
export type DyOrderEditBridgeContext = {
    /** 弹窗标题（按模式变：新增 / 编辑 / 复制） */
    title: string;
    mode: FormMode;
    /** 正在编辑的单据主键；新增时为 null */
    recordId: string | null;
    /** antd 表单实例：取值与校验报错都向它要，弹窗不另存一份 */
    form: FormInstance<Record<string, unknown>>;
    /**
     * 单据数据落地没有。
     *
     * 编辑 / 复制要先把详情拉回来：那之前字段是空的、两张明细也没渲染 ——
     * 不当作就绪的话，模型会以为「这份单据本来就这么空」。
     */
    isReady: () => boolean;
    /** 详情加载失败的原因（空串 = 没失败）：界面只有一句 toast，模型看不到 */
    loadError: () => string;
    /**
     * 这个字段此刻为什么改不了（null = 可以改）。
     *
     * 锁定规则只写在弹窗里一处（加载中 / 保存中），界面上的 `disabled` 与桥共用它。
     */
    fieldLock: (fieldId: string) => string | null;
    /** 下拉候选（与界面同一个来源：样品类别 / 产品类型 / 打样师 / 生产基地 / 样品等级） */
    optionsOf: (source: DyOrderOptionSource) => DyOrderOptionPair[];
    /** 颜色矩阵的命令式 API（明细没渲染时是 null） */
    colorSize: () => ColorSizeMatrixApi | null;
    /** 缝制辅料表的命令式 API（明细没渲染时是 null） */
    sewItems: () => SewItemsTableApi | null;
    /** 明细此刻为什么不能改（null = 能改） */
    itemsLock: () => string | null;
    /**
     * 保存。`ok` 只在**真的入库**后才为 true；失败时 `message` 是可修复的原因。
     *
     * 走的是界面上「保存」的同一条路（antd 必填校验 → 业务校验 → 落库）。
     */
    submit: () => Promise<{ ok: boolean; message: string }>;
    close: () => void;
};

/**
 * 装配弹窗的界面桥宿主。
 *
 * 吃的是**取值函数**而不是 ctx 对象本身：字段表、动作表、就绪状态都在被调用的那一刻才读，
 * 所以宿主对象不必跟着每次渲染重建，读到的也永远是最新的表单内容。
 */
export function createDyOrderEditBridge(read: () => DyOrderEditBridgeContext): UIDialogHost {
    const writer = createFormWriter({
        fields: () => writerFields(read()),
        fieldLock: (fieldId) => read().fieldLock(fieldId),
        write: (patch) => read().form.setFieldsValue(patch),
        /*
         * 顺序字段：业务员 / 样品类别 / 样品等级。
         *
         * **不标 `unlocksOthers`**：本弹窗没有「写完这个字段，别的字段才解锁」的情形 ——
         * 锁只有加载中 / 保存中两种，与具体字段无关。标上只会让一次 setMany 白等一轮摘锁。
         */
        sequenced: DY_ORDER_FORM_FIELDS.filter((field) => SEQUENCED_IDS.has(field.id)).map((field) => ({
            id: field.id,
            run: async (value: unknown): Promise<FieldOutcome> => {
                const ctx = read();
                if (field.id === 'Ywy') return await setYwy(ctx, value);
                if (field.id === 'SimpleTypeID') return setSimpleType(ctx, value);
                return setYpLevel(ctx, value);
            },
        })),
    });

    /** 明细的写入门槛：数据没到、表格没渲染都不许写 */
    const writableDeps = (ctx: DyOrderEditBridgeContext) => {
        const lock = ctx.itemsLock();
        if (lock) throw new Error(lock);
        if (!ctx.isReady()) {
            throw new Error('单据数据还在加载：等它回来再改（那之后表单与明细会整体重铺，现在改了也留不住）');
        }
    };

    return {
        snapshot: (): UIForm => {
            const ctx = read();
            const errors: string[] = [];
            if (!ctx.isReady()) errors.push('单据数据还在加载：字段与明细会整体重铺，等它就绪再改');
            else if (ctx.loadError()) errors.push(`详情加载失败：${ctx.loadError()}`);
            return {
                id: 'dyOrderEdit',
                title: ctx.title,
                mode: ctx.mode,
                recordId: ctx.recordId,
                fields: currentFields(ctx),
                errors,
            };
        },
        actions: () => formActions(),
        handlers: {
            ...createFormWriteHandlers(writer),
            'items.get': (params) => {
                const ctx = read();
                if (!ctx.isReady()) {
                    throw new Error('单据数据还在加载：等它回来再读（现在读到的是空明细，不是「没有明细」）');
                }
                const raw = toStringOrEmpty(params.table).trim();
                const wantColor = !raw || raw === 'colorSize';
                const wantSew = !raw || raw === 'sewItems';
                if (!wantColor && !wantSew) {
                    throw new Error(`table 只能是 ${DETAIL_TABLES.join(' / ')}，不给就两张都给`);
                }
                const limit = clampInt(params.limit, 100, 1, 200);
                const result: Record<string, unknown> = {};

                if (wantColor) {
                    const api = detailApiOf(ctx.colorSize(), '颜色矩阵');
                    const cells = api.getCells();
                    const picked = cells.slice(0, limit).map((cell) => ({
                        rowId: colorCellKey(cell.Color, cell.Size),
                        Color: cell.Color,
                        Size: cell.Size,
                        Qty: cell.Qty,
                    }));
                    result.colorSize = {
                        columns: COLOR_SIZE_COLUMNS,
                        sizes: api.getSizes(),
                        total: cells.length,
                        count: picked.length,
                        hasMore: picked.length < cells.length,
                        rows: picked,
                        note:
                            '一行 = 某颜色某尺码的数量；rowId 是「颜色/尺码」。数量为 0 的组合不在明细里（也不提交）；' +
                            '改数量 / 颜色 / 尺码用 items.update，加一格用 items.add，删一格用 items.remove',
                    };
                }

                if (wantSew) {
                    const api = detailApiOf(ctx.sewItems(), '缝制辅料表');
                    const rows = api.getRows();
                    const picked = rows.slice(0, limit).map((row) => ({...row}));
                    result.sewItems = {
                        columns: SEW_ITEM_COLUMNS,
                        total: rows.length,
                        count: picked.length,
                        hasMore: picked.length < rows.length,
                        rows: picked,
                        note:
                            '末尾那行「等输入」的空行不在明细里；改一格用 items.update，加一行用 items.add' +
                            '（afterRowId 决定插在哪），删一行用 items.remove',
                    };
                }
                if (!wantColor || !wantSew) {
                    result.note = '改动只活在弹窗里：点「保存」（form.submit）才会入库';
                }
                return result;
            },
            'items.update': (params) => {
                const ctx = read();
                writableDeps(ctx);
                const table = parseTable(params.table);
                const rowId = toStringOrEmpty(params.rowId).trim();
                if (!rowId) throw new Error('需要 rowId：先 items.get 取一下，别用行号或颜色名代替');
                const values = parseValues(params.values);
                if (!values) {
                    throw new Error('需要 values：{字段: 新值}（对象或它的 JSON 字符串），字段见 items.get 返回的 columns');
                }
                if (Object.keys(values).length === 0) throw new Error('values 是空的，没有要改的格子');

                if (table === 'colorSize') {
                    const cell = parseColorCellKey(rowId);
                    if (!cell) {
                        throw new Error(
                            `rowId 要写成「颜色/尺码」（例如 红色/M），收到「${rowId}」。` +
                            '不确定就先 items.get 看一眼',
                        );
                    }
                    const api = detailApiOf(ctx.colorSize(), '颜色矩阵');
                    const existing = api.getCells().find(
                        (item) => item.Color === cell.color && item.Size === cell.size,
                    );
                    if (!existing) {
                        throw new Error(
                            `矩阵里没有「${rowId}」这一格（数量为 0 的格子不在明细里）：要新建用 items.add`,
                        );
                    }
                    const color = values.Color === undefined
                        ? cell.color
                        : toStringOrEmpty(values.Color).trim();
                    const size = values.Size === undefined
                        ? cell.size
                        : toStringOrEmpty(values.Size).trim();
                    const qty = values.Qty === undefined ? existing.Qty : toNumberOrNull(values.Qty);
                    if (!color || !size) throw new Error('颜色与尺码不能为空：空的行不会提交，等于删掉');
                    if (qty === null) throw new Error(`Qty = ${toStringOrEmpty(values.Qty)} 不是数字`);

                    if (color !== cell.color || size !== cell.size) {
                        // 搬格：先清旧位置，再写到新位置（矩阵里同一格只能有一个数量）
                        api.setCell(cell.color, cell.size, 0);
                        api.setCell(color, size, qty);
                        return `已把「${rowId}」改成 ${color}/${size}，数量 ${qty}（改动只活在弹窗里，保存才入库）`;
                    }
                    api.setCell(color, size, qty);
                    return qty > 0
                        ? `已把「${rowId}」的数量改成 ${qty}（改动只活在弹窗里，保存才入库）`
                        : `已把「${rowId}」的数量清成 0（0 不提交，等于删掉这一格）`;
                }

                const api = detailApiOf(ctx.sewItems(), '缝制辅料表');
                const rows = api.getRows();
                const row = rows.find((item) => item.rowId === rowId);
                if (!row) {
                    const sample = rows
                        .slice(0, 8)
                        .map((item) => `${item.rowId}（${item.ItemType || '类别空'}）`)
                        .join('、');
                    throw new Error(
                        `缝制辅料表里没有 rowId=${rowId} 的行。现有行：${sample || '（这张表一行都没有）'}` +
                        '。rowId 请用 items.get 返回的那个，不要用行号',
                    );
                }
                const patch: Record<string, string> = {};
                ['ItemType', 'ItemColor', 'ItemVendor', 'ExtendVal1'].forEach((field) => {
                    if (values[field] === undefined) return;
                    patch[field] = toStringOrEmpty(values[field]);
                });
                if (Object.keys(patch).length === 0) {
                    throw new Error(
                        '缝制辅料表可写的字段是 ItemType / ItemColor / ItemVendor / ExtendVal1：' +
                        `收到 ${Object.keys(values).join('、')}`,
                    );
                }
                if (!api.updateRow(rowId, patch)) {
                    throw new Error(`改 rowId=${rowId} 失败：这一行可能刚被删掉，重新 items.get 一次`);
                }
                return `已改缝制辅料第 ${rows.indexOf(row) + 1} 行（rowId ${rowId}）共 ${Object.keys(patch).length} 个字段：` +
                    Object.entries(patch).map(([key, value]) => `${key}=${value}`).join('、') +
                    '（改动只活在弹窗里，保存才入库）';
            },
            'items.add': (params) => {
                const ctx = read();
                writableDeps(ctx);
                const table = parseTable(params.table);
                const values = parseValues(params.values);
                if (!values) {
                    throw new Error('需要 values：{字段: 新值}（对象或它的 JSON 字符串）');
                }

                if (table === 'colorSize') {
                    const color = toStringOrEmpty(values.Color).trim();
                    const size = toStringOrEmpty(values.Size).trim();
                    const qty = toNumberOrNull(values.Qty);
                    if (!color || !size) {
                        throw new Error('颜色矩阵加一格需要 Color 与 Size（一行 = 某颜色某尺码的数量）');
                    }
                    if (qty === null || qty <= 0) {
                        throw new Error('Qty 要是**大于 0** 的数字（0 不提交，等于不加）');
                    }
                    const api = detailApiOf(ctx.colorSize(), '颜色矩阵');
                    const existed = api.getCells().some(
                        (item) => item.Color === color && item.Size === size,
                    );
                    api.setCell(color, size, qty);
                    return existed
                        ? `「${color}/${size}」原来就有，已把数量改成 ${qty}（改动只活在弹窗里，保存才入库）`
                        : `已加一格：${color}/${size} = ${qty}` +
                            `（颜色 / 尺码不存在时会自动补一行 / 一列；改动只活在弹窗里，保存才入库）`;
                }

                const api = detailApiOf(ctx.sewItems(), '缝制辅料表');
                const afterRowId = toStringOrEmpty(params.afterRowId).trim();
                if (afterRowId && !api.getRows().some((item) => item.rowId === afterRowId)) {
                    throw new Error(
                        `afterRowId=${afterRowId} 这一行不存在：先 items.get 取 rowId，或干脆不传（接在最后一行后面）`,
                    );
                }
                const patch: Record<string, string> = {};
                ['ItemType', 'ItemColor', 'ItemVendor', 'ExtendVal1'].forEach((field) => {
                    if (values[field] === undefined) return;
                    patch[field] = toStringOrEmpty(values[field]);
                });
                if (!patch.ItemType) {
                    throw new Error('缝制辅料必须给 ItemType（辅料类别）：类别为空的行保存时会被拦下');
                }
                const rowId = api.addRow(patch, afterRowId || undefined);
                return `已加一行缝制辅料（rowId ${rowId}）：${Object.entries(patch)
                    .map(([key, value]) => `${key}=${value}`)
                    .join('、')}。改动只活在弹窗里，保存才入库`;
            },
            'items.remove': (params) => {
                const ctx = read();
                writableDeps(ctx);
                const table = parseTable(params.table);
                const rowId = toStringOrEmpty(params.rowId).trim();
                if (!rowId) throw new Error('需要 rowId：先 items.get 取一下');

                if (table === 'colorSize') {
                    const cell = parseColorCellKey(rowId);
                    if (!cell) throw new Error(`rowId 要写成「颜色/尺码」（例如 红色/M），收到「${rowId}」`);
                    const api = detailApiOf(ctx.colorSize(), '颜色矩阵');
                    const existed = api.getCells().some(
                        (item) => item.Color === cell.color && item.Size === cell.size,
                    );
                    if (!existed) {
                        throw new Error(`矩阵里本来就没有「${rowId}」这一格（数量为 0 的格子不在明细里）`);
                    }
                    api.setCell(cell.color, cell.size, 0);
                    return `已删掉「${rowId}」（数量清 0，不提交；改动只活在弹窗里，保存才入库）`;
                }

                const api = detailApiOf(ctx.sewItems(), '缝制辅料表');
                if (!api.removeRow(rowId)) {
                    throw new Error(`缝制辅料表里没有 rowId=${rowId} 的行：先 items.get 取一次 rowId`);
                }
                return `已删掉缝制辅料 rowId=${rowId} 这一行（改动只活在弹窗里，保存才入库）`;
            },
            'form.submit': async () => {
                const outcome = await read().submit();
                // 原因原样抛出：界面上的失败只有 toast，模型看不到
                if (!outcome.ok) throw new Error(outcome.message || '保存未完成，弹窗没有给出原因');
                return outcome.message || '已保存';
            },
            'form.cancel': () => {
                read().close();
                return '已关闭表单弹窗（未保存的改动已丢弃）';
            },
        },
        guide: FORM_GUIDE,
        // 加载失败也算“已落定”：让 agent 看到 errors，而不是在导航里白等 5 秒
        ready: () => read().isReady() || Boolean(read().loadError()),
    };
}

/** 字段 id → 字段描述：弹窗渲染与桥共用的查找入口 */
export function dyOrderField(id: string): DyOrderFormField | undefined {
    return FIELD_BY_ID.get(id);
}
