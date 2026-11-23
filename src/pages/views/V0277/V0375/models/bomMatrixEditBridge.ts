/**
 * 工艺包 BOM 矩阵编辑弹窗的界面桥声明（页面 V0277_V0375 的 form 那一层）。
 *
 * 与 V0354 的弹窗桥同一套引擎（createFormWriter + matrix.get/update/add/remove），
 * 差别是这里只有**一组物料字段**（工艺包的产成品物料，3 开头特征件），没有包装成品 /
 * 产成品两组，也没有「行号 10 是产成品」那条包装专有约束 —— 子项每一行都可增删改。
 *
 * 三条写法约束（与项目里其他 bridged 文件一致）：
 * - 只放常量与纯函数，不导出组件、不调 hook；
 * - 字段表 MATERIAL_FIELDS 同时被弹窗 JSX 与本文件使用（弹窗从这里 import）；
 * - 通用的批量解析 / 锁判断 / 类型转换 / 回执都在 @/pages/agent/ui-bridge/form，本文件不抄。
 */

import type {FormInstance} from 'antd';
import {ncBaseApi} from '@/api/modules/nc/base.ts';
import {ncMaterialApi} from '@/api/modules/nc/material.ts';
import type {NCMaterial, NCMaterialConvert} from '@/api/schemas/nc/NCMaterial.ts';
import type {NCProductor, NCProject} from '@/api/schemas/nc/NCBase.ts';
import type {PackBomMatrix} from '@/api/schemas/nc/bomMatrix.ts';
import {ensureConverts} from '@/components/nc/convertCache.ts';
import {buildColorColumns, buildSizeColumns, ITEM_COLUMNS} from '@/components/nc/bomMatrix/columns.ts';
import type {BomMatrixGridApi} from '@/components/nc/bomMatrix/gridApi.ts';
import {colorCells, createItemRow, rowKeyOf, sizeCells} from '@/components/nc/bomMatrix/rows.ts';
import {nextRowNo} from '@/components/nc/bomMatrix/rowNo.ts';
import {
    BOM_MATRIX_SECTIONS,
    type BomMatrixSection,
    bomMatrixSectionLabel,
    DEFAULT_BOM_MATRIX_SECTION,
    isBomMatrixSection,
} from '@/components/nc/bomMatrix/sections.ts';
import type {UIAction, UIField, UIFieldType, UIForm, UIGuide} from '@/pages/agent/protocol';
import {
    createFormWriteHandlers,
    createFormWriter,
    type FieldOutcome,
    type FormFieldSpec,
    toAgentValue,
    type UIDialogHost,
} from '@/pages/agent/ui-bridge';
import {toDayjs, toNumberOrZero, toStringOrEmpty} from '@/utils';

/** 只读字段的统一原因：它们全是物料的属性，手填会出现自相矛盾的数据 */
const DERIVED_BY_MATERIAL = '由物料编码带出（名称 / 版本 / 规格 / 型号 / 主单位 / 换算率），手改会出现「编码是 A、名称却是 B」';

/** 一个表单字段（id 就是 Form.Item 的 name；弹窗 JSX 与桥共用这一份） */
export type BomMatrixFormField = {
    id: string;
    label: string;
    type: UIFieldType;
    readOnly?: boolean;
    readOnlyReason?: string;
    /** 物料编码：界面上是 MaterialSelect（输码查库），写入要先查库再回填整组 */
    material?: boolean;
    /** 单位：界面上是 ConvertSelect（候选来自这个物料的换算单位） */
    convert?: boolean;
    /** 项目：界面上是 ProjectSelect（输入项目号查库） */
    project?: boolean;
};

/**
 * 物料那一组（界面上唯一的一组）。字段名与归一后的记录一致（PackMaterial*）。
 * 弹窗的 JSX 直接用它渲染，少写一个字段界面与 agent 就一起少一个。
 */
export const MATERIAL_FIELDS: BomMatrixFormField[] = [
    {id: 'PackMaterialCode', label: '物料编码', type: 'text', material: true},
    {id: 'PackMaterialName', label: '物料名称', type: 'readonly', readOnly: true, readOnlyReason: DERIVED_BY_MATERIAL},
    {id: 'PackMaterialVersion', label: '物料版本', type: 'readonly', readOnly: true, readOnlyReason: DERIVED_BY_MATERIAL},
    {id: 'PackMaterialSpec', label: '物料规格', type: 'readonly', readOnly: true, readOnlyReason: DERIVED_BY_MATERIAL},
    {id: 'PackMaterialModel', label: '物料型号', type: 'readonly', readOnly: true, readOnlyReason: DERIVED_BY_MATERIAL},
    {id: 'CMeasure', label: '主单位', type: 'readonly', readOnly: true, readOnlyReason: DERIVED_BY_MATERIAL},
    {
        id: 'VChangerate', label: '换算率', type: 'readonly', readOnly: true,
        readOnlyReason: '随「单位」一起带出（后端按「单位 + 换算率」还原数量），不能单独改',
    },
    {id: 'Cassmeasure', label: '单位', type: 'text', convert: true},
    {id: 'ProjectCode', label: '项目', type: 'text', project: true},
];

/** 字段 id → 字段描述 */
const FIELD_BY_ID = new Map(MATERIAL_FIELDS.map((field) => [field.id, field]));

/** 交给写入引擎的字段表 */
const WRITER_FIELDS: FormFieldSpec[] = MATERIAL_FIELDS.map((field) => ({
    id: field.id,
    label: field.label,
    type: field.type,
    readOnly: field.readOnly,
    readOnlyReason: field.readOnlyReason,
}));

