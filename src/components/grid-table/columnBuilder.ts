import type { ColumnsDefine, TextColumnDefine, TYPES } from '@visactor/vtable';
import { formatDate, formatDateTime, isDebugEnv } from '@/utils';
import type { Translate } from '@/i18n';
import { translate as defaultTranslate } from '@/i18n';
import type { GroupAggregate, GroupAggregateType } from './group';
import type { GridTableSortState } from './sorting';
import { formatTagValue, type ColumnTagItemLike, type TagUnmappedMode } from './tag';
import { createTagCustomLayout } from './tagLayout';

export type { ColumnTagItem, ColumnTagItemLike, TagUnmappedMode } from './tag';

/** 列的数据类型：决定渲染成什么控件以及对齐/格式 */
export type ColumnDataType =
  | 'text' // 普通文本
  | 'int' // 整数，右对齐，只显示整数（0 位小数）
  | 'double' // 浮点数，右对齐，默认 2 位小数（precision 可覆盖）
  | 'date' // 日期，只显示到日（YYYY-MM-DD）
  | 'datetime' // 日期时间，显示到秒（YYYY-MM-DD HH:mm:ss）
  | 'boolean' // 1 / 0，渲染成只读复选框
  | 'tag'; // 枚举，逗号分隔多值，按值映射文案与颜色并渲染成标签

/**
 * 输入过滤类型：配了 `filterType` 的列会出现在 FilterTable 的筛选面板里，
 * 不用再单独配 FilterField —— 筛选字段直接从列定义上收集（见 collectFilterFields）。
 *
 * - `enum`：多选（候选项从当前页数据去重）
 * - `boolean`：单选「是 / 否」，值仍是 true / false / 1 / 0
 * - `date` / `number`：区间
 * - `text`：包含
 *
 * `date` 列再配 `filterRangeEnd` 就能和「结束日期」那列合成**一个**区间筛选（见该属性的说明）。
 */
export type FilterType = 'enum' | 'boolean' | 'date' | 'number' | 'text';

/**
 * 两列合成一个区间筛选时的**命中口径**（`filterRangeEnd` 配了才有意义）。
 *
 * - `start` / `end`：这一行在开始列 / 结束列上的值，已归一到 `YYYY-MM-DD`（空串 = 没填）；
 * - `min` / `max`：用户在面板里选的区间（`undefined` = 那一端不限）。
 *
 * 返回 `false` 的行被隐藏。不传就是默认口径：**区间相交**（空端当无穷）。
 * 传自定义函数时请同时配 `filterHit`，否则面板和界面桥只能标成「自定义口径」。
 */
export type DateRangeMatcher = (start: string, end: string, min?: string, max?: string) => boolean;

/**
 * 可排序配置：
 * - `true`：仅开启排序（点表头切换升/降/取消）
 * - `'asc'` / `'desc'`：开启排序，**并作为表格的初始排序方向**（多列都配时取列顺序最前的一列）
 */
export type SortableOption = boolean | 'asc' | 'desc';

/** 单元格显示值：函数形式自定义，或 `{ get, set }`（@visactor/vtable 的 FieldFormat） */
export type AppColumnFieldFormat = NonNullable<TextColumnDefine['fieldFormat']>;

/**
 * 单元格样式：既可传对象，也可传按行取值的函数（@visactor/vtable 的 ColumnStyle）。
 * 额外带上复选框样式（`checkboxStyle`），这样 boolean 列也能直接配。
 */
export type AppColumnStyle =
  | NonNullable<TextColumnDefine['style']>
  | TYPES.CheckboxStyleOption
  | ((args: TYPES.StylePropertyFunctionArg) => TYPES.ITextStyleOption | TYPES.CheckboxStyleOption);

/**
 * 表头（列标题）的对齐方式。单元格对齐用 `style.textAlign`，两者互不影响 ——
 * 表格主题里表头默认**居中**（见 ./theme.ts），只有想让某一列标题靠左 / 靠右时才需要配
 * `headerAlign`。
 */
export type ColumnHeaderAlign = 'left' | 'center' | 'right';

