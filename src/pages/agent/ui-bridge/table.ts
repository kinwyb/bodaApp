/**
 * 表格 → 界面桥的**通用适配层**。
 *
 * 解决的问题：页面想把表格交给 agent 时，得自己写「有哪些列、一共几行、按什么排序、
 * 怎么按行号取数据」—— 每页抄一遍，且很容易抄错（尤其是排序：它在表格内部，
 * 页面 state 里根本没有）。
 *
 * 现在页面只给**列定义**和**表格 ref**，其余全在这里：
 *
 * ```ts
 * const table = createTableBridge({
 *   columns: COLUMNS,                       // AppColumnDef[] 或 ColumnsDefine 都行
 *   readTable: () => tableRef.current,      // 取值函数，不持有实例
 * });
 * // 快照里 data: table.data()；动作拼 table.actions()；处理函数拼 table.handlers
 * ```
 *
 * 两条关键语义（用户与 agent 之间最容易对不上的地方）：
 *
 * 1. **行号 = 用户屏幕上的第几行**。`<name>.page({offset: 4, limit: 1})` 取到的就是用户说的
 *    「第 5 条」，因为 `getRowByIndex` 跟随表格的显示顺序（排序、分组都在表格里）。
 * 2. **快照不带数据行**。只给列目录 + 行数 + 排序，数据按需取：
 *    一次全塞进去既占上下文，又必然与用户屏幕上的顺序不一致。
 * 3. **取数默认只给关键列**（`keyFields`）。几十列的表里一次全给是最贵的一帧，
 *    而模型多数只需认单、看状态、看数量的那几列；要全部列它自己传 `fields: "*"`。
 * 4. **读之前按数据年龄刷一次**（`readLoadedAt` + `refresh`）：过期且页面不忙时，
 *    `<name>.page` / `<name>.row` 先等页面重查完再读；快照只给结论 `stale`，不给时间戳
 *    （模型没有时钟）。写命令不刷 —— 写靠 rev + 目标指纹保证写的是模型看到的那条。
 */

import type { ColumnSource, GridTableApi } from '@/components/grid-table';
import type { FilterCondition, FilterModel } from '@/components/grid-table/TableFilter';
import { isEmptyFilterCondition, normalizeBooleanFilterValue } from '@/components/grid-table/filtering';
import { describeRangeHit, normalizeColumns } from '@/components/grid-table/columnBuilder';
import { isBlank, toNumberOrZero, toStringOrEmpty } from '@/utils';
import type {
  UIAction,
  UIColumn,
  UIDataSummary,
  UISelection,
  UITableFilter,
  UITableFilterType,
} from '@/pages/agent/protocol';
import type { UIBridgeExecContext, UIBridgeHandler } from './types';
import {
  DEFAULT_FRESH_MS,
  decideRefresh,
  isStale,
  refreshRuntimeOf,
  waitWithin,
} from './freshness';
import type { RefreshWait, Staleness } from './freshness';

/** 一次取多少行。默认小、上限也小：单条 ui_act 的结果不适合塞满上下文 */
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 200;

/** 一个单元格最多给多少字符：自由文本（备注、款式描述）能写几百字，一次 20 行就爆上下文 */
const DEFAULT_CELL_CHARS = 120;

/**
 * `<name>.filter.options` 一次最多给多少个候选值。
 *
 * 枚举列的取值可能上百个（款号、客户名），全给就又把省下的 token 还回去了；
 * 要精确命中就传 `match` 缩小范围。
 */
const MAX_OPTION_VALUES = 100;

/** 页面没给原因时的兜底：够模型判断「这不是空表，是读不到」，但不猜具体成因 */
const UNREADABLE_FALLBACK = '这张表此刻读不到（控件还没挂载或已经卸载），稍后重试或重新 observe';

/** 读前刷新的各种「没刷成」原因：都会出现在快照的 `staleReason` 或 `<name>.page` 的 result 里 */
const REFRESH_NO_HANDLER_REASON = '本页没有提供刷新方式，数据仍是旧的';
const REFRESH_TIMEOUT_REASON = '刷新超时（数据还在加载），仍沿用已加载的数据';
const REFRESH_FAILED_REASON = '刷新失败，仍沿用已加载的数据';
const REFRESH_COOLDOWN_REASON = '上次刷新没成功，稍后再试；仍沿用已加载的数据';
const REFRESH_UNSETTLED_REASON = '刷新已返回，但数据时间没有更新（页面可能没有真正重查）';

/**
 * 桥实际用到表格实例的**这几个方法**。
 *
 * 不直接要 `FilterTableApi`：`GridTable`（没有筛选面板的单表）与 `FilterTable` 都满足它，
 * 页面不必为了接桥而改用某个特定组件。这也让「一页多表」里的每张小表都能单独接桥 ——
 * 标签页里的表通常就是裸 `GridTable`，套一层 `FilterTable` 反而多余。
 *
 * `getFilters` / `setFilters` 是**可选**的：只有 `FilterTable` 有筛选面板。快照里的表筛选
 * 靠它们自动读写 —— 页面不必为筛选写一行代码，配了 `filterType` 的列自然就有了。
 * 裸 `GridTable` 没有这两个方法，就当这张表没筛过（它本来也没有筛选这个概念）。
 */
export type TableReadApi = Pick<
  GridTableApi,
  | 'getDisplayInfo'
  | 'getRowByIndex'
  | 'getRowByKey'
  | 'getActiveRow'
  | 'getSelection'
  | 'selectRowsByKeys'
> & {
  /** 当前生效的筛选条件（受控时就是页面 `filters` 属性的值） */
  getFilters?: () => FilterModel;
  /** 设置筛选条件（等价于用户在筛选面板上点确定；受控时只回调 `onFilterChange`） */
  setFilters?: (filters: FilterModel) => void;
  /** 某个 enum 字段的候选值（`<name>.filter.options` 用它；快照里不下发） */
  getFilterOptions?: (field: string) => Array<string | number>;
};

/** 列定义里可能出现的形状（原生列与项目列定义都覆盖） */
type ColumnLike = {
  field?: unknown;
  title?: unknown;
  dataType?: unknown;
  hint?: unknown;
  /** 列上的筛选类型（FilterField.type）；有它这一列才会出现在筛选面板里 */
  filterType?: unknown;
  /** 和哪一列合成一个区间筛选（见 AppColumnDef.filterRangeEnd） */
  filterRangeEnd?: unknown;
  /** 两列合并时的自定义命中口径（函数，只用来判断「要不要按自定义口径描述」） */
  filterMatch?: unknown;
  /** 页面手写的命中口径说明；没写时按默认口径自动生成 */
  filterHit?: unknown;
  /** 筛选面板里的行标签（回执里说人话用） */
  filterTitle?: unknown;
  children?: unknown;
  columns?: unknown;
};

/** 列的 `filterType` → 筛选控件类型（决定 `<name>.filter` 怎么解释 value） */
const FILTER_TYPES = ['enum', 'boolean', 'text', 'date', 'number'] as const;

function toFilterType(value: unknown): UITableFilterType | undefined {
  return typeof value === 'string' && (FILTER_TYPES as readonly string[]).includes(value)
    ? (value as UITableFilterType)
    : undefined;
}

/**
 * 列的 `dataType` → 给模型的类型提示。
 *
 * 只做「够用」的映射：模型需要知道这一列能不能按大小比、是不是日期，
 * 不需要知道渲染成复选框还是标签。
 */