/** 弹窗打开时给 agent 的操作说明（覆盖页面的 guide） */
const FORM_GUIDE: UIGuide = {
    summary: '工艺包 BOM 矩阵编辑弹窗：上半是产成品物料信息，下半是子项物料、配色、配码三张表',
    steps: [
        '物料编码（PackMaterialCode）决定下方三张表能不能编，配色 / 配码的列也按它的颜色（vfree6）、尺码（vfree7）生成；' +
        '只认 3 开头的特征件',
        '要改多个字段用 form.setMany 传一整张 {字段id: 新值}；只改一处用 form.set。字段 id 见 form.fields[].id',
        '物料编码与单位可以直接写：写编码会先按编码查库、把名称 / 版本 / 规格 / 型号 / 主单位一起带出；' +
        '写单位会从这个物料的换算单位里取，并带出换算率',
        '项目号同样可以直接写：写项目号（或名称）会先查库，查到就把项目主键（ProjectID）一起带出；' +
        '查不到、或同号命中多个时会被如实拒绝 —— 那时请用户在界面上用项目选择器选',
        '要核对手上的矩阵数据用 matrix.get（默认读当前标签页）；换一张表先 matrix.tab',
        '改矩阵用 matrix.update 传 rowId + {字段: 新值}；加行用 matrix.add（只加在子项物料里，配色 / 配码自动补同一行）；' +
        '删行用 matrix.remove',
        '保存前会先校验（与原系统一致）：物料必填；明细每一行按物料启用的辅助属性（款号 / 批号 / 季度号 / 特性 / 色纱色）必须填全。' +
        '不过就把原因原样回给你，照着改就行',
        '保存已接后端：form.submit 会校验 → 落库，回执里带新的 BomMatrixID，弹窗随即按这个主键重新载入',
        '不打算继续就 form.cancel 关掉弹窗',
    ],
    terms: {
        产成品物料: '上半那一组：工艺包对应的缝制物料（编码 3 开头特征件），决定子项明细能不能编，也决定配色 / 配码有哪些列',
        项目: 'ProjectCode（项目编码）+ ProjectID（项目主键），界面上叫「项目」：直接写 ProjectCode 即可，查库通过会顺带填上 ProjectID',
        子项物料: '下半第一张表 items：一行一个物料',
        配色: '下半第二张表 colors：每列一个颜色，格子里是该颜色下这个物料的色号',
        配码: '下半第三张表 sizes：每个尺码三列（损耗数量 / 尺码系数 / 尺码用量）',
        标签页: '三张表同一时刻只渲染一张，key 分别是 items / colors / sizes；当前是哪一张见 form.fields 里的「当前矩阵标签页」',
    },
    cautions: [
        '保存是真的入库：form.submit 成功后矩阵就有了主键，之后的 matrix.update / add / remove 只会改界面，' +
        '不点保存就不入库；关掉弹窗这些改动就没了 —— 别把它们当成「数据已经改好」',
        '物料编码写的是编码，不是名称也不是 VID；编码查不到、匹配到多个版本、或不是特征件时会被如实拒绝，交给用户在界面上选',
        '项目只写 ProjectCode 那一格就够（项目号或名称都行，查库会带出 ProjectID）：查不到或同号命中多个时会被拒绝，' +
        '不要硬写 ProjectID 绕过查库',
        '物料没设之前下方三张表是禁用的（界面上整块蒙住）：此时 matrix.update / add / remove 一律拒绝',
        '子项物料里「物料名称 / 版本 / 规格 / 主单位」这些列不可写（由物料带出）：要换就换 MaterialCode，整组会一起换',
        '配色 / 配码写的是名称（红 / 260），编码（{列名}_val）由字典自动补；名称不在字典里会被拒绝并列出可选值',
        '配色 / 配码的列随物料变（有几个颜色 / 尺码就有几列），换物料后列目录会整份换掉 —— 读之前重新 matrix.get',
    ],
};

/** 改字段的两条命令（示例字段名用本表单的，不用通用层内置的别页示例） */
const FORM_WRITE_ACTIONS: UIAction[] = [
    {
        id: 'form.setMany',
        label: '一次性设置多个字段',
        group: 'form',
        params: [
            {
                name: 'values',
                type: 'object',
                required: true,
                hint: '字段 id → 新值的对象（也接受 JSON 字符串），例如 {"PackMaterialCode":"3001","ProjectCode":"P2024"}。' +
                    '字段 id 见 form.fields[].id。一次传齐；物料编码与单位会先查库 / 取换算单位，其余字段随后一次写入',
            },
        ],
    },
    {
        id: 'form.set',
        label: '设置单个字段',
        group: 'form',
        params: [
            {name: 'field', type: 'text', required: true, hint: '字段 id（见 form.fields[].id），例如 PackMaterialCode'},
            {name: 'value', type: 'text', hint: '新值；物料编码填编码本身'},
        ],
    },
];

/** 弹窗打开时的动作表 */
function formActions(): UIAction[] {
    return [
        ...FORM_WRITE_ACTIONS,
        {
            id: 'matrix.tab',
            label: '切换矩阵标签页',
            group: 'form',
            params: [
                {
                    name: 'key',
                    type: 'select',
                    required: true,
                    options: BOM_MATRIX_SECTIONS.map((item) => item.key),
                    hint: `要读哪张表：${BOM_MATRIX_SECTIONS.map((item) => `${item.key}=${item.label}`).join('、')}`,
                },
            ],
        },
        {
            id: 'matrix.get',
            label: '读取矩阵明细行',
            group: 'form',
            returns: 'result',
            params: [
                {
                    name: 'section',
                    type: 'select',
                    options: BOM_MATRIX_SECTIONS.map((item) => item.key),
                    hint: '读哪张表，不给 = 当前标签页',
                },
                {name: 'limit', type: 'number', hint: '最多返回多少行，默认 20、上限 200'},
            ],
        },
        {
            id: 'matrix.update',
            label: '改矩阵行的若干格',
            group: 'form',
            params: [
                {name: 'rowId', type: 'text', required: true, hint: '行的 rowId（matrix.get 返回的那个），不是行号'},
                {
                    name: 'values',
                    type: 'object',
                    required: true,
                    hint: '字段 → 新值（对象或 JSON 字符串）。子项物料可写 ' + ITEM_WRITABLE_FIELDS.join(' / ') +
                        '；配色写颜色名（色号编码自动补）；配码写 Sunhao{尺码} / S{尺码} / N{尺码}',
                },
                {
                    name: 'section',
                    type: 'select',
                    options: BOM_MATRIX_SECTIONS.map((item) => item.key),
                    hint: '改哪张表，不给 = 当前标签页',
                },
            ],
        },
        {
            id: 'matrix.add',
            label: '在子项物料里插入一行',
            group: 'form',
            params: [
                {
                    name: 'values',
                    type: 'object',
                    hint: '新行的字段（可只给 MaterialCode，名称 / 版本 / 单位按编码带出；行号不给就自动算）',
                },
                {name: 'afterRowId', type: 'text', hint: '插在这一行后面；不给就插在最后一行有物料的后面'},
            ],
        },
        {
            id: 'matrix.remove',
            label: '删除子项物料的一行',
            group: 'form',
            params: [{name: 'rowId', type: 'text', required: true, hint: '要删的行 rowId'}],
        },
        {id: 'form.submit', label: '保存', group: 'form'},
        {id: 'form.cancel', label: '取消（关闭弹窗）', group: 'form'},
    ];
}