/** 两种 AppColumnDef 共有的属性：标题组只用到这几个 */
export type AppColumnCommonDef = {
  title: string;
  /**
   * 标题已经是最终文案（buildColumns 产物，或带变量插值的动态标题）。
   * 组件遇到它时不再翻译，避免 `t(t(title))`。
   */
  titleIsLocalized?: boolean;
  width?: number;
  /**
   * 最小 / 最大列宽（@visactor/vtable 原生 `minWidth` / `maxWidth`）：
   * 用户拖拽列边界、`widthMode: 'autoWidth'` 按内容算宽，都不会越过这个范围。
   * 支持 px 数字，也支持 `'20%'` / `'120px'` 这类字符串。
   *
   * 对标题组无效（分组列的宽度由子列相加得到，要控宽写在子列上）。
   */
  minWidth?: number | string;
  maxWidth?: number | string;
  /**
   * 剩余宽度吸收列：配合 `autoFillWidth`，让**任意位置**的这一列吃掉表格多出来的宽度，
   * 其他列仍按各自的 `width` / `maxWidth` 排布。整表只应有一列标 true。
   *
   * 为什么需要它：@visactor/vtable 只把剩余宽度给「自适应列里的最后一列」，中间的
   * 可伸缩列一分钱拿不到。想在中间留一列自由伸缩（如尺寸规格的「备注」），就标这里。
   * 目标列不要再写 `maxWidth`（写了就会被卡住，剩余宽度留白）。
   *
   * 对标题组无效；用户手动拖过列宽后不再自动补。
   * @default false
   */
  fillRemaining?: boolean;
  /**
   * 表头对齐：`left` / `center` / `right`。不传就用主题默认（**居中**，见 ./theme.ts 的
   * headerStyle.textAlign），所以只有要「靠左 / 靠右」时才需要写。
   *
   * 转换后写进 `headerStyle.textAlign`，只影响标题这一行（单元格对齐是 `style.textAlign`）。
   * 注意 `columnProps` 永远最后整体展开：一旦在那里写了 `headerStyle`（比如只为改底色），
   * 这里造的整份 `headerStyle` 会被替换掉，`headerAlign` 随之失效、退回主题默认（居中）——
   * 两者都要就把 `textAlign` 一起写进 `columnProps.headerStyle`。
   */
  headerAlign?: ColumnHeaderAlign;
  /** 透传给 @visactor/vtable 的其它列配置（会覆盖上面的默认值，包括 fieldFormat / style / mergeCell） */
  columnProps?: Record<string, unknown>;
};

/**
 * 叶子列：绑定一个数据字段，是真正产生单元格的那一类。
 * 对应 @visactor/vtable 的普通列（`ColumnDefine`）。
 */
export type AppColumnLeafDef = AppColumnCommonDef & {
  field: string;
  /** 数据类型，默认 text */
  dataType?: ColumnDataType;
  /** double：小数位，默认 2（int 始终 0 位小数，忽略此项） */
  precision?: number;
  /** tag：值按逗号拆分后逐项匹配 -> 文案（字符串简写）或 {label, color, bgColor, borderColor} */
  tagMap?: Record<string, ColumnTagItemLike>;
  /** tag：tagMap 未命中的值怎么处理，`raw` 原样显示（默认），`hide` 不显示 */
  tagUnmapped?: TagUnmappedMode;
  /** boolean：勾选框右侧的文字（选中 / 未选中），不传则只显示勾选框 */
  booleanText?: [string, string];
  /**
   * 可排序：`true` 仅开启；`'asc'` / `'desc'` 额外作为表格的**初始排序方向**
   * （多列都配了方向时，取列顺序最前的一列）。
   */
  sortable?: SortableOption;
  /**
   * 输入过滤类型：配了它，FilterTable 的筛选面板自动收进这一列，
   * 不用再单独配 FilterField。不配 = 这一列不参与筛选。
   */
  filterType?: FilterType;
  /**
   * 和哪一列合成**一个**区间筛选：配了它，本列的日期筛选覆盖 `[本列, filterRangeEnd]`，
   * 面板里只出一个区间控件，`filterRangeEnd` 指向的那一列不再单独出筛选
   * （就算它自己误配了 `filterType` 也会被忽略）。
   *
   * 典型用法是「开始日期 ~ 结束日期」两列合成一条区间条件：
   *
   * ```ts
   * { field: 'StartDate', title: '开始日期', dataType: 'date',
   *   filterType: 'date', filterRangeEnd: 'EndDate', filterTitle: '起止日期' },
   * { field: 'EndDate', title: '结束日期', dataType: 'date' }, // 不再配 filterType
   * ```
   *
   * 默认判定是**两段区间相交**（空端当无穷）；要换口径传 `filterMatch`，
   * 并用 `filterHit` 说明语义。
   */
  filterRangeEnd?: string;
  /** 两列合并时的命中口径；不传 = 区间相交（见 `DateRangeMatcher`） */
  filterMatch?: DateRangeMatcher;
  /**
   * 命中口径的人话说明：筛选面板的悬停提示 + 界面桥列上的 `hint`。
   *
   * 不传时自动生成（默认「与『开始日期 ~ 结束日期』有交集」；传了自定义
   * `filterMatch` 又没写这里时退成「自定义口径」）。常规用法不用写。
   */
  filterHit?: string;
  /** 筛选面板里的行标签（条件标签也用它）；不传 = 列标题。两列合并时用来说「起止日期」 */
  filterTitle?: string;
  /** 显示格式：传了就用它，覆盖 dataType 推导出的默认格式（如 date 的 formatDate） */
  fieldFormat?: AppColumnFieldFormat;
  /**
   * 单元格样式：对象或函数，**与 dataType 推导出的默认样式合并**而不是整份替换
   * （给 number 列传 `{ bgColor }` 不会丢掉右对齐），同名字段以这里为准。
   */
  style?: AppColumnStyle;
  /**
   * 合并单元格（只作用于表头以下，纵向）：@visactor/vtable 原生语义。
   * - `true`：本列显示值相同就合并
   * - 回调：完全自定义判断
   *
   * **只做「是否合并」的简单判断**。要按「门槛列 + 顺序列」分组合并，用表格的 `mergeGroups`
   * 属性（见 ./mergeGroup.ts）——那条路预扫描建索引，不会让每格都重扫整列。
   */
  mergeCell?: TYPES.MergeCellOption;
  /**
   * 默认汇总方式（`sum` / `count` / `distinct` / `avg` / `max` / `min` / `first`）。
   *
   * 配了它就有两个效果，页面都不用自己写计算代码：
   * 1. **底部统计行**：没传 `<GridTable summary>` 时，自动按这些列拼一行；
   * 2. **树形分组的组行**：`group.aggregates` 没传时，自动继承这些列。
   *
   * 显式配置优先：传了 `summary` 就用页面的那行，传了 `group.aggregates` 就只算那些字段。
   */
  aggregate?: GroupAggregateType;
  /**
   * 默认按这一列分组（只对 FilterTable 的 `groupable` 面板生效）。
   *
   * 标了 `true` 的列，表格一进来就是分组状态，用户不用每次手动点；
   * 面板里仍然可以改层级 / 取消。多列都标了 `true` 时，**按列顺序**由外到内分层。
   */
  group?: boolean;
};