function toColumnType(dataType: unknown): UIColumn['type'] | undefined {
  if (dataType === 'int' || dataType === 'double' || dataType === 'number') return 'number';
  if (dataType === 'date') return 'date';
  if (dataType === 'boolean') return 'boolean';
  if (dataType === 'text') return 'text';
  return undefined;
}

/**
 * 列定义 → 列目录（**全部叶子列**，顺序与表格一致）。
 *
 * 两种写法都要认：`AppColumnDef[]` 的分组用 `children`，原生 `ColumnsDefine` 用 `columns`。
 * 只看叶子（有 `field` 的），分组表头本身不是一列。
 *
 * `filterTypes` / `filterTitles` 是顺手收的私货：`UIColumn` 里不写它们（模型不需要知道
 * 列能怎么筛），但表内筛选要把「筛了哪个字段、值怎么理解」讲清楚，就得有类型和标签。
 *
 * 先收齐叶子再出结果：`filterRangeEnd` 指向的列要能被认出来并从「可筛列」里剔除
 * （面板那边同样只出一个合并后的区间控件，两边口径必须一致）。
 */
function collectColumns(
  columns: ColumnSource,
  filterTypes: Map<string, UITableFilterType>,
  filterTitles: Map<string, string> = new Map(),
): UIColumn[] {
  type Leaf = { field: string; title: string; col?: ColumnLike };
  const leaves: Leaf[] = [];
  const seen = new Set<string>();
  const walk = (cols: unknown) => {
    if (!Array.isArray(cols)) return;
    for (const raw of cols) {
      if (typeof raw === 'string') {
        if (!seen.has(raw)) {
          seen.add(raw);
          leaves.push({ field: raw, title: raw });
        }
        continue;
      }
      if (!raw || typeof raw !== 'object') continue;
      const col = raw as ColumnLike;
      const nested = Array.isArray(col.children) ? col.children : col.columns;
      if (nested) {
        walk(nested);
        continue;
      }
      if (typeof col.field !== 'string' || !col.field || seen.has(col.field)) continue;
      seen.add(col.field);
      const rawTitle = col.title;
      const title =
        typeof rawTitle === 'function'
          ? String((rawTitle as () => string)())
          : String(rawTitle ?? col.field);
      leaves.push({ field: col.field, title, col });
    }
  };
  walk(columns);

  /** 被别的列收作结束列的字段：不再单独标可筛 */
  const endFields = new Set(
    leaves
      .filter((leaf) => toFilterType(leaf.col?.filterType) !== undefined)
      .map((leaf) => (leaf.col && typeof leaf.col.filterRangeEnd === 'string' ? leaf.col.filterRangeEnd : ''))
      .filter((field): field is string => Boolean(field)),
  );
  const titleOf = new Map(leaves.map((leaf) => [leaf.field, leaf.title]));

  return leaves.map(({ field, title, col }) => {
    const rangeEnd = col && typeof col.filterRangeEnd === 'string' ? col.filterRangeEnd : '';
    const filterType = endFields.has(field) ? undefined : toFilterType(col?.filterType);
    if (filterType) filterTypes.set(field, filterType);
    const spec: UIColumn = { field, title };
    const type = toColumnType(col?.dataType);
    if (type) spec.type = type;
    if (filterType) {
      /*
       * 能不能筛、用哪种控件 —— 就标在列上（一个短键）。
       * 不另发一份筛选字段清单：那是同一份信息的第二份拷贝。
       */
      spec.filter = filterType;
      const filterTitle = col && typeof col.filterTitle === 'string' ? col.filterTitle : '';
      if (filterTitle) filterTitles.set(field, filterTitle);
      if (rangeEnd) {
        /*
         * 两列合成一个区间：`filter: 'date'` 只说得出「这列能按日期筛」，
         * 说不了「筛的是开始~结束这段区间」，命中口径必须补进 hint，
         * 否则模型会按「开始日期落在区间内」去解释，与面板行为对不上。
         */
        const customHit = col && typeof col.filterHit === 'string' ? col.filterHit : '';
        spec.hint = customHit
          || describeRangeHit(
            title,
            titleOf.get(rangeEnd) ?? rangeEnd,
            Boolean(col && typeof col.filterMatch === 'function'),
          );
      }
    }
    const hint = col && typeof col.hint === 'string' ? col.hint : '';
    if (hint) spec.hint = spec.hint ? `${hint}；${spec.hint}` : hint;
    return spec;
  });
}

/**
 * 列定义 → 界面桥列目录。
 *
 * `createTableBridge` 内部用的就是这份转换；弹窗桥只读/编辑明细时也需要同一份
 * `UIColumn[]`，直接从这里取，别再在页面目录里复制 `toColumnType / collectColumns`。
 */
export function toUIColumns(
  columns: ColumnSource,
  filterTypes: Map<string, UITableFilterType> = new Map(),
  filterTitles: Map<string, string> = new Map(),
): UIColumn[] {
  return collectColumns(columns, filterTypes, filterTitles);
}

/** 解析 fields：数组 / JSON 字符串 / 逗号分隔都收；返回 null 表示「全部列」 */
function toFieldList(value: unknown): string[] | null {
  const pick = (item: unknown): string => toStringOrEmpty(item).trim();
  if (isBlank(value)) return null;
  if (Array.isArray(value)) {
    const list = value.map(pick).filter(Boolean);
    return list.length > 0 ? list : null;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    // 模型常先把数组序列化一遍（服务端只透传，不校验形状）
    if (text.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (Array.isArray(parsed)) {
          const list = parsed.map(pick).filter(Boolean);
          return list.length > 0 ? list : null;
        }
      } catch {
        // 不是合法 JSON 就按分隔符处理，下面接着走
      }
    }
    const list = text.split(/[,，;；\s]+/).map(pick).filter(Boolean);
    return list.length > 0 ? list : null;
  }
  const one = pick(value);
  return one ? [one] : null;
}

/** 取整并夹到区间内（模型给 1e9 或 -5 都不该让页面去算半天） */
function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (isBlank(value)) return fallback;
  const num = Math.floor(toNumberOrZero(value));
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

/** 解析 rowIds：数组 / JSON 字符串 / 逗号分隔都收（模型常先序列化，服务端只透传不校验） */
function toRowIdList(value: unknown): string[] {
  const single = (item: unknown): string => (item == null ? '' : String(item).trim());
  if (Array.isArray(value)) return value.map(single).filter(Boolean);
  if (typeof value === 'string') {
    const text = value.trim();
    if (text.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (Array.isArray(parsed)) return parsed.map(single).filter(Boolean);
      } catch {
        // 不是合法 JSON 就按分隔符处理，下面接着走
      }
    }
    return text.split(/[,，;；\s]+/).map(single).filter(Boolean);
  }
  const one = single(value);
  return one ? [one] : [];
}

/**
 * 生效中的筛选条件 → 快照形状（只有 `field` + 当前值）。
 *
 * 字段名、中文名、能不能筛、用哪种控件，全在**列目录**里（`columns[].filter`），
 * 这里再写一遍就是同一份信息的第二份拷贝；enum 的候选项更不下发 ——
 * 几十上百个取值纯占上下文，而模型需要知道的只是「能按这个字段筛」。
 *
 * 空条件不出现：`isEmptyFilterCondition` 与筛选面板、过滤用的是同一份判定。
 */