/** 默认插入点：最后一个有物料的行的 rowId（末尾那行是待输入的空行） */
function lastMaterialRowKey(rows: Array<Record<string, unknown>>): string {
    for (let index = rows.length - 1; index >= 0; index -= 1) {
        if (toStringOrEmpty(rows[index].MaterialVID) !== '') return rowKeyOf(rows[index]);
    }
    return '';
}

/** 当前标签页 */
function currentSection(ctx: BomMatrixEditBridgeContext): BomMatrixSection {
    return isBomMatrixSection(ctx.activeKey) ? ctx.activeKey : DEFAULT_BOM_MATRIX_SECTION;
}

/** 字段此刻的样子：取值、锁、报错、界面位置提示 */
function currentFields(
    form: FormInstance<Record<string, unknown>>,
    fieldLock: (fieldId: string) => string | null,
): UIField[] {
    const values = form.getFieldsValue();
    const errorMap = new Map<string, string[]>();
    form.getFieldsError().forEach((item) => {
        if (item.errors.length === 0) return;
        errorMap.set(String(item.name), item.errors);
    });
    return MATERIAL_FIELDS.map((field) => {
        const spec: UIField = {
            id: field.id,
            label: field.label,
            type: field.type,
            value: toAgentValue(values[field.id]),
            readOnly: field.readOnly || fieldLock(field.id) !== null,
            errors: errorMap.get(field.id),
        };
        if (field.readOnly) spec.hint = field.readOnlyReason;
        else if (field.material) spec.hint = `界面上的「${field.label}」：填编码会先查库，带出整组物料属性（只认 3 开头特征件）`;
        else if (field.convert) spec.hint = `界面上的「${field.label}」：只能从这个物料的换算单位里选，写进去会带出换算率`;
        else if (field.project) spec.hint = `界面上的「${field.label}」：写项目号会先查库，查到就把项目主键（ProjectID）一起带出`;
        else spec.hint = `界面上的「${field.label}」`;
        return spec;
    });
}

/** 当前矩阵标签页，作为一条只读字段放进 form 段 */
function sectionField(ctx: BomMatrixEditBridgeContext): UIField {
    const key = currentSection(ctx);
    return {
        id: 'MatrixSection',
        label: '当前矩阵标签页',
        type: 'readonly',
        value: `${bomMatrixSectionLabel(key)}（${key}）`,
        readOnly: true,
        hint: '下方三张表同一时刻只渲染一张：matrix.get 默认读它，要读别的先 matrix.tab 切过去',
    };
}

/**
 * 物料编码：写完按编码查库，把整组属性带出来。只认 3 开头的**特征件**
 * （C# materialRef("3", setMaterial, true) 的 FilterMaterial 就是过滤特征件）。
 */
async function setMaterialField(
    ctx: BomMatrixEditBridgeContext,
    field: BomMatrixFormField,
    value: unknown,
): Promise<FieldOutcome> {
    const code = toStringOrEmpty(value).trim();
    if (!code) {
        return {ok: false, message: `未设置「${field.label}」：清空物料请让用户在界面上点输入框的 ×（相关联字段要一起清）`};
    }
    let materials: NCMaterial[] = [];
    try {
        materials = (await ncMaterialApi.query({code})).data ?? [];
    } catch {
        return {ok: false, message: `未设置「${field.label}」= ${code}：按编码查物料失败了（网络 / 后端），稍后重试`};
    }
    const matched = materials.filter((item) => toStringOrEmpty(item.code).startsWith('3') && item.IsFeature);
    if (matched.length === 0) {
        return {
            ok: false,
            message: `未设置「${field.label}」= ${code}：查不到 3 开头的特征件物料（这一组只认特征件），请让用户在界面上选`,
        };
    }
    if (matched.length > 1) {
        return {
            ok: false,
            message: `未设置「${field.label}」= ${code}：匹配到 ${matched.length} 个版本，请让用户在界面上用物料选择器挑一个`,
        };
    }
    ctx.applyMaterial(matched[0]);
    return {ok: true, message: `已设置「${field.label}」= ${code}（${toStringOrEmpty(matched[0].name)}），名称 / 版本 / 规格 / 单位已一起带出`};
}