/**
 * 标题组：把若干列圈成一个表头分组（多级表头），**本身不是数据列**，不产生单元格。
 * 对应 @visactor/vtable 的 `GroupColumnDefine`（`{ title, columns }`）。
 *
 * ```ts
 * { title: '操作', children: [
 *     { field: 'edit', title: '编辑' },
 *     { field: 'delete', title: '删除' },
 * ]}
 * ```
 *
 * 宽度由子列宽度相加得到，要控宽就写在子列上（这里的 `width` / `minWidth` / `maxWidth`
 * 对分组列不生效）；表头能配的是 `headerAlign`，其余原生配置走 `columnProps`
 * （如 `{ headerStyle: { bgColor: '#fafafa' } }`）。
 */
export type AppColumnGroupDef = AppColumnCommonDef & {
  children: AppColumnDef[];
};

/**
 * 列定义：叶子列或标题组。
 *
 * 拆成联合体（而不是把 `field` 做成可选）的好处：
 * - 叶子列的 `field` 仍然**必填**，页面里 `column.field` 当 key / 查规则表的写法不用到处判空；
 * - 标题组只能写 `children`，看不到 `dataType` / `sortable` 这些只有数据列才有意义的属性，避免误配。
 */
export type AppColumnDef = AppColumnLeafDef | AppColumnGroupDef;

/**
 * 「这列已经由 buildColumns 转换过」的标记。
 *
 * 挂在数组对象上（不可枚举的 Symbol 键）：@visactor/vtable 只看数组下标，
 * 展开运算 / JSON.stringify 也看不见它，所以对渲染没有任何影响。
 * 作用是让 normalizeColumns 认出「这已经是 ColumnsDefine」，不再二次转换。
 */
const BUILT_COLUMNS = Symbol('appColumnsBuilt');
/** buildColumns 产物上保留的标题 source：语言切换时可从这里重新翻译，而不是翻已翻译的标题 */
const TITLE_SOURCE = Symbol('columnTitleSource');

/**
 * AppColumnDef 的「键词汇表」：AppColumnDef 自己的字段，
 * 加上 buildColumns 会**原样带过去**的原生键（field / title / width / minWidth / maxWidth /
 * headerAlign / fieldFormat / style / mergeCell）。
 *
 * 判定列定义类型时拿它当白名单：出现表外的键（type / cellType / editor / columns / sort …）
 * 就说明那是 @visactor/vtable 的原生 ColumnsDefine，不能按 AppColumnDef 处理 ——
 * 宁可当成原生列（AppColumnDef 的字段名直接透传给 vtable，多数也能正常显示），
 * 也不能把原生列的配置悄悄丢掉。
 */
const APP_COLUMN_KEYS: ReadonlySet<string> = new Set([
  // AppColumnDef 自己的字段
  'dataType',
  'precision',
  'tagMap',
  'tagUnmapped',
  'booleanText',
  'sortable',
  'filterType',
  'filterRangeEnd',
  'filterMatch',
  'filterHit',
  'filterTitle',
  'aggregate',
  'group',
  'columnProps',
  // 标题组的子列（转换后变成原生 columns，见 buildColumns）
  'children',
  // buildColumns 会原样带过去的原生键
  'field',
  'title',
  'titleIsLocalized',
  'width',
  'minWidth',
  'maxWidth',
  'fillRemaining',
  'headerAlign',
  'fieldFormat',
  'style',
  'mergeCell',
]);