function toTableFilters(
  model: FilterModel,
  filterTypes: Map<string, UITableFilterType>,
): UITableFilter[] {
  const out: UITableFilter[] = [];
  Object.entries(model).forEach(([field, condition]) => {
    if (isEmptyFilterCondition(condition)) return;
    if (condition.values && condition.values.length > 0) {
      out.push({
        field,
        value: filterTypes.get(field) === 'boolean' ? condition.values[0] : condition.values,
      });
      return;
    }
    if (condition.text) {
      out.push({ field, value: condition.text });
      return;
    }
    const min = isBlank(condition.min) ? '' : String(condition.min);
    const max = isBlank(condition.max) ? '' : String(condition.max);
    if (!min && !max) return;
    out.push({ field, value: min === max || !max ? min || max : `${min}~${max}` });
  });
  return out;
}

/**
 * 命令里的 `value` → 单个字段的筛选条件，怎么解释看列的 `filterType`：
 * - `text`：包含；
 * - `date` / `number`：`起~止` 是区间，只给一个值就是等值；
 * - `boolean`：单个值，`true / false`（也认 `是 / 否`、`1 / 0`）；
 * - `enum`（或不认识类型）：逗号分隔多值，按等值匹配。
 */
function parseFilterCondition(value: string, type: UITableFilterType | undefined): FilterCondition {
  if (type === 'text') return { text: value };
  if (type === 'date' || type === 'number') {
    const [min, max] = value.split('~').map((part) => part.trim());
    return max && max !== min ? { min, max } : { min, max: min };
  }
  if (type === 'boolean') return { values: [value] };
  const values = value
    .split(/[,，、;；]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return { values: values.length > 0 ? values : [value] };
}

/** 条件 → 一句人话（回执用），说法与筛选面板上的条件标签保持一致 */
function describeValue(condition: FilterCondition, type?: UITableFilterType): string {
  if (type === 'boolean') {
    const value = normalizeBooleanFilterValue(condition.values?.[0]);
    if (value) return value === 'true' ? '是' : '否';
  }
  if (condition.values && condition.values.length > 0) return condition.values.join('、');
  if (condition.text) return `包含「${condition.text}」`;
  const min = isBlank(condition.min) ? '' : String(condition.min);
  const max = isBlank(condition.max) ? '' : String(condition.max);
  if (min && max && min !== max) return `${min} ~ ${max}`;
  return min || max;
}

/**
 * 空单元格判定：`null` / `undefined` / 空串。
 *
 * `0` 与 `false` 是真实值（阶段列就是 0/1），不能当空丢掉。
 */
function isBlankCell(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/** 列的显示格式化函数：与表格渲染共用同一份 fieldFormat，保证桥给的值 = 用户屏幕上的值 */
type CellFormatter = (record: Record<string, unknown>) => unknown;

/** 列上的 fieldFormat 可能是函数，也可能是 `{get, set}`（VTable FieldAssessor）；统一成函数 */
function toCellFormatter(fieldFormat: unknown): CellFormatter | null {
  if (typeof fieldFormat === 'function') return fieldFormat as CellFormatter;
  if (fieldFormat && typeof fieldFormat === 'object') {
    const get = (fieldFormat as { get?: unknown }).get;
    if (typeof get === 'function') return get as CellFormatter;
  }
  return null;
}

/**
 * 从归一化后的列定义收「字段 → 显示格式化函数」。
 *
 * 先 `normalizeColumns`：原始 `AppColumnDef` 会被 `buildColumns` 补上 dataType 推导的
 * fieldFormat（date → formatDate、int → 取整等），已转换过的列原样保留 —— 于是这里拿到的
 * 格式化函数与表格渲染用的是**同一份**。桥取数因此与界面显示一致：日期给本地 `YYYY-MM-DD`，
 * 而不是 Dayjs 序列化出的 `2026-11-06T16:00:00.000Z`（那会让模型把 11-07 误读成 11-06）。
 */
function collectFormatters(columns: ColumnSource, formatters: Map<string, CellFormatter>): void {
  const walk = (cols: unknown) => {
    if (!Array.isArray(cols)) return;
    for (const raw of cols) {
      if (!raw || typeof raw !== 'object') continue;
      const col = raw as {
        field?: unknown;
        fieldFormat?: unknown;
        columns?: unknown;
        children?: unknown;
      };
      const nested = Array.isArray(col.columns) ? col.columns : col.children;
      if (nested) {
        walk(nested);
        continue;
      }
      if (typeof col.field !== 'string' || !col.field || formatters.has(col.field)) continue;
      const formatter = toCellFormatter(col.fieldFormat);
      if (formatter) formatters.set(col.field, formatter);
    }
  };
  walk(columns);
}

/**
 * 原始值 → 显示值：有列格式化函数就用它（与界面一致），并把结果收敛成模型好用的标量。
 *
 * - boolean 列的 fieldFormat 返回 `{checked, disable, text}`：取文案，没文案取勾选态；
 * - 其它对象/数组（自定义渲染结构）不吐给模型，退回原始值；
 * - 格式化函数抛错（脏数据）也退回原始值 —— 别让一格坏数据使整次取数失败。
 */
function toDisplayValue(
  raw: unknown,
  record: Record<string, unknown>,
  formatter: CellFormatter | undefined,
): unknown {
  if (!formatter) return raw;
  let formatted: unknown;
  try {
    formatted = formatter(record);
  } catch {
    return raw;
  }
  if (formatted && typeof formatted === 'object') {
    const obj = formatted as { checked?: unknown; text?: unknown };
    if (typeof obj.text === 'string' && obj.text) return obj.text;
    if (typeof obj.checked === 'boolean') return obj.checked;
    return raw;
  }
  return formatted;
}

/**
 * 按列白名单裁剪一行，并做两件必然的收缩：
 *
 * - **空值不出现**：几十列里通常一半以上是空的，而键名往往比值贵（`"WaitCustStep": null`）。
 *   省略 = 没填，这条写在取数结果的 `note` 里，模型不会误读成 0。
 * - **长文本截断**：备注、款式描述这类自由文本能写几百字，完整值让模型用 `<name>.row` 取。
 *
 * 值先过列的显示格式化函数（`formatters`）：日期 → `YYYY-MM-DD`、tag → 文案、数字 → 显示精度，
 * 与用户屏幕一致；要原始值（编辑/核对）走 `<name>.row`。
 */
function toCells(
  record: Record<string, unknown>,
  fields: string[],
  maxChars: number,
  formatters: Map<string, CellFormatter>,
): Record<string, unknown> {
  const cells: Record<string, unknown> = {};
  fields.forEach((field) => {
    const raw = record[field];
    if (isBlankCell(raw)) return;
    const value = toDisplayValue(raw, record, formatters.get(field));
    if (isBlankCell(value)) return;
    cells[field] =
      typeof value === 'string' && value.length > maxChars
        ? `${value.slice(0, maxChars)}…`
        : value;
  });
  return cells;
}

/** 按列白名单裁剪一条记录（record 里可能有 Batchs 这类整棵子树，不能原样吐出去） */
function pickRecord(
  record: Record<string, unknown>,
  fields: string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  fields.forEach((field) => {
    picked[field] = record[field];
  });
  return picked;
}

/** `fields` 里表示「全部列」的写法（模型常按直觉传 * 或 all） */
function isAllColumnsToken(field: string): boolean {
  return field === '*' || field === 'all' || field === '全部';
}

export type TableBridgeOptions = {
  /**
   * 这张表的对象名，也是命令前缀：`order` → 取数 `order.page`、选中 `order.select`。
   *
   * **一页两表时必须给不同的名字**，否则命令 ID 撞在一起，模型分不清在读哪张表。
   * 单表页面不用管（默认 `data`，命令就是 `data.page`；容器里它仍是 `tables` 的一个元素）。
   */
  name?: string;
  /**
   * 表格的列定义。给**原始定义**（`AppColumnDef[]`）能多拿到类型与提示；
   * 给 `buildColumns()` 的产物（`ColumnsDefine`）也能用，只是类型信息会少一些。
   */
  columns: ColumnSource;
  /**
   * 取表格实例的取值函数 —— 桥在「被调用的那一刻」才读，所以表格重建、页面刷新都不用重新装配。
   * 传 `() => tableRef.current` 即可。
   *
   * 返回 null 表示**这张表此刻读不到**（标签页没切过去、折叠区没展开、组件已卸载）。
   * 桥会把它翻成快照里的 `readable: false`，并让 `<name>.page` 之类的命令给出可读的原因，
   * 而不是拿一个 0 行空表去骗模型。
   */
  readTable: () => TableReadApi | null;
  /**
   * 这张表**为什么读不到**（`readTable()` 返回 null 时才会被问）。
   *
   * 只有页面知道原因：是标签页没切过去、数据还在加载、还是没有权限。桥不猜，
   * 只负责把它原样交给模型 —— 一句「先用 xxx 切过去」比「表格还没建好」有用得多。
   * 返回 null/不填时用兜底文案。
   */
  unreadableReason?: () => string | null;
  /** 列上的业务提示（可选）：field → 说明。用于补 `hint` 字段里页面的私货 */
  columnHints?: Record<string, string>;
  /**
   * **默认投影列**：模型没传 `fields` 时只回这些列。
   *
   * 不给（或给的列全都不在这张表的列里）= 回全部列，保持老行为。
   * 主键不用写在这里：每行都带 `rowId`。
   * 存在的理由就是一条取数结果的体量 —— 52 列 × 20 行是整条链路里最贵的一帧，
   * 而绝大多数判断只看认单、状态、数量那几列。
   */
  keyFields?: string[];
  /** 单元格最长字符数（超出截断并加省略号），默认 120 */
  maxCellChars?: number;
  /**
   * 行主键字段名（默认 `ID`），与表格的 `rowKey` 属性保持一致。
   *
   * 会作为 这张表的 `rowKey` 告诉模型「rowId 的值来自哪个字段」—— 主键一般不显示在表格列里，
   * 所以这份信息在列目录里查不到。`<name>.row` 也用它反查整行。
   */
  rowKey?: string;
  /**
   * 选中行之后等页面把选中态落回 state（可选）。
   *
   * 表格那边的选中是**立刻**生效的（`selectRowsByKeys` 会写 ranges + cellPos），
   * 但页面工具栏的 disabled 通常读自己的 `activeRow` state，那要等下一次渲染。
   * 不等的话回执里的快照 `selection` 还是空的，模型会以为没选中、再点一次。
   *
   * 页面实现一般是「轮询自己的 activeRow 直到命中」（`waitForActiveRow`）。
   * 不填就表示页面不依赖回传的选中态，桥立刻回执。
   */
  waitSelected?: (rowId: string) => Promise<boolean>;
  /**
   * 这份数据的**加载时刻**（ms，`Date.now()`）：数据真正提交到表格之后写。
   *
   * 给了才参与数据新鲜度判定：`now - readLoadedAt() > freshForMs` 时，
   * `<name>.page` / `<name>.row` 读之前先 `await refresh()` 刷一次，快照里这张表带 `stale`。
   * 不给 = 不参与（行为和没有这个能力时完全一样，可以按页灰度接）。
   *
   * 记在哪都行，一般就是个 ref：`() => loadedAtRef.current`；请求失败不要更新它。
   */
  readLoadedAt?: () => number | undefined;
  /**
   * 重新取数：**重放当前查询条件**，数据真正提交到表格后再 resolve。
   *
   * 失败必须 reject（别 resolve 一个 `{ok: false}` —— 桥把 resolve 当「数据已落地」）。
   * 不填 = 只标 `stale`，不自动刷。
   */
  refresh?: () => Promise<unknown>;
  /** 允许的数据年龄（ms），默认 `DEFAULT_FRESH_MS`（60s）。数据变化快的表可以调小 */
  freshForMs?: number;
  /**
   * 此刻**能不能自动刷新**：返回原因字符串表示不能（页面正在编辑、表单有未保存改动…），
   * 返回 null 表示可以。不填 = 可以。
   *
   * 页面忙时不刷，但快照与读回执会带 `stale` + 这个原因，让模型知道该等用户操作。
   */
  refreshBlockedReason?: () => string | null;
};

export type TableBridge = {
  /** 这张表的对象名（命令前缀）；页面拼 `tables` 段或写 guide 时要用 */
  name: string;
  /**
   * 快照里这张表的那一段（`tables[]` 的一个元素）：**目录**（列 + 行数 + 排序 + 筛选 + 选中 +
   * 能不能读），不含数据行。
   *
   * `override.active` 给页面一个「换掉激活行」的口子：表格判定的激活行未必等于业务认可的
   * （点到底部统计行时，页面通常会把它当成「没有选中任何单据」）。不传就用表格自己的判定。
   * 无论哪来的，都按列白名单裁剪，并做同样的空值/长文本收缩。
   *
   * `override.selection` 同理，换掉「选中了什么」：表格里亮着的行未必等于业务认可的选中。
   * 不传就从表格的 `getSelection()` 派生（没有选中就省略这个字段）。
   *
   * `override.visible` 是多表 / 标签页页面才需要给的：用户此刻看不看得见这张表。
   * 不给 = 看得见（单表页面不必关心）。
   *
   * `override.unreadableReason` 用来表达「实例在、但读不到」（数据还在加载这类）：
   * 给了就按读不到处理，实例存不存在都不重要。
   */
  data: (override?: {
    active?: Record<string, unknown> | null;
    selection?: UISelection;
    visible?: boolean;
    unreadableReason?: string | null;
  }) => UIDataSummary;
  /** 取数、取整行、选中行三条命令；列上配了 `filterType` 时再加两条筛选命令。拼进页面的 actions */
  actions: () => UIAction[];
  /** 对应处理函数。拼进页面的 handlers */
  handlers: Record<string, UIBridgeHandler>;
};

/**
 * 装配表格的通用桥能力。
 *
 * 「读」有硬性要求（行号顺序必须等于用户屏幕），适合统一实现；
 * 「写」里**选中与筛选也与业务无关**（筛什么由列上的 `filterType` 决定、选中只是表格状态），
 * 所以一并接管 —— 页面配了 `filterType` 就自动拥有筛选读写，不用写一行筛选代码。
 * 剩下的命令按钮属于页面业务，仍在页面自己的 bridged.ts 里。
 */
export function createTableBridge(options: TableBridgeOptions): TableBridge {
  const name = options.name?.trim() || 'data';
  const rowKeyField = options.rowKey?.trim() || 'ID';
  const pageCmd = `${name}.page`;
  const rowCmd = `${name}.row`;
  const selectCmd = `${name}.select`;
  const filterCmd = `${name}.filter`;
  const clearFilterCmd = `${name}.filter.clear`;
  const optionsCmd = `${name}.filter.options`;
  /** 列字段 → 筛选控件类型（只有配了 `filterType` 的列才有）；同时标在列目录上 */
  const filterTypes = new Map<string, UITableFilterType>();
  /** 列字段 → 筛选面板里的行标签（只有配了 `filterTitle` 的列才有） */
  const filterTitles = new Map<string, string>();
  const columns = collectColumns(options.columns, filterTypes, filterTitles);
  /** 字段 → 显示格式化函数：取数时把原始值转成界面显示值（日期 YYYY-MM-DD、tag 文案等） */
  const formatters = new Map<string, CellFormatter>();
  collectFormatters(normalizeColumns(options.columns), formatters);
  const hints = options.columnHints ?? {};
  if (Object.keys(hints).length > 0) {
    columns.forEach((column) => {
      const hint = hints[column.field];
      // 追加而不是覆盖：列上可能已经有自动生成的命中口径（两列合并成区间筛选时）
      if (hint) column.hint = column.hint ? `${hint}；${column.hint}` : hint;
    });
  }
  /** 允许取的列（白名单）：record 里可能有 Batchs 这类整棵子树，不能原样吐出去 */
  const columnFields = columns.map((column) => column.field);
  /** 字段 → 列头文字（回执里说人话用；查询表单的字段可能不在列上，退回字段名） */
  const titleOf = (field: string): string =>
    columns.find((column) => column.field === field)?.title ?? field;
  /** 字段 → 筛选面板里的行标签（两列合成一个区间时是「起止日期」，比列头「开始日期」准确） */
  const filterTitleOf = (field: string): string => filterTitles.get(field) ?? titleOf(field);
  /**
   * 默认投影列：只认这张表真有的列，一个都不认时就退回全部列（别把取数取成空行）。
   * 主键不在这里补 —— 每行都带 `rowId`，再放一份同值的列是纯重复。
   */
  const keyFields = (options.keyFields ?? []).filter((field) => columnFields.includes(field));
  const defaultFields = keyFields.length > 0 ? keyFields : columnFields;
  const maxCellChars = options.maxCellChars ?? DEFAULT_CELL_CHARS;
  const freshForMs = options.freshForMs ?? DEFAULT_FRESH_MS;

  const readTable = (): TableReadApi | null => options.readTable();
  const displayInfo = () =>
    readTable()?.getDisplayInfo() ?? { rowCount: 0, sorts: [], grouped: false };
  const readLoadedAt = (): number | undefined => options.readLoadedAt?.();

  /** 快照里给模型的过期结论：是否过期 + 为什么自动刷不了（页面忙 / 没提供刷新） */
  const stalenessOf = (): Staleness => {
    if (!isStale(readLoadedAt(), Date.now(), freshForMs)) return { stale: false };
    const blocked = options.refreshBlockedReason?.() ?? null;
    if (blocked) return { stale: true, staleReason: blocked };
    if (!options.refresh) return { stale: true, staleReason: REFRESH_NO_HANDLER_REASON };
    return { stale: true };
  };

  /** 读命令的刷新结论：refreshed = 这次读之前真的刷成功过；stale = 读到的还是过期数据 */
  type RefreshOutcome = Staleness & { refreshed: boolean };

  const settleRefresh = (outcome: RefreshWait): RefreshOutcome => {
    if (outcome === 'timeout') {
      return { refreshed: false, stale: true, staleReason: REFRESH_TIMEOUT_REASON };
    }
    if (outcome === 'failed') {
      return { refreshed: false, stale: true, staleReason: REFRESH_FAILED_REASON };
    }
    // 页面说刷完了、数据时间却没往前走：别当成功（refresh 多半没覆盖到这份数据）
    if (isStale(readLoadedAt(), Date.now(), freshForMs)) {
      return { refreshed: false, stale: true, staleReason: REFRESH_UNSETTLED_REASON };
    }
    return { refreshed: true, stale: false };
  };

  /**
   * 读之前的新鲜度闸门：过期就等页面刷一次（有超时预算、并发共享、失败冷却）。
   *
   * 只给 `<name>.page` / `<name>.row` 用。**写命令不走这里**：写靠 rev + 目标指纹保证
   * 「写的还是模型看到的那条」—— 先刷新会让「第 3 行」悄悄换成另一个对象。
   */
  const refreshIfStale = async (ctx: UIBridgeExecContext): Promise<RefreshOutcome> => {
    const now = Date.now();
    const loadedAt = readLoadedAt();
    if (!isStale(loadedAt, now, freshForMs)) return { refreshed: false, stale: false };
    // 表此刻读不到（没挂载 / 页面说还在查询）：刷也没意义，让后面的 requireTable 报页面给的原因
    if (unreadableOf(null)) return { refreshed: false, stale: true };

    const blocked = options.refreshBlockedReason?.() ?? null;
    if (blocked) return { refreshed: false, stale: true, staleReason: blocked };
    const refresh = options.refresh;
    if (!refresh) return { refreshed: false, stale: true, staleReason: REFRESH_NO_HANDLER_REASON };

    /*
     * 运行态按 view + 表名放模块级：页面状态一变桥对象就重建，
     * 闭包里的 in-flight / 冷却会跟着丢（原因见 freshness.ts）。
     */
    const runtime = refreshRuntimeOf(ctx.view ?? '', name);
    const decision = decideRefresh({
      loadedAt,
      now,
      freshForMs,
      inFlight: runtime.inFlight !== undefined,
      lastAttemptAt: runtime.lastAttemptAt,
    });
    if (!decision.go) {
      if (decision.reason === 'in-flight' && runtime.inFlight) {
        return settleRefresh(await waitWithin(runtime.inFlight));
      }
      if (decision.reason === 'cooldown') {
        return { refreshed: false, stale: true, staleReason: REFRESH_COOLDOWN_REASON };
      }
      return { refreshed: false, stale: false };
    }

    runtime.lastAttemptAt = now;
    const pending = Promise.resolve().then(refresh);
    runtime.inFlight = pending;
    const clear = () => {
      if (runtime.inFlight === pending) runtime.inFlight = undefined;
    };
    void pending.then(clear, clear);
    const outcome = settleRefresh(await waitWithin(pending));
    // 冷却只用来挡住「刚失败过」的重复等待；刷成功了就清掉，否则 freshForMs < 冷却时会被误挡
    if (outcome.refreshed) runtime.lastAttemptAt = undefined;
    return outcome;
  };

  /** 把新鲜度结论并进读命令的 result（新鲜且没刷过就一个字都不多给） */
  const withFreshness = (
    result: Record<string, unknown>,
    outcome: RefreshOutcome,
  ): Record<string, unknown> => {
    if (outcome.refreshed) result.refreshed = true;
    if (outcome.stale) {
      result.stale = true;
      if (outcome.staleReason) result.staleReason = outcome.staleReason;
    }
    return result;
  };

  /**
   * 这张表此刻读不到的原因；能读返回 null。
   *
   * 两种都算读不到：实例不在（没挂载），以及实例在、但页面说「还在加载」。
   * 对模型是同一件事 —— 现在拿到的行数与排序都不作数。
   */
  const unreadableOf = (overrideReason: string | null | undefined): string | null => {
    if (overrideReason) return overrideReason;
    if (readTable() === null) return options.unreadableReason?.() ?? UNREADABLE_FALLBACK;
    return null;
  };

  /**
   * 这张表有没有筛选能力 —— **只看列定义里有没有 `filterType`**（静态判断）。
   *
   * 不看实例在不在：命令表进了结构指纹，按实例判断会让表在没挂载时少两条命令、
   * 挂上又多两条，切一次标签页就整页重发一次。列上配了 `filterType` 就是声明
   * 「这列参与筛选」，与 `FilterTable` 面板的字段来源是同一份定义。
   */
  const canFilter = filterTypes.size > 0;
  /** 有枚举列才提供「取候选值」入口：其它类型不需要（直接给值） */
  const hasEnumFilter = [...filterTypes.values()].includes('enum');

  /**
   * 这张表此刻的筛选条件（自动读 `FilterTable` 的面板条件，页面零代码）。
   *
   * 裸 `GridTable` 没有筛选面板，自然读不到 —— 返回空就是「没筛」。
   */
  const readFilters = (): UITableFilter[] => {
    const table = readTable();
    return table?.getFilters ? toTableFilters(table.getFilters(), filterTypes) : [];
  };

  /**
   * 改**一个字段**的筛选条件（`condition` 为 null 表示去掉它）。
   *
   * 直接写表格的筛选面板：非受控的 `FilterTable` 立刻生效；受控的页面在
   * `onFilterChange` 里写回自己的 state（受控组件的固有要求，桥不替它记）。
   * 只改这一个字段，其余条件原样保留 —— 与用户点面板的行为一致。
   */
  const setFilterField = async (
    field: string,
    condition: FilterCondition | null,
  ): Promise<void> => {
    const table = requireTable();
    if (!table.setFilters) {
      throw new Error(
        '这张表不支持程序化筛选：列上配了 filterType，但用的不是 FilterTable。' +
          '这种表只能由用户在界面上点筛选',
      );
    }
    const model: FilterModel = { ...(table.getFilters?.() ?? {}) };
    if (condition) model[field] = condition;
    else delete model[field];
    table.setFilters(model);
  };

  /** 清空筛选：给了字段就只清这一个，否则全部清掉 */
  const clearFilters = async (field?: string): Promise<void> => {
    const table = readTable();
    if (!table?.setFilters) return;
    if (!field) {
      table.setFilters({});
      return;
    }
    const model: FilterModel = { ...(table.getFilters?.() ?? {}) };
    if (field in model) {
      delete model[field];
      table.setFilters(model);
    }
  };

  /**
   * 从表格派生选中态。没有选中返回 undefined（快照里就省略这个字段）。
   *
   * 「选中的行集合」与「激活行」是两件事：Ctrl+A 会选中很多行但只有一个激活行。
   * `activeRowId` 放在这里（而不是表格段的另一个字段）：同一件事两处给，
   * 迟早出现「补丁里 activeRowId 变了、selection 还是旧的」。
   */
  const deriveSelection = (table: TableReadApi | null): UISelection | undefined => {
    const active = table?.getActiveRow();
    const rows = table?.getSelection()?.rows ?? [];
    const rowIds = rows.map((row) => toStringOrEmpty(row[rowKeyField])).filter(Boolean);
    const activeRowId = active?.record ? toStringOrEmpty(active.rowKey) || null : null;
    if (rowIds.length === 0 && !activeRowId) return undefined;
    return { count: rowIds.length, activeRowId, rowIds };
  };

  const data = (
    override?: {
      active?: Record<string, unknown> | null;
      selection?: UISelection;
      visible?: boolean;
      unreadableReason?: string | null;
    },
  ): UIDataSummary => {
    const info = displayInfo();
    const table = readTable();
    const tableActive = table?.getActiveRow();
    const summary: UIDataSummary = {
      name,
      rowKey: rowKeyField,
      total: info.rowCount,
      loaded: info.rowCount,
      columns,
      sorts: info.sorts,
      grouped: info.grouped,
      activeRowIndex: tableActive?.record ? tableActive.rowIndex : null,
    };
    /*
     * 读不到就如实说，别让「0 行」冒充「没有数据」。
     * 只有异常的那一档才出现在快照里（省略 = 能读 / 看得见），单表页面因此一个字都不用写。
     */
    const unreadable = unreadableOf(override?.unreadableReason);
    if (unreadable) {
      summary.readable = false;
      summary.readableReason = unreadable;
    }
    if (override?.visible === false) summary.visible = false;
    /*
     * 数据过期：读不到时不用标（`tot=0` 本来就是「不知道」，过期无从谈起）。
     * 时间算术在这里做，模型只拿结论（见 protocol/ui.ts 的 stale 注释）。
     */
    if (summary.readable !== false) {
      const staleness = stalenessOf();
      if (staleness.stale) {
        summary.stale = true;
        if (staleness.staleReason) summary.staleReason = staleness.staleReason;
      }
    }

    /*
     * 筛选：没筛就省略（省略 = 没筛，与「筛了个空条件」是两回事）。
     * 条件从哪来由 `readFilters` 决定（页面接管 / FilterTable 面板）。
     */
    const filters = readFilters();
    if (filters.length > 0) summary.filters = filters;

    /* 选中态：页面给了就用页面的（业务判定优先），否则按表格的选中派生 */
    const selection = override?.selection ?? deriveSelection(table);
    if (selection) summary.selection = selection;

    /*
     * 最后一行的性质要说清楚：统计行确实占一个行号（用户屏幕上看得见），
     * 但它是合计不是单据 —— 不说的话模型会把「共 3281 条」当成业务条数，多算一行。
     */
    const last = info.rowCount > 0 ? table?.getRowByIndex(info.rowCount - 1) : undefined;
    if (last?.isSummaryRow) summary.summaryRow = last.rowIndex;

    const hasOverride = override !== undefined && 'active' in override;
    const activeRecord = hasOverride ? override.active : tableActive?.record;
    if (activeRecord) {
      const picked = toCells(activeRecord, columnFields, maxCellChars, formatters);
      // 行标识统一叫 rowId（与 `<name>.page` 的行一致），后续命令直接拿去用
      if (tableActive?.record) picked.rowId = tableActive.rowKey;
      summary.active = picked;
    }
    return summary;
  };

  const actions = (): UIAction[] => [
    {
      /*
       * 数据不在快照里，所以「取数据」必须是一条显式命令：
       * 只发 data 目录而不发读取入口，模型就只能猜「用户说的第 5 条到底是哪一条」。
       */
      id: pageCmd,
      label: '按显示行号取数据',
      group: 'row',
      returns: 'result',
      params: [
        {
          name: 'offset',
          type: 'number',
          required: true,
          hint: '起始显示行号，0 = 用户屏幕第 1 行（用户说「第 5 条」就传 4）',
        },
        {
          name: 'limit',
          type: 'number',
          hint: `取多少行，默认 ${DEFAULT_LIMIT}，上限 ${MAX_LIMIT}；只要几条就传几行，别习惯性取满`,
        },
        {
          name: 'fields',
          type: 'text',
          hint:
            '只取这些列（逗号分隔，取值见该表列目录的 f 列）。不给 = 只回关键列；' +
            '要全部列传 "*"。每行都自带 rowId',
        },
      ],
    },
    {
      /*
       * 「按主键取完整一行」——与取数分开的理由：
       *
       * `<name>.page` 只回列目录里的字段（轻量扫描用），而编辑 / 核对往往要看表格**没显示**的
       * 字段（主键、批量明细、状态位、内部备注）。两者的返回体量差一个量级，
       * 合成一条命令只会让模型在「顺手多给点」和「别把上下文塞爆」之间反复试。
       *
       * 主键而不是行号：行号随排序失效，主键不会。
       */
      id: rowCmd,
      label: '按主键取完整一行',
      group: 'row',
      returns: 'result',
      params: [
        {
          name: 'rowId',
          type: 'text',
          required: true,
          hint: '行主键值（取该表 .page 返回的 rowId，主键字段见表的 rk）',
        },
        {
          name: 'fields',
          type: 'text',
          hint: '只取这些字段（逗号分隔）；不给 = 整行全部字段，含表格未显示的列（这条要全就给全，不裁剪）。值为原始值（未格式化，日期是 ISO 串）',
        },
      ],
    },
    {
      /*
       * 选中行也属于「表格的操作」，跟取数一样与业务无关：主键 → 显示行号的换算只有表格知道。
       * 绑在表名上是因为多表页面里「选中哪张表」必须明确，全局一个 selection.set 会有歧义。
       */
      id: selectCmd,
      label: '选中行',
      group: 'row',
      // 选中只改 selection 与激活行：桥比对结构指纹后自然只回补丁（重复选中同一行时连补丁都省了）
      params: [
        {
          name: 'rowIds',
          type: 'text',
          required: true,
          hint: '要选中的行 rowId，多个用逗号分隔',
        },
      ],
    },
    /*
     * 筛选——筛选能力是**静态**的（页面接管，或列上配了 filterType），与表格此刻在不在无关：
     * 命令表进了结构指纹，按实例判断会让表在没挂载时少两条命令、挂上又多两条，
     * 切一次标签页就整页重发一次。
     */
    ...(canFilter
      ? [
          {
            id: filterCmd,
            label: '设置本表筛选',
            group: 'filter' as const,
            params: [
              {
                name: 'field',
                type: 'text' as const,
                required: true,
                hint: '要筛的列字段名（见快照里这张表的 columns[].field）',
              },
              {
                name: 'value',
                type: 'text' as const,
                required: true,
                hint:
                  '筛选值：枚举多值用逗号分隔；date / number 区间写「起~止」（如 2026-01-01~2026-03-31）；' +
                  '其余按等值处理。传空串 = 去掉这个字段的条件',
              },
            ],
          },
          {
            id: clearFilterCmd,
            label: '清空本表筛选',
            group: 'filter' as const,
            params: [
              {
                name: 'field',
                type: 'text' as const,
                hint: '只清这个字段的条件；不给 = 清空本表全部筛选',
              },
            ],
          },
          /*
           * 候选值**不发快照、按需取**：枚举列动辄几十上百个取值，全量下发纯占上下文，
           * 而模型真正需要准确值时又要得到 —— 所以给一个显式入口，还能按 `match` 缩小。
           */
          ...(hasEnumFilter
            ? [
                {
                  id: optionsCmd,
                  label: '取可筛选项',
                  group: 'filter' as const,
                  returns: 'result' as const,
                  params: [
                    {
                      name: 'field',
                      type: 'text' as const,
                      required: true,
                      hint: '哪一列的候选值（`columns` 里 filter 为 enum 的列）',
                    },
                    {
                      name: 'match',
                      type: 'text' as const,
                      hint: '按子串过滤（不区分大小写）；值很多时用它缩小范围，一次最多回 100 个',
                    },
                  ],
                },
              ]
            : []),
        ]
      : []),
  ];

  /**
   * 取表格实例，读不到就抛**页面自己给的原因**。
   *
   * 别退回一句「表格还没建好」：多表页面里最常见的是「这张表在没激活的标签页里」，
   * 一句「先用 xxx 切过去」模型下一步就能做对，含糊的报错只会让它重试三次再放弃。
   */
  const requireTable = (): TableReadApi => {
    const table = readTable();
    if (!table) {
      throw new Error(unreadableOf(null) ?? UNREADABLE_FALLBACK);
    }
    return table;
  };

  const handlers: Record<string, UIBridgeHandler> = {
    [pageCmd]: async (params, ctx) => {
      // 过期就先等页面重查一次（写命令不走这条路，见 refreshIfStale 的说明）
      const freshness = await refreshIfStale(ctx);
      const table = requireTable();
      const info = table.getDisplayInfo();
      const total = info.rowCount;
      // 上界放到 total（而不是 total-1）：越界要**如实返回空**，模型才知道「没有第 101 行」，
      // 夹到 total-1 会凭空给它一行真实数据，反而像「第 101 行就是这条」
      const offset = clampInt(params.offset, 0, 0, Math.max(0, total));
      const limit = clampInt(params.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
      const requested = toFieldList(params.fields);
      // 「全部列」的显式写法先摘掉，否则它会被当成不存在的列拒掉
      const wantAll = requested?.some(isAllColumnsToken) ?? false;
      const wanted = requested ? requested.filter((field) => !isAllColumnsToken(field)) : null;
      // 主键永远合法（它一般不显示在表格里，但就是一个可取的字段）
      const unknown =
        wanted?.filter((field) => field !== rowKeyField && !columnFields.includes(field)) ?? [];
      if (unknown.length > 0) {
        throw new Error(
          `没有这些列：${unknown.join('、')}。可用的列见快照里这张表的 columns[].field`,
        );
      }
      /*
       * 给列的优先级：显式点名 > "*" = 全部列 > 默认关键列。
       * 每行的 rowId 自带，所以三种情况都不必再把主键列塞一遍（同值重复两遍）。
       */
      const fields =
        wanted && wanted.length > 0 ? wanted : wantAll ? columnFields : defaultFields;

      const rows: Array<Record<string, unknown>> = [];
      for (let index = offset; index < Math.min(offset + limit, total); index += 1) {
        const row = table.getRowByIndex(index);
        if (!row) continue;
        const record = row.record;
        // index 让模型能把结果对回「用户说的第几条」；rowId 是后续命令用的统一行标识，
        // 一个是桥给的名字、一个是业务字段名，值相同 —— 只留 rowId 这一个
        const picked: Record<string, unknown> = {
          index,
          rowId: row.rowKey,
          ...toCells(record, fields, maxCellChars, formatters),
        };
        if (row.isGroupRow) picked.isGroupRow = true;
        if (row.isSummaryRow) picked.isSummaryRow = true;
        rows.push(picked);
      }

      /*
       * 不回固定说明：显示值格式、空值省略、截断与 row/fields 用法是全局约定，
       * 已在 ui-operation 技能里写清；每条 page 都重复一遍纯属浪费 token。
       */
      return withFreshness(
        {
          name,
          offset,
          limit,
          total,
          count: rows.length,
          hasMore: offset + rows.length < total,
          sorts: info.sorts,
          /** 这次真给了哪些列：默认只有关键列，模型据此决定要不要再点几个列或传 "*" */
          fields,
          rows,
        },
        freshness,
      );
    },

    /*
     * 按主键取整行：**不做列白名单**（record 原样给，表格没显示的字段也在里面）。
     *
     * 传 `fields` 才裁剪；裁剪时不校验字段名 —— 完整记录里有什么字段模型事先并不知道，
     * 校验只会把它挡在门外。拼错的字段名会出现在返回的 `unknownFields` 里，让它自己发现。
     */
    [rowCmd]: async (params, ctx) => {
      const rowId = toStringOrEmpty(params.rowId).trim();
      if (!rowId) {
        throw new Error(
          `${rowCmd} 需要 rowId：从 ${pageCmd} 的 rows[].rowId 或 ${name} 段的 active.rowId 里取`,
        );
      }
      const freshness = await refreshIfStale(ctx);
      const table = requireTable();
      const row = table.getRowByKey(rowId);
      if (!row) {
        throw new Error(
          `没找到 ${rowKeyField}=${rowId} 的行：它可能已被筛掉、在收起的组里，或主键值写错。` +
          `先用 ${pageCmd} 按显示行号重新取一次`,
        );
      }
      const source = row.record;
      // 这条本来就是「要全就给全」，所以 fields 里的 "*" 直接当没传（它不是字段名）
      const wanted = (toFieldList(params.fields) ?? []).filter(
        (field) => !isAllColumnsToken(field),
      );
      const result: Record<string, unknown> = {
        rowId: row.rowKey,
        index: row.rowIndex,
      };
      if (wanted.length > 0) {
        // rowId 已经在结果顶层（就是 ${rowKeyField} 的值），record 里不再重复一遍主键
        result.record = pickRecord(source, wanted.filter((field) => field !== rowKeyField));
        const unknownFields = wanted.filter((field) => !(field in source));
        if (unknownFields.length > 0) result.unknownFields = unknownFields;
      } else {
        result.record = {...source};
      }
      if (row.isGroupRow) result.isGroupRow = true;
      if (row.isSummaryRow) result.isSummaryRow = true;
      return withFreshness(result, freshness);
    },

    /*
     * 选中行：整份替换（不是追加），与表格自身的选中语义一致。
     *
     * 有效性判断交给表格：`selectRowsByKeys` 返回**实际命中数**，不在当前显示里的 rowId
     * （被筛掉、被收起的组里、主键写错）会被忽略。桥只负责把「命中数 < 请求数」翻译成人话 ——
     * 页面不必再自己维护一份「可见行集合」，那份复算很容易和表格真实显示不一致。
     */
    [selectCmd]: async (params) => {
      const table = requireTable();
      const rowIds = toRowIdList(params.rowIds ?? params.rowId);
      if (rowIds.length === 0) {
        throw new Error(
          `${selectCmd} 需要 rowIds：从 ${pageCmd} 或 ${name} 段的 active.rowId 里取，多个用逗号分隔`,
        );
      }
      const selected = table.selectRowsByKeys(rowIds);
      if (selected === 0) {
        throw new Error(
          `rowId 都不在当前表格里（${rowIds.join('、')}）：可能被筛选掉了、在收起的组里，或主键写错。` +
          `先用 ${pageCmd} 重新取一次 rowId`,
        );
      }
      // 等页面把选中态落回 state：回执 patch 里的 enabled 清单才是按钮的真实可用状态
      const landed = options.waitSelected ? await options.waitSelected(rowIds[0]) : true;
      const parts = [`已选中 ${selected} 行（rowId：${rowIds.join('、')}）`];
      if (selected < rowIds.length) {
        parts.push(`其中 ${rowIds.length - selected} 行没选中（不在当前显示里，可能在收起的组里）`);
      }
      /*
       * 这一句只在「页面按钮还没解除禁用」时补，措辞刻意不说「稍后 observe 再确认」：
       *
       * 选中是否成功，上面的命中数已经回答了（表格里确实亮着）。observe 一次既改变不了
       * 按钮状态、又要重发一整页快照（预订单页 8–9 KB），还会让模型以为选中失败而去重试。
       * 真正要提醒的只有一件事：**接下来那条依赖选中的命令可能仍被拒**。
       */
      if (!landed) parts.push('（页面按钮尚未解除禁用；若下条命令被拒，再选中一次）');
      return parts.join('；');
    },

    /*
     * 设置本表的筛选条件（一个字段）。其余字段原样保留 —— 与筛选面板「改一个、别的还在」一致。
     *
     * 语义由 `applyFilters` 决定：页面接管时可能重新查库，全自动时只在前端隐藏行。
     * 所以回执文字里**不报行数**：行数的真实值由桥随后取的补丁给（那才是准的）。
     */
    ...(canFilter
      ? {
          [filterCmd]: async (params) => {
            const field = toStringOrEmpty(params.field).trim();
            if (!field) {
              throw new Error(`${filterCmd} 需要 field：列字段名见快照里这张表的 columns[].field`);
            }
            if (!columnFields.includes(field)) {
              throw new Error(`没有这一列：${field}。可筛的列见快照里这张表的 columns[].field`);
            }
            const value = toStringOrEmpty(params.value).trim();
            if (!value) {
              await setFilterField(field, null);
              return `已清空「${filterTitleOf(field)}」的筛选条件`;
            }
            const condition = parseFilterCondition(value, filterTypes.get(field));
            await setFilterField(field, condition);
            return `已把「${filterTitleOf(field)}」筛成 ${describeValue(condition, filterTypes.get(field))}`;
          },
          [clearFilterCmd]: async (params) => {
            const field = toStringOrEmpty(params.field).trim();
            if (!field) {
              if (readFilters().length === 0) return '本表本来就没有筛选条件';
              await clearFilters();
              return '已清空本表全部筛选条件';
            }
            if (!readFilters().some((item) => item.field === field)) {
              return `「${filterTitleOf(field)}」本来就没有筛选条件`;
            }
            await clearFilters(field);
            return `已清空「${filterTitleOf(field)}」的筛选条件`;
          },
          /*
           * 取某个枚举列的候选值（纯读）。
           *
           * 数据来自筛选面板内部那份「从 records 去重算出来」的清单（不是快照里的东西），
           * 所以它反映的是**当前这批数据里真实出现过的值** —— 比列定义的静态候选更准。
           */
          ...(hasEnumFilter
            ? {
                [optionsCmd]: (params) => {
                  const table = requireTable();
                  const field = toStringOrEmpty(params.field).trim();
                  if (!field) {
                    throw new Error(`${optionsCmd} 需要 field：见快照里这张表的 columns[].filter`);
                  }
                  const type = filterTypes.get(field);
                  if (type !== 'enum') {
                    throw new Error(
                      `「${field}」不是枚举列${type ? `（按 ${type} 筛）` : '（列上没有 filterType）'}：` +
                        `${optionsCmd} 只用于 enum，其它类型直接把值传给 ${filterCmd}`,
                    );
                  }
                  const all = table.getFilterOptions?.(field) ?? [];
                  const match = toStringOrEmpty(params.match).trim().toLowerCase();
                  const hit = match
                    ? all.filter((value) => String(value).toLowerCase().includes(match))
                    : all;
                  const values = hit.slice(0, MAX_OPTION_VALUES);
                  const result: Record<string, unknown> = {
                    field,
                    total: hit.length,
                    count: values.length,
                    values,
                  };
                  if (all.length === 0) {
                    result.note = '这一列当前没有可选值（这批数据里全是空的）';
                  } else if (hit.length > values.length) {
                    result.note = `共 ${hit.length} 个，只给前 ${MAX_OPTION_VALUES} 个：传 match 缩小范围`;
                  }
                  return result;
                },
              }
            : {}),
        }
      : {}),
  };

  return { name, data, actions, handlers };
}