/** 单位：只从这个物料的换算单位里取，换算率一起带出 */
async function setConvertField(
    ctx: BomMatrixEditBridgeContext,
    field: BomMatrixFormField,
    value: unknown,
): Promise<FieldOutcome> {
    const unit = toStringOrEmpty(value).trim();
    if (!unit) {
        return {ok: false, message: `未设置「${field.label}」：单位不能清空，请让用户在界面上选一个`};
    }
    const materialVID = toStringOrEmpty(ctx.form.getFieldValue('PackMaterialVID'));
    if (!materialVID) {
        return {ok: false, message: `未设置「${field.label}」= ${unit}：先设置物料编码，才有可选单位`};
    }
    let converts: NCMaterialConvert[] = [];
    try {
        converts = (await ensureConverts(materialVID)) ?? [];
    } catch {
        return {ok: false, message: `未设置「${field.label}」= ${unit}：取这个物料的换算单位失败了，稍后重试`};
    }
    const hit = converts.find((item) => toStringOrEmpty(item.measdoc) === unit);
    if (!hit) {
        const options = converts
            .map((item) => `${toStringOrEmpty(item.measdoc)}（换算率 ${toStringOrEmpty(item.measrate)}）`)
            .join('、');
        return {
            ok: false,
            message: `未设置「${field.label}」= ${unit}：这个物料的换算单位里没有它` +
                (options ? `，可选 ${options}` : '（物料档案里没维护换算单位）'),
        };
    }
    ctx.applyConvert(hit);
    return {ok: true, message: `已设置「${field.label}」= ${toStringOrEmpty(hit.measdoc)}（换算率 ${toStringOrEmpty(hit.measrate)} 一并带出）`};
}

/** 项目号：写完按号查库，把项目主键一起带出来（全等才算数） */
async function setProjectField(
    ctx: BomMatrixEditBridgeContext,
    field: BomMatrixFormField,
    value: unknown,
): Promise<FieldOutcome> {
    const keyword = toStringOrEmpty(value).trim();
    if (!keyword) {
        return {ok: false, message: `未设置「${field.label}」：清空项目请让用户在界面上点输入框的 ×（项目主键要一起清）`};
    }
    let list: NCProject[] = [];
    try {
        list = (await ncBaseApi.projectByName(keyword)).data ?? [];
    } catch {
        return {ok: false, message: `未设置「${field.label}」= ${keyword}：按项目号查库失败了（网络 / 后端），稍后重试`};
    }
    const matched = list.filter(
        (project) =>
            toStringOrEmpty(project.project_code).trim() === keyword
            || toStringOrEmpty(project.project_name).trim() === keyword,
    );
    if (matched.length === 0) {
        return {
            ok: false,
            message: `未设置「${field.label}」= ${keyword}：查不到这个项目号 / 项目名称。请换完整项目号，或让用户在界面上用项目选择器选`,
        };
    }
    if (matched.length > 1) {
        return {ok: false, message: `未设置「${field.label}」= ${keyword}：命中 ${matched.length} 个项目（不同分类同号），请让用户在界面上挑一个`};
    }
    ctx.applyProject(matched[0]);
    return {
        ok: true,
        message: `已设置「${field.label}」= ${toStringOrEmpty(matched[0].project_name)}（项目号 ${toStringOrEmpty(matched[0].project_code)}），项目主键已一起带出`,
    };
}

/** 列定义里可能出现的形状 */
type ColumnLike = {field?: unknown; title?: unknown; children?: unknown; columns?: unknown};

/** 列定义 → 叶子列（field + 列头） */
function flattenColumns(columns: unknown[]): Array<{field: string; title: string}> {
    const result: Array<{field: string; title: string}> = [];
    const seen = new Set<string>();
    const walk = (list: unknown) => {
        if (!Array.isArray(list)) return;
        list.forEach((raw) => {
            if (!raw || typeof raw !== 'object') return;
            const column = raw as ColumnLike;
            const nested = Array.isArray(column.children) ? column.children
                : Array.isArray(column.columns) ? column.columns : null;
            if (nested) {
                walk(nested);
                return;
            }
            const field = toStringOrEmpty(column.field);
            if (!field || seen.has(field)) return;
            seen.add(field);
            const rawTitle = column.title;
            const title = typeof rawTitle === 'function' ? String((rawTitle as () => string)()) : String(rawTitle ?? field);
            result.push({field, title});
        });
    };
    walk(columns);
    return result;
}

/** 某张表的列定义（与视图共用同一份） */
function sectionColumns(section: BomMatrixSection, matrix: PackBomMatrix): unknown[] {
    if (section === 'colors') return buildColorColumns(matrix);
    if (section === 'sizes') return buildSizeColumns(matrix);
    return ITEM_COLUMNS;
}

/** 某张表里 matrix.update 可写的字段 */
function writableFieldsOf(section: BomMatrixSection, matrix: PackBomMatrix): string[] {
    if (section === 'items') return ITEM_WRITABLE_FIELDS;
    if (section === 'colors') {
        return (matrix.ColorSort ?? []).filter((color): color is string => !!color);
    }
    return (matrix.SizeSort ?? []).flatMap((size) => {
        if (!size) return [];
        const cells = sizeCells(size);
        return [cells.sunhao, cells.name, cells.number];
    });
}

/** 一行只留非空的列 */
function pickCells(row: Record<string, unknown>, fields: Array<{field: string; title: string}>): Record<string, unknown> {
    const cells: Record<string, unknown> = {rowId: toStringOrEmpty(row.PackBomMatrixDetailID)};
    fields.forEach(({field}) => {
        const value = row[field];
        if (value === null || value === undefined || value === '') return;
        cells[field] = value;
    });
    return cells;
}

/** 取整并夹到区间内 */
function clampInt(value: unknown, fallback: number, min: number, max: number): number {
    if (value === null || value === undefined || value === '') return fallback;
    const num = Math.floor(toNumberOrZero(value));
    if (num < min) return min;
    if (num > max) return max;
    return num;
}