/**
 * 列定义的两种来源：@visactor/vtable 原生的 `ColumnsDefine`，或本项目的 `AppColumnDef[]`。
 *
 * 「只读列上某几个属性」的函数（collectFilterFields / collectGroupableColumns）用这个类型 ——
 * 两种写法的列都带 `field` / `title`，也都可能带 `filterType` / `group`，
 * 所以读它们不需要先转换成 ColumnsDefine。
 */
export type ColumnSource = ColumnsDefine | AppColumnDef[];

/** 只读复选框的样式：看起来和普通勾选框一致，但用户点不动 */
const READONLY_CHECKBOX = {
  disableFill: '#ffffff',
  disableStroke: '#d9d9d9',
  disableCheckedFill: '#1677ff',
  disableCheckedStroke: '#1677ff',
};

type StyleResolver = (args: TYPES.StylePropertyFunctionArg) => TYPES.ITextStyleOption;

/** 把「对象 / 函数」两种写法统一成函数 */
function toStyleResolver(style: AppColumnStyle): StyleResolver {
  return typeof style === 'function'
    ? (args) => style(args) as TYPES.ITextStyleOption
    : () => style;
}

/**
 * 默认样式打底、自定义样式覆盖：
 * - 都是对象 -> 浅合并
 * - 有一边是函数 -> 包成函数，先算默认再叠自定义
 */
function mergeStyle(base: AppColumnStyle | undefined, override: AppColumnStyle): AppColumnStyle {
  if (!base) return override;
  if (typeof base === 'object' && typeof override === 'object') {
    return { ...base, ...override };
  }
  const resolveBase = toStyleResolver(base);
  const resolveOverride = toStyleResolver(override);
  return (args) => ({ ...resolveBase(args), ...resolveOverride(args) });
}

/** tagMap 的 label 与标题一样由表格统一翻译一次；颜色等其它配置原样保留 */
function localizeTagMap(
  map: Record<string, ColumnTagItemLike>,
  translate: Translate,
): Record<string, ColumnTagItemLike> {
  return Object.fromEntries(
    Object.entries(map).map(([value, item]) => [
      value,
      typeof item === 'string' ? translate(item) : { ...item, label: translate(item.label) },
    ]),
  );
}

/** 把带数据类型的列定义转成 GridTable 的列配置 */
export function buildColumns(
  defs: AppColumnDef[],
  translate: Translate = defaultTranslate,
): ColumnsDefine {
  const titleOf = (title: string): string => translate(title);
  const columns = defs.map((def) => {
    // 标题组：转成 @visactor/vtable 原生的分组列 —— 只有 title + columns，
    // 本身不是数据列（不产生单元格），宽度由子列宽度相加得到
    if ('children' in def) {
      const column = {
        title: def.titleIsLocalized ? def.title : titleOf(def.title),
        titleIsLocalized: true,
        columns: buildColumns(def.children, translate),
        // 分组表头同样支持对齐（分组列没有独立的 minWidth / maxWidth，宽度由子列相加）
        ...(def.headerAlign ? { headerStyle: { textAlign: def.headerAlign } } : {}),
        // 兜底口子：可透传 headerStyle / hideColumnsSubHeader 等原生分组列配置
        ...(def.columnProps ?? {}),
      };
      if (!def.titleIsLocalized) {
        markTitleSource(column, def.title);
      }
      return column as ColumnsDefine[number];
    }

    const field = def.field;
    const base: Record<string, unknown> = {
      field,
      title: def.titleIsLocalized ? def.title : titleOf(def.title),
      titleIsLocalized: true,
      ...(def.width ? { width: def.width } : {}),
      // 0 也是有效值（明确要求最小 0），所以只跳过 undefined
      ...(def.minWidth !== undefined ? { minWidth: def.minWidth } : {}),
      ...(def.maxWidth !== undefined ? { maxWidth: def.maxWidth } : {}),
      // 标记由 GridTable 读取（vtable 不认这个键），用于把剩余宽度补给中间列
      ...(def.fillRemaining ? { fillRemaining: true } : {}),
      // 表头对齐只写进 headerStyle：style 是**单元格**的样式，写那里不会影响标题行
      ...(def.headerAlign ? { headerStyle: { textAlign: def.headerAlign } } : {}),
      ...(def.sortable ? { sort: true } : {}),
    };

    // dataType 推导出的默认格式/样式，最后与 def.fieldFormat / def.style 合并
    let typeFieldFormat: AppColumnFieldFormat | undefined;
    let typeStyle: AppColumnStyle | undefined;

    switch (def.dataType ?? 'text') {
      case 'int':
        typeStyle = { textAlign: 'right' };
        typeFieldFormat = (record: Record<string, unknown>) => {
          const value = Number(record[field]);
          return Number.isFinite(value) ? value.toFixed(0) : '';
        };
        break;

      case 'double': {
        typeStyle = { textAlign: 'right' };
        const precision = def.precision ?? 2;
        typeFieldFormat = (record: Record<string, unknown>) => {
          const value = Number(record[field]);
          return Number.isFinite(value) ? value.toFixed(precision) : '';
        };
        break;
      }

      case 'date':
        typeFieldFormat = (record: Record<string, unknown>) => formatDate(record[field]);
        break;

      case 'datetime':
        typeFieldFormat = (record: Record<string, unknown>) => formatDateTime(record[field]);
        break;

      case 'boolean': {
        const labels = def.booleanText;
        base.cellType = 'checkbox';
        base.checked = (args: { dataValue?: unknown }) => Number(args.dataValue) === 1;
        // 展示用：禁用交互，避免用户误以为能改
        base.disable = () => true;
        // 可以根据内容配置不同样式
        // typeStyle = (args: { dataValue?: unknown }) => ({
        //   textAlign: 'center' as const,
        //   bgColor: Number(args.dataValue) ? '#f6ffed' : '#ffffff',
        //   checkboxStyle: { ...READONLY_CHECKBOX },
        // });
        typeStyle = () => ({
          textAlign: 'center' as const,
          bgColor: '#ffffff',
          checkboxStyle: { ...READONLY_CHECKBOX },
        });
        // 必须返回布尔值，否则复选框旁边会跟出原始值（0 / 1）
        typeFieldFormat = (record: Record<string, unknown>) => {
          const checked = Number(record[field]) === 1;
          return labels ? { checked, disable: true, text: checked ? labels[0] : labels[1] } : checked;
        };
        break;
      }

      case 'tag': {
        const map = localizeTagMap(def.tagMap ?? {}, translate);
        const unmapped = def.tagUnmapped ?? 'raw';
        // 文本口径保留给复制 / 筛选 / 导出；视觉上走 VTable Tag 图元。
        typeFieldFormat = (record: Record<string, unknown>) => formatTagValue(record[field], map, unmapped);
        base.customLayout = createTagCustomLayout(map, unmapped);
        break;
      }

      default:
        break;
    }

    const fieldFormat = def.fieldFormat ?? typeFieldFormat;
    const style = def.style ? mergeStyle(typeStyle, def.style) : typeStyle;

    const column = {
      ...base,
      ...(fieldFormat ? { fieldFormat } : {}),
      ...(style ? { style } : {}),
      // false 也是有效值（明确不合并），所以只跳过 undefined
      ...(def.mergeCell !== undefined ? { mergeCell: def.mergeCell } : {}),
      // 默认汇总方式 / 默认分组 / 默认排序方向 / 过滤类型：@visactor/vtable 不认识这几个字段，
      // 单纯挂在列定义上供组件读取（GridTable 初始排序、FilterTable 筛选面板），不会渲染出来
      ...(def.aggregate ? { aggregate: def.aggregate } : {}),
      // dataType 也要留一份：好让 GridTable 在 editableFields 写 true / 'auto' 时
      // 按类型挑默认编辑器（见 editors/register.ts 的 resolveAutoEditor）。
      // vtable 不认这个键，不会影响渲染。
      ...(def.dataType ? { dataType: def.dataType } : {}),
      ...(def.group ? { group: true } : {}),
      ...(typeof def.sortable === 'string' ? { defaultSort: def.sortable } : {}),
      ...(def.filterType ? { filterType: def.filterType } : {}),
      // 两列合并成一个区间筛选的声明也要带上：页面把 buildColumns 的产物直接喂给 FilterTable 时，
      // collectFilterFields 还能从转换后的列上读到（与上面的 filterType 同理）
      ...(def.filterRangeEnd ? { filterRangeEnd: def.filterRangeEnd } : {}),
      ...(def.filterMatch ? { filterMatch: def.filterMatch } : {}),
      ...(def.filterHit ? { filterHit: def.filterHit } : {}),
      ...(def.filterTitle ? { filterTitle: def.filterTitle } : {}),
      // 兜底口子放最后：写在 columnProps 里的同名配置整体覆盖（不与默认值合并）
      ...(def.columnProps ?? {}),
    };
    if (!def.titleIsLocalized) {
      markTitleSource(column, def.title);
    }
    return column as ColumnsDefine[number];
  }) as ColumnsDefine;
  // 标记「已转换」：normalizeColumns 再碰到这个数组时不会二次转换
  Object.defineProperty(columns, BUILT_COLUMNS, {
    value: true,
    enumerable: false,
    configurable: true,
  });
  return columns;
}

/** 是不是「普通对象」（排除 null 与数组） */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function markTitleSource(column: object, source: string): void {
  Object.defineProperty(column, TITLE_SOURCE, {
    value: source,
    enumerable: false,
    configurable: true,
  });
}

function titleSourceOf(value: unknown): string | undefined {
  if (!isPlainObject(value)) return undefined;
  const source = (value as Record<PropertyKey, unknown>)[TITLE_SOURCE];
  return typeof source === 'string' ? source : undefined;
}

/**
 * 单列判定：是「AppColumnDef 形状」的普通对象，且键全在词汇表内。
 *
 * 两种合法形状：
 * - **叶子列**：`title` 是字符串，`field` 是非空字符串；
 * - **标题组**：`title` 是字符串，`children` 是非空数组（每项也必须是合法列）。
 */