/** 弹窗交给桥的东西：只有状态与能力，没有桥的结构 */
export type BomMatrixEditBridgeContext = {
    title: string;
    /** 正在编辑的矩阵主键；新增 / 复制时为 null */
    recordId: string | null;
    form: FormInstance<Record<string, unknown>>;
    /** 底稿就绪没有（物料档案 / 颜色尺码字典 / 明细 enrichment 落地） */
    isReady: () => boolean;
    /** 这个字段此刻为什么改不了（null = 可以改） */
    fieldLock: (fieldId: string) => string | null;
    /** 按物料把整组字段带出来（与界面上选中物料同一条路） */
    applyMaterial: (material: NCMaterial) => void;
    /** 按换算单位把「单位 + 换算率」一起写进去 */
    applyConvert: (convert: NCMaterialConvert) => void;
    /** 按项目把「项目编码 + 项目主键」一起写进去 */
    applyProject: (project: NCProject) => void;
    /** 下方三张矩阵表渲染出来没有 */
    matrixReadable: () => boolean;
    /** 当前矩阵（弹窗派生后的那份）：配色 / 配码的列跟着它走 */
    matrix: PackBomMatrix;
    activeKey: string;
    setActiveKey: (key: string) => void;
    /** 某张表的当前行（含未保存的编辑） */
    readRows: (section: BomMatrixSection) => Array<Record<string, unknown>>;
    /** 某张表的行级写能力（面板没渲染过时是 null） */
    readGrid: (section: BomMatrixSection) => BomMatrixGridApi | null;
    /** 下方三张表此刻为什么不能编（null = 能编） */
    matrixEditLock: () => string | null;
    /** 色号 / 尺码系数的字典（名称 → 编码） */
    readValueOptions: (kind: 'color' | 'size') => Array<{name: string; id: string}>;
    /** 表单级提示 */
    formErrors: () => string[];
    /** 保存（ok 只在真的入库后才为 true） */
    submit: () => Promise<{ok: boolean; message: string}>;
    close: () => void;
};

/* ===================== 下方三张矩阵表的写入口 ===================== */

/** 子项物料里 agent 能改的列（与 itemView 的 editableFields 同一批） */
const ITEM_WRITABLE_FIELDS = [
    'VRowNo', 'MaterialCode', 'Ndissipationum', 'Nitemnum', 'Ibasenum', 'Cassmeasure',
    'Fitemsource', 'Fbackflushtype', 'Bdeliver', 'Bupint', 'ProjectMaterial', 'Productor',
    'VFree1Name', 'VFree4Name', 'VFree5Name', 'VFree8Name', 'VFree9Name', 'BeginDate', 'EndDate',
];

const ITEM_DATE_FIELDS = new Set(['BeginDate', 'EndDate']);
const ITEM_BOOLEAN_FIELDS = new Set(['ProjectMaterial', 'Bdeliver', 'Bupint']);
const ITEM_NUMBER_FIELDS = new Set(['Fitemsource', 'Fbackflushtype', 'Ibasenum']);

/** 换物料要一起换的那组字段（与 itemView 的 applyMaterial 同一张表） */
function itemMaterialFields(material: NCMaterial): Record<string, unknown> {
    const convert = material.materialconvert?.[0];
    return {
        MaterialVID: material.pk_material,
        MaterialCode: material.code,
        MaterialName: material.name,
        MaterialVersion: material.version,
        MaterialSpec: material.materialspec,
        MaterialType: material.materialtype,
        CMeasureid: material.pk_measdoc,
        CMeasure: material.measdoc,
        Cassmeasure: convert?.measdoc ?? material.measdoc,
        Cassmeasureid: convert?.pk_measdoc ?? material.pk_measdoc,
        VChangerate: convert?.measrate ?? '1/1',
    };
}

/** 把 agent 给的值转成这一列该有的形态 */
function coerceItemValue(field: string, value: unknown): {ok: true; value: unknown} | {ok: false; reason: string} {
    if (ITEM_DATE_FIELDS.has(field)) {
        const date = toDayjs(value);
        return date ? {ok: true, value: date} : {ok: false, reason: '不是日期，格式要 YYYY-MM-DD'};
    }
    if (ITEM_BOOLEAN_FIELDS.has(field)) {
        if (typeof value === 'boolean') return {ok: true, value};
        const text = toStringOrEmpty(value).trim().toLowerCase();
        return {ok: true, value: text === 'true' || text === '1' || text === '是'};
    }
    if (ITEM_NUMBER_FIELDS.has(field)) {
        const num = Number(value);
        return Number.isNaN(num) ? {ok: false, reason: '不是数字'} : {ok: true, value: num};
    }
    return {ok: true, value: toStringOrEmpty(value)};
}

/** 解析 {字段: 新值}：对象或它的 JSON 字符串 */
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

/** 字典的可选值提示（截断前 20 个） */
function describeOptions(names: string[]): string {
    if (names.length === 0) return '（字典为空：物料的辅助属性没维护，或还没按它取过）';
    return names.length <= 20 ? names.join(' / ') : `${names.slice(0, 20).join(' / ')} 等 ${names.length} 个`;
}

/** 子项物料行上的辅助属性列 → 字典的 fieldName */
const ITEM_VFREE_FIELDS: Record<string, string> = {
    VFree1Name: 'vfree1',
    VFree4Name: 'vfree4',
    VFree5Name: 'vfree5',
    VFree8Name: 'vfree8',
    VFree9Name: 'vfree9',
};

/** 单位：单位名 / 单位ID / 换算率是一组 */
async function resolveItemConvert(row: Record<string, unknown>, value: unknown): Promise<Record<string, unknown>> {
    const unit = toStringOrEmpty(value).trim();
    if (!unit) throw new Error('单位不能是空串：这一行先有物料，再从它的换算单位里选');
    const materialVID = toStringOrEmpty(row.MaterialVID);
    if (!materialVID) throw new Error('这一行还没有物料：先写 MaterialCode（或让用户在界面上选），再写单位');
    const converts = (await ensureConverts(materialVID)) ?? [];
    const hit = converts.find((item) => toStringOrEmpty(item.measdoc).trim() === unit);
    if (!hit) {
        const options = converts.map((item) => `${toStringOrEmpty(item.measdoc)}（换算率 ${toStringOrEmpty(item.measrate)}）`);
        throw new Error(`这个物料的换算单位里没有「${unit}」：可选 ${options.join('、') || '（物料档案没维护换算单位）'}`);
    }
    return {
        Cassmeasure: toStringOrEmpty(hit.measdoc),
        Cassmeasureid: toStringOrEmpty(hit.pk_measdoc),
        VChangerate: toStringOrEmpty(hit.measrate),
    };
}