function isAppColumnDef(col: unknown): col is AppColumnDef {
  if (!isPlainObject(col)) return false;
  if (!Object.keys(col).every((key) => APP_COLUMN_KEYS.has(key))) return false;
  if (typeof col.title !== 'string') return false;
  if ('children' in col) {
    return (
      Array.isArray(col.children) && col.children.length > 0 && col.children.every(isAppColumnDef)
    );
  }
  return typeof col.field === 'string' && col.field !== '';
}

/**
 * 判断列定义是不是「AppColumnDef[]」（而不是 @visactor/vtable 原生的 ColumnsDefine）。
 *
 * 判定口径：**每一列**都像 AppColumnDef 才算 —— 只要有一列是原生列（带 type / cellType /
 * editor / 分组表头等表外键），整个数组就按原生 ColumnsDefine 处理，不做转换。
 * 宁可漏转（AppColumnDef 的字段名会直接透传给 vtable，多数也能正常显示），
 * 也不能把原生列的配置悄悄丢掉。
 */
export function isAppColumnDefs(
  columns: ColumnsDefine | AppColumnDef[],
): columns is AppColumnDef[] {
  if (!Array.isArray(columns) || columns.length === 0) return false;
  // buildColumns 的产物：已经是 ColumnsDefine，别再转一次
  if (Object.prototype.hasOwnProperty.call(columns, BUILT_COLUMNS)) return false;
  return (columns as unknown[]).every(isAppColumnDef);
}

/**
 * 列定义归一化：传 `AppColumnDef[]` 时自动用 buildColumns 转成 `ColumnsDefine`；
 * 传原生 `ColumnsDefine` 时**原样返回**（引用不变，不会白白触发表格重建）。
 *
 * GridTable / FilterTable / QuickSelectModal 的 columns 属性都走这里，
 * 所以页面既可以 `columns={buildColumns(COLUMNS)}`，也可以直接 `columns={COLUMNS}`。
 */
export function normalizeColumns(
  columns: ColumnsDefine | AppColumnDef[],
  translate: Translate = defaultTranslate,
): ColumnsDefine {
  return isAppColumnDefs(columns) ? buildColumns(columns, translate) : (columns as ColumnsDefine);
}

export function localizeNativeColumns(
  columns: ColumnsDefine,
  translate: Translate = defaultTranslate,
): ColumnsDefine {
  return columns.map((column) => {
    const raw = column as ColumnsDefine[number] & {
      title?: string | ((...args: unknown[]) => string);
      titleIsLocalized?: boolean;
      columns?: ColumnsDefine;
      children?: ColumnsDefine;
    };
    const next = { ...raw };
    const title = raw.title;
    const source = titleSourceOf(raw);
    if (source !== undefined) {
      next.title = translate(source);
    } else if (raw.titleIsLocalized === true) {
      next.title = title;
    } else if (typeof title === 'string') {
      next.title = translate(title);
    } else if (typeof title === 'function') {
      next.title = (...args: unknown[]) => translate(String(title(...args) ?? ''));
    }
    if (Array.isArray(raw.columns)) next.columns = localizeNativeColumns(raw.columns, translate);
    if (Array.isArray(raw.children)) next.children = localizeNativeColumns(raw.children, translate);
    return next as ColumnsDefine[number];
  }) as ColumnsDefine;
}

/**
 * 把页面传入的列解析成可直接交给 VTable 的原生列，并保证每个标题只翻译一次。
 *
 * - `AppColumnDef[]`：`buildColumns` 内部会翻译标题，不能再走 `localizeNativeColumns`；
 * - 原生 `ColumnsDefine`：沿用原有的原生列本地化逻辑。
 */
export function resolveLocalizedColumns(
  columns: ColumnsDefine | AppColumnDef[],
  translate: Translate = defaultTranslate,
): ColumnsDefine {
  return isAppColumnDefs(columns)
    ? buildColumns(columns, translate)
    : localizeNativeColumns(columns as ColumnsDefine, translate);
}

/**
 * 取一个节点下的子列：转换后的原生分组列用 `columns`，
 * 未转换的 `AppColumnDef` 标题组用 `children`。两个键都不会出现在同一列上。
 */
function childColumnsOf(cell: {
  columns?: unknown;
  children?: unknown;
}): ColumnSource | undefined {
  if (Array.isArray(cell.columns)) return cell.columns as ColumnsDefine;
  if (Array.isArray(cell.children)) return cell.children as AppColumnDef[];
  return undefined;
}

/**
 * 从列定义里收集「配了 `aggregate` 的列」，返回顺序与 columns 一致。
 *
 * 分组表头（原生 `columns` 或 AppColumnDef 的 `children`）会递归进去；
 * 字符串形式的列（只给字段名）跳过。
 * 同一个字段配了多次只取第一次 —— 汇总结果写在同名字段上，重复配置没有意义。
 */