/** 辅助属性：按这一行物料的字典把名称换成「名称 + 编码」两列 */
async function resolveItemVFree(row: Record<string, unknown>, field: string, value: unknown): Promise<Record<string, unknown>> {
    const vfreeField = ITEM_VFREE_FIELDS[field];
    const codeField = field.replace(/Name$/, '');
    const name = toStringOrEmpty(value).trim();
    if (!name) return {[field]: '', [codeField]: ''};
    const materialVID = toStringOrEmpty(row.MaterialVID);
    if (!materialVID) throw new Error(`「${field}」要先有物料：这一行还没有物料，先写 MaterialCode`);
    const items = (await ncMaterialApi.vfree({fieldName: vfreeField, pkMaterial: materialVID})).data ?? [];
    const hit = items.find((item) => toStringOrEmpty(item.name).trim() === name);
    if (!hit) {
        const names = items.map((item) => toStringOrEmpty(item.name).trim()).filter(Boolean);
        throw new Error(`「${name}」不在这个物料的 ${vfreeField} 字典里：可选 ${describeOptions(names)}`);
    }
    return {[field]: name, [codeField]: toStringOrEmpty(hit.pk_defdoc)};
}

/** 生产厂商：名称 + 基础档案主键一起写 */
async function resolveItemProductor(value: unknown): Promise<Record<string, unknown>> {
    const keyword = toStringOrEmpty(value).trim();
    if (!keyword) return {Productor: '', ProductorID: ''};
    let list: NCProductor[] = [];
    try {
        list = (await ncBaseApi.productor()).data ?? [];
    } catch {
        throw new Error(`生产厂商「${keyword}」查库失败（网络 / 后端），稍后重试`);
    }
    const hit = list.find(
        (item) => toStringOrEmpty(item.code).trim() === keyword || toStringOrEmpty(item.name).trim() === keyword,
    );
    if (!hit) {
        throw new Error(`查不到生产厂商「${keyword}」：可选 ${describeOptions(list.slice(0, 20).map((item) => toStringOrEmpty(item.name)))}`);
    }
    return {Productor: toStringOrEmpty(hit.name), ProductorID: toStringOrEmpty(hit.pk_defdoc)};
}

/** 子项物料的一批改动 → 真正要写进这一行的字段（本页面没有行号 10 的产成品约束） */
async function buildItemPatch(
    values: Record<string, unknown>,
    row: Record<string, unknown>,
): Promise<{fields: Record<string, unknown>; notes: string[]}> {
    const fields: Record<string, unknown> = {};
    const notes: string[] = [];
    const effective = () => ({...row, ...fields});
    // 物料先写：单位 / 辅助属性 / 厂商的候选都挂在这一行的物料上
    const ordered = [
        ...Object.entries(values).filter(([field]) => field === 'MaterialCode'),
        ...Object.entries(values).filter(([field]) => field !== 'MaterialCode'),
    ];
    for (const [field, raw] of ordered) {
        if (!ITEM_WRITABLE_FIELDS.includes(field)) {
            throw new Error(
                `子项物料里没有可编辑的列「${field}」。可写：${ITEM_WRITABLE_FIELDS.join(' / ')}` +
                '（物料名称 / 版本 / 规格 / 主单位这些由物料带出，换 MaterialCode 就会一起换）',
            );
        }
        if (field === 'MaterialCode') {
            const code = toStringOrEmpty(raw).trim();
            if (!code) throw new Error('物料编码不能是空串：要清空这一行的物料，请让用户在界面上操作');
            let materials: NCMaterial[] = [];
            try {
                materials = (await ncMaterialApi.query({code})).data ?? [];
            } catch {
                throw new Error(`物料编码「${code}」查库失败（网络 / 后端），稍后重试`);
            }
            const material = materials.find((item) => toStringOrEmpty(item.code) === code) ?? materials[0];
            if (!material) throw new Error(`查不到物料编码「${code}」：确认编码是否正确，或让用户在界面上选`);
            Object.assign(fields, itemMaterialFields(material));
            notes.push(`物料换成 ${code}（${toStringOrEmpty(material.name)}），名称 / 版本 / 单位一并带出`);
            continue;
        }
        if (field === 'Cassmeasure') {
            Object.assign(fields, await resolveItemConvert(effective(), raw));
            notes.push('单位与换算率一起换了');
            continue;
        }
        if (ITEM_VFREE_FIELDS[field]) {
            Object.assign(fields, await resolveItemVFree(effective(), field, raw));
            continue;
        }
        if (field === 'Productor') {
            Object.assign(fields, await resolveItemProductor(raw));
            continue;
        }
        const coerced = coerceItemValue(field, raw);
        if (!coerced.ok) throw new Error(`「${field}」${coerced.reason}`);
        fields[field] = coerced.value;
        if (field === 'VRowNo') notes.push('行号改了：配色 / 配码按同一行同步');
    }
    return {fields, notes};
}

/** 配色表的一批改动 → 要写的字段（写名称列时按字典补上编码列） */
function buildColorPatch(ctx: BomMatrixEditBridgeContext, values: Record<string, unknown>): Record<string, unknown> {
    const colors = (ctx.matrix.ColorSort ?? []).filter((color): color is string => !!color);
    const dict = new Map(ctx.readValueOptions('color').map((item) => [item.name, item.id]));
    const fields: Record<string, unknown> = {};
    Object.entries(values).forEach(([field, raw]) => {
        if (!colors.includes(field)) {
            throw new Error(`配色表里没有可编辑的列「${field}」。可写：${colors.join(' / ') || '（当前没有颜色列：先设物料）'}`);
        }
        const cells = colorCells(field);
        const name = toStringOrEmpty(raw).trim();
        if (!name) {
            fields[cells.name] = '';
            fields[cells.value] = '';
            return;
        }
        const id = dict.get(name);
        if (id === undefined) {
            throw new Error(`色号「${name}」不在这个物料的颜色字典里：可选 ${describeOptions([...dict.keys()])}`);
        }
        fields[cells.name] = name;
        fields[cells.value] = id;
    });
    return fields;
}

/** 配码表的一批改动 → 要写的字段 */
function buildSizePatch(ctx: BomMatrixEditBridgeContext, values: Record<string, unknown>): Record<string, unknown> {
    const sizes = (ctx.matrix.SizeSort ?? []).filter((size): size is string => !!size);
    const dict = new Map(ctx.readValueOptions('size').map((item) => [item.name, item.id]));
    const writable = sizes.map((size) => sizeCells(size));
    const fields: Record<string, unknown> = {};
    Object.entries(values).forEach(([field, raw]) => {
        const cells = writable.find((item) => field === item.sunhao || field === item.name || field === item.number);
        if (!cells) {
            throw new Error(
                `配码表里没有可编辑的列「${field}」。可写：` +
                (writable.length > 0
                    ? writable.map((item) => `${item.sunhao} / ${item.name} / ${item.number}`).join('、')
                    : '（当前没有尺码列：先设物料）'),
            );
        }
        if (field === cells.name) {
            const name = toStringOrEmpty(raw).trim();
            if (!name) {
                fields[cells.name] = '';
                fields[cells.value] = '';
                return;
            }
            const id = dict.get(name);
            if (id === undefined) {
                throw new Error(`尺码系数「${name}」不在这个物料的尺码字典里：可选 ${describeOptions([...dict.keys()])}`);
            }
            fields[cells.name] = name;
            fields[cells.value] = id;
            return;
        }
        fields[field] = toStringOrEmpty(raw);
    });
    return fields;
}

/** 要写哪张表：不给就用当前标签页 */
function resolveSection(ctx: BomMatrixEditBridgeContext, wanted: unknown): BomMatrixSection {
    if (wanted === undefined || wanted === null || wanted === '') return currentSection(ctx);
    if (!isBomMatrixSection(wanted)) {
        throw new Error(`未知的矩阵标签页：${String(wanted)}。可选 ${BOM_MATRIX_SECTIONS.map((item) => item.key).join(' / ')}`);
    }
    return wanted;
}

/** 写操作前的统一闸：能编 + 底稿已到 + 这张表真的渲染了 */
function writableGrid(ctx: BomMatrixEditBridgeContext, section: BomMatrixSection): BomMatrixGridApi {
    const lock = ctx.matrixEditLock();
    if (lock) throw new Error(`下方矩阵表当前不可编辑：${lock}`);
    if (!ctx.matrixReadable()) {
        throw new Error('下方矩阵表还没渲染出来：底稿还在加载，或加载失败（失败时让用户点弹窗里的「重试」）');
    }
    const grid = ctx.readGrid(section);
    if (!grid) {
        throw new Error(`「${bomMatrixSectionLabel(section)}」这张表还没渲染：标签页是懒挂载的，先用 matrix.tab 把 key 设为 ${section}`);
    }
    return grid;
}

/** 按 rowId 找行；找不到就把「有哪些行」说清楚 */
function requireRow(
    grid: BomMatrixGridApi,
    rowId: unknown,
): {rowKey: string; row: Record<string, unknown>; rows: Array<Record<string, unknown>>} {
    const rows = grid.getRows();
    const key = toStringOrEmpty(rowId).trim();
    if (!key) throw new Error('需要 rowId（matrix.get 返回的 rowId，不是行号）');
    const row = rows.find((item) => rowKeyOf(item) === key);
    if (!row) {
        const sample = rows.slice(0, 8)
            .map((item) => `${rowKeyOf(item)}（行号 ${toStringOrEmpty(item.VRowNo) || '空'}）`)
            .join('、');
        throw new Error(`这张表里没有 rowId=${key} 的行。现有行：${sample || '（这张表一行都没有）'}。rowId 请用 matrix.get 返回的那个`);
    }
    return {rowKey: key, row, rows};
}

/** 字段 → 顺序字段的处理 */
async function setManySpecial(ctx: BomMatrixEditBridgeContext, fieldId: string, value: unknown): Promise<FieldOutcome> {
    const field = FIELD_BY_ID.get(fieldId);
    if (!field) return {ok: false, message: `表单没有字段「${fieldId}」`};
    if (field.material) return await setMaterialField(ctx, field, value);
    if (field.convert) return await setConvertField(ctx, field, value);
    return await setProjectField(ctx, field, value);
}