export function collectColumnAggregates(columns: ColumnsDefine): GroupAggregate[] {
  const result: GroupAggregate[] = [];
  const seen = new Set<string>();

  const walk = (cols: ColumnSource) => {
    for (const col of cols) {
      if (typeof col === 'string') continue;
      const cell = col as { columns?: ColumnsDefine; children?: AppColumnDef[]; field?: unknown; aggregate?: unknown };
      const nested = childColumnsOf(cell);
      if (nested) {
        walk(nested);
        continue;
      }
      if (typeof cell.field !== 'string' || !cell.aggregate) continue;
      if (seen.has(cell.field)) continue;
      seen.add(cell.field);
      result.push({ field: cell.field, type: cell.aggregate as GroupAggregateType });
    }
  };

  walk(columns);
  return result;
}

/**
 * 从列定义里推导「可以拿来分组」的列（给 FilterTable 的分组面板用）。
 *
 * 规则：递归展开分组表头，只取**有 `field` 的叶子列**；`title` 是函数就先调一次拿文本；
 * 同一个字段只保留第一次出现。顺序与 columns 一致，面板里就按这个顺序列出来。
 */
export interface GroupableColumn {
  field: string;
  title: string;
  /** 列上标了 `group: true` —— 表格一进来就按它分组 */
  group: boolean;
}

export function collectGroupableColumns(
  columns: ColumnSource,
  translate: Translate = defaultTranslate,
): GroupableColumn[] {
  const result: GroupableColumn[] = [];
  const seen = new Set<string>();

  const walk = (cols: ColumnSource) => {
    for (const col of cols) {
      if (typeof col === 'string') {
        if (!seen.has(col)) {
          seen.add(col);
          result.push({ field: col, title: col, group: false });
        }
        continue;
      }
      const cell = col as {
        columns?: ColumnsDefine;
        children?: AppColumnDef[];
        field?: unknown;
        title?: unknown;
        titleIsLocalized?: unknown;
        group?: unknown;
      };
      const nested = childColumnsOf(cell);
      if (nested) {
        walk(nested);
        continue;
      }
      if (typeof cell.field !== 'string' || seen.has(cell.field)) continue;
      seen.add(cell.field);
      const rawTitle = cell.title;
      const rawTitleText =
        typeof rawTitle === 'function'
          ? String((rawTitle as () => string)())
          : String(rawTitle ?? cell.field);
      const source = titleSourceOf(cell);
      const title = source !== undefined
        ? translate(source)
        : cell.titleIsLocalized === true ? rawTitleText : translate(rawTitleText);
      result.push({ field: cell.field, title, group: cell.group === true });
    }
  };

  walk(columns);
  return result;
}

/** 筛选面板条目：与 TableFilter 的 FilterField 同形状 */
export type FilterableColumn = {
  field: string;
  title: string;
  type: FilterType;
  /** 配了它：这条条件覆盖 `[field, rangeEnd]` 两列（区间筛选），见 AppColumnLeafDef.filterRangeEnd */
  rangeEnd?: string;
  /** 两列合并时的命中口径；不传 = 区间相交 */
  match?: DateRangeMatcher;
  /** 命中口径的人话说明（面板悬停提示 / 界面桥 hint） */
  hit?: string;
};

/**
 * 两列合成一个区间筛选时，命中口径的人话说明。
 *
 * 面板和界面桥共用这一份：两处各写一套，迟早会出现「面板说相交、桥说包含」。
 * 传了自定义 `filterMatch` 又没写 `filterHit` 时只能退成「自定义口径」——
 * 不猜它的语义，也别让界面显示成相交把人骗了。
 */
export function describeRangeHit(
  startTitle: string,
  endTitle: string,
  custom = false,
  translate: Translate = defaultTranslate,
): string {
  return translate(custom
    ? '按「{start} ~ {end}」区间筛（自定义口径）'
    : '与「{start} ~ {end}」有交集', {
    vars: { start: startTitle, end: endTitle },
  });
}

/**
 * 从列定义里收集「配了 `filterType` 的列」（给 FilterTable 的筛选面板用）。
 *
 * 规则与 collectGroupableColumns 一致：递归展开分组表头，只取有 `field` 的叶子列；
 * `title` 是函数就先调一次拿文本；同一个字段只保留第一次出现（**筛选声明也以第一处为准**，
 * 写在后面那列会被忽略，dev 下会告警）。顺序与 columns 一致。
 * 没配 `filterType` 的列不参与筛选。
 *
 * `filterRangeEnd` 指向的列会从结果里剔除：它已经和开始列合成一条条件，
 * 再单独出一条「结束日期在区间内」既多余又容易让人以为两个条件都要满足。
 * 剔除按**全部叶子列**算，结束列自己不配 `filterType` 也认得出来。
 */