/** 装配弹窗的界面桥宿主 */
export function createBomMatrixEditBridge(read: () => BomMatrixEditBridgeContext): UIDialogHost {
    const writer = createFormWriter({
        fields: () => WRITER_FIELDS,
        fieldLock: (fieldId) => read().fieldLock(fieldId),
        write: (patch) => read().form.setFieldsValue(patch),
        sequenced: MATERIAL_FIELDS.filter((field) => field.material || field.convert || field.project).map((field) => ({
            id: field.id,
            // 换掉物料才解除「下方三张表不可编」
            unlocksOthers: !!field.material,
            run: (value: unknown): Promise<FieldOutcome> => setManySpecial(read(), field.id, value),
        })),
    });

    return {
        snapshot: (): UIForm => {
            const ctx = read();
            return {
                id: 'processPackBomMatrixEdit',
                title: ctx.title,
                mode: 'edit',
                recordId: ctx.recordId,
                fields: [...currentFields(ctx.form, ctx.fieldLock), sectionField(ctx)],
                errors: ctx.formErrors(),
            };
        },
        actions: () => formActions(),
        handlers: {
            ...createFormWriteHandlers(writer),
            'matrix.tab': (params) => {
                const key = params.key;
                if (!isBomMatrixSection(key)) {
                    throw new Error(`未知的矩阵标签页：${String(key)}。可选 ${BOM_MATRIX_SECTIONS.map((item) => item.key).join(' / ')}`);
                }
                const ctx = read();
                if (currentSection(ctx) === key) {
                    return `已经在「${bomMatrixSectionLabel(key)}」这一页：用 matrix.get 读它的行`;
                }
                ctx.setActiveKey(key);
                return `已切到「${bomMatrixSectionLabel(key)}」：用 matrix.get 读它的行`;
            },
            'matrix.get': (params) => {
                const ctx = read();
                if (!ctx.matrixReadable()) {
                    throw new Error('下方矩阵表还没渲染出来：底稿还在加载，或加载失败（失败时让用户点弹窗里的「重试」）');
                }
                const wanted = params.section;
                if (wanted !== undefined && wanted !== '' && !isBomMatrixSection(wanted)) {
                    throw new Error(`未知的矩阵标签页：${String(wanted)}。可选 ${BOM_MATRIX_SECTIONS.map((item) => item.key).join(' / ')}`);
                }
                const section = isBomMatrixSection(wanted) ? wanted : currentSection(ctx);
                const fields = flattenColumns(sectionColumns(section, ctx.matrix));
                const rows = ctx.readRows(section);
                const limit = clampInt(params.limit, 20, 1, 200);
                const picked = rows.slice(0, limit).map((row) => pickCells(row, fields));
                return {
                    section,
                    label: bomMatrixSectionLabel(section),
                    sections: BOM_MATRIX_SECTIONS.map((item) => item.key),
                    total: rows.length,
                    count: picked.length,
                    hasMore: picked.length < rows.length,
                    fields,
                    writableFields: writableFieldsOf(section, ctx.matrix),
                    rows: picked,
                    note: 'rowId 是明细主键，三张表按它对应同一行；VRowNo 是业务行号。改动用 matrix.update / add / remove，' +
                        '改完只在界面上，form.submit 才会入库',
                };
            },
            'matrix.update': async (params) => {
                const ctx = read();
                const section = resolveSection(ctx, params.section);
                const grid = writableGrid(ctx, section);
                const {rowKey, row} = requireRow(grid, params.rowId);
                const values = parseValues(params.values);
                if (!values) throw new Error('需要 values：{字段: 新值}（对象或它的 JSON 字符串），字段见 matrix.get 返回的 fields');
                if (Object.keys(values).length === 0) throw new Error('values 是空的，没有要改的格子');

                let fields: Record<string, unknown>;
                let notes: string[] = [];
                if (section === 'items') {
                    const patched = await buildItemPatch(values, row);
                    fields = patched.fields;
                    notes = patched.notes;
                } else if (section === 'colors') {
                    fields = buildColorPatch(ctx, values);
                } else {
                    fields = buildSizePatch(ctx, values);
                }
                if (Object.keys(fields).length === 0) return '没有要改的格子';
                grid.updateRow(rowKey, fields);
                const rowNo = toStringOrEmpty(row.VRowNo);
                const lines = [
                    `已改「${bomMatrixSectionLabel(section)}」${rowNo ? `行号 ${rowNo} ` : ''}(rowId ${rowKey}) 共 ${Object.keys(fields).length} 个字段`,
                    ...notes,
                ];
                if (section === 'items') lines.push('配色 / 配码已按同一行同步');
                lines.push('改动只活在弹窗里：form.submit 才会入库');
                return lines.join('；');
            },
            'matrix.add': async (params) => {
                const ctx = read();
                const grid = writableGrid(ctx, 'items');
                const rows = grid.getRows();
                const afterRowId = toStringOrEmpty(params.afterRowId).trim();
                const anchorKey = afterRowId || lastMaterialRowKey(rows);
                const anchorIndex = anchorKey ? rows.findIndex((row) => rowKeyOf(row) === anchorKey) : -1;
                if (afterRowId && anchorIndex < 0) {
                    throw new Error(`afterRowId=${afterRowId} 这一行不存在：先用 matrix.get 取行，确认 rowId`);
                }
                const above = anchorIndex >= 0 ? rows[anchorIndex] : undefined;
                const below = anchorIndex >= 0 ? rows[anchorIndex + 1] : undefined;
                const rowNo = nextRowNo(above?.VRowNo, below?.VRowNo);
                if (rowNo === null) {
                    throw new Error('算不出新行号：插入位置上下两行的行号相同或顺序不对，请让用户先调整行号');
                }
                const row = createItemRow(rowNo) as Record<string, unknown>;
                const values = parseValues(params.values) ?? {};
                Object.assign(row, (await buildItemPatch(values, row)).fields);
                grid.addRow(row, anchorKey || undefined);
                return `已在「子项物料」插入一行：行号 ${rowNo}，rowId ${rowKeyOf(row)}` +
                    (toStringOrEmpty(row.MaterialCode) ? `，物料 ${toStringOrEmpty(row.MaterialCode)}` : '（还没填物料）') +
                    '；配色 / 配码已补同一行。改动只活在弹窗里：form.submit 才会入库';
            },
            'matrix.remove': (params) => {
                const ctx = read();
                const grid = writableGrid(ctx, 'items');
                const {rowKey, row, rows} = requireRow(grid, params.rowId);
                const rowNo = toStringOrEmpty(row.VRowNo);
                const index = rows.findIndex((item) => rowKeyOf(item) === rowKey);
                grid.removeRow(rowKey);
                return `已删除「子项物料」第 ${index + 1} 行（行号 ${rowNo || '空'}，rowId ${rowKey}）：配色 / 配码的同一行一并删除。改动只活在弹窗里：form.submit 才会入库`;
            },
            'form.submit': async () => {
                const outcome = await read().submit();
                if (!outcome.ok) throw new Error(outcome.message || '保存未完成，页面没有给出原因');
                return outcome.message || '已保存';
            },
            'form.cancel': () => {
                read().close();
                return '已关闭表单弹窗';
            },
        },
        guide: FORM_GUIDE,
        ready: () => read().isReady(),
    };
}