export function collectFilterFields(
  columns: ColumnSource,
  translate: Translate = defaultTranslate,
): FilterableColumn[] {
  type Leaf = {
    field: string;
    title: string;
    filterType?: string;
    filterRangeEnd?: string;
    filterMatch?: DateRangeMatcher;
    filterHit?: string;
    filterTitle?: string;
  };
  /** 全部叶子列：结束列的标题也得先收着，命中口径的文案要用 */
  const leaves: Leaf[] = [];
  const seen = new Set<string>();

  const walk = (cols: ColumnSource) => {
    for (const col of cols) {
      if (typeof col === 'string') continue;
      const cell = col as {
        columns?: ColumnsDefine;
        children?: AppColumnDef[];
        field?: unknown;
        title?: unknown;
        titleIsLocalized?: unknown;
        filterType?: unknown;
        filterRangeEnd?: unknown;
        filterMatch?: unknown;
        filterHit?: unknown;
        filterTitle?: unknown;
      };
      const nested = childColumnsOf(cell);
      if (nested) {
        walk(nested);
        continue;
      }
      if (typeof cell.field !== 'string') continue;
      if (seen.has(cell.field)) {
        /*
         * 同名字段只认第一次出现那列的筛选声明。后面这处若又配了筛选，会被静默丢掉 ——
         * 这正是「列上配了 filterRangeEnd、面板里却没有这个筛选」最常见的成因
         * （V0126 的 DateShiftStart 就是：数据日期在前、班次开始时间在后）。
         * 开发期喊一声，别让人对着面板猜。
         */
        if (
          isDebugEnv
          && (cell.filterType !== undefined
            || cell.filterRangeEnd !== undefined
            || cell.filterMatch !== undefined
            || cell.filterHit !== undefined
            || cell.filterTitle !== undefined)
        ) {
          console.warn(
            `[collectFilterFields] 字段「${cell.field}」在列定义里出现了多次：`
              + '筛选声明只认第一次出现的那一列，这一处的配置被忽略。',
          );
        }
        continue;
      }
      seen.add(cell.field);
      const rawTitle = cell.title;
      const rawTitleText =
        typeof rawTitle === 'function'
          ? String((rawTitle as () => string)())
          : String(rawTitle ?? cell.field);
      const source = titleSourceOf(cell);
      const title = source !== undefined
        ? translate(source)
        : cell.titleIsLocalized === true ? rawTitleText : translate(rawTitleText);
      leaves.push({
        field: cell.field,
        title,
        ...(typeof cell.filterType === 'string' ? { filterType: cell.filterType } : {}),
        ...(typeof cell.filterRangeEnd === 'string' && cell.filterRangeEnd
          ? { filterRangeEnd: cell.filterRangeEnd }
          : {}),
        ...(typeof cell.filterMatch === 'function'
          ? { filterMatch: cell.filterMatch as DateRangeMatcher }
          : {}),
        ...(typeof cell.filterHit === 'string' && cell.filterHit ? { filterHit: cell.filterHit } : {}),
        ...(typeof cell.filterTitle === 'string' && cell.filterTitle
          ? { filterTitle: cell.filterTitle }
          : {}),
      });
    }
  };
  walk(columns);

  const titles = new Map(leaves.map((leaf) => [leaf.field, leaf.title]));
  /** 被别的列收作结束列的字段（只认真的配了 `filterType` 的声明，避免把没生效的配置也算进去） */
  const endFields = new Set(
    leaves
      .filter((leaf) => leaf.filterType !== undefined)
      .map((leaf) => leaf.filterRangeEnd)
      .filter((field): field is string => Boolean(field)),
  );

  const result: FilterableColumn[] = [];
  for (const leaf of leaves) {
    if (leaf.filterType === undefined) continue;
    if (endFields.has(leaf.field)) continue;
    const item: FilterableColumn = {
      field: leaf.field,
      title: leaf.filterTitle ? translate(leaf.filterTitle) : leaf.title,
      type: leaf.filterType as FilterType,
    };
    if (leaf.filterRangeEnd) {
      const endTitle = titles.get(leaf.filterRangeEnd) ?? leaf.filterRangeEnd;
      item.rangeEnd = leaf.filterRangeEnd;
      if (leaf.filterMatch) item.match = leaf.filterMatch;
      item.hit = leaf.filterHit
        ? translate(leaf.filterHit)
        : describeRangeHit(leaf.title, endTitle, leaf.filterMatch !== undefined, translate);
    }
    result.push(item);
  }
  return result;
}

/**
 * 从列定义里收集「初始排序」：取列顺序最前一个 `sortable: 'asc' | 'desc'` 的列，
 * 供 GridTable 建表时设定 sortState 并同步表头排序图标。没有配方向的列返回 null。
 */
export function collectDefaultSort(columns: ColumnSource): GridTableSortState | null {
  for (const col of columns) {
    if (typeof col === 'string') continue;
    const cell = col as {
      columns?: ColumnsDefine;
      children?: AppColumnDef[];
      field?: unknown;
      defaultSort?: unknown;
    };
    const nested = childColumnsOf(cell);
    if (nested) {
      const found = collectDefaultSort(nested);
      if (found) return found;
      continue;
    }
    if (typeof cell.field !== 'string') continue;
    if (cell.defaultSort === 'asc' || cell.defaultSort === 'desc') {
      return { field: cell.field, order: cell.defaultSort };
    }
  }
  return null;
}
