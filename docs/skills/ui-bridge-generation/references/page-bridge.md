# 页面级界面桥

## 文件职责

```text
<页面目录>/
  index.tsx      页面状态、布局、ref、useUIBridgeHost(view, bridge)
  columns.ts     页面与桥共用的列定义
  command/       CommandItem 来源
  bridged.ts     guide + 快照形状 + handlers，纯函数与常量
  description.md 由 guide.summary 自动生成，不手改
```

`bridged.ts` 不导出组件，不调 hook，不 import React。

## 最小页面桥

```ts
export type XxxBridgeContext = {
    view: string;
    query: XxxQuery;
    applyQuery: (next: XxxQuery) => Promise<void>;
    readTable: () => FilterTableApi | null;
};

export function createXxxBridge(read: () => XxxBridgeContext): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: COLUMNS,
        rowKey: 'ID',
        readTable: () => read().readTable(),
        keyFields: ['OrderCode', 'Qty', 'WorkPlace'],
        columnHints: {WorkPlace: '可选值：越南工厂 / 义乌工厂'},
    });

    return {
        snapshot: () => ({
            view: read().view,
            title: '一级菜单 > 二级菜单',
            mode: 'list',
            guide: GUIDE,
            actions: [...tableBridge.actions(), querySetAction()],
            query: currentQuery(read().query),
            tables: [tableBridge.data()],
        }),
        handlers: {
            ...tableBridge.handlers,
            'query.set': applyQueryAndWait,
        },
    };
}
```

页面只把状态与能力交给 context；快照、动作和回执结构留在 `bridged.ts`。

## Guide

`guide.summary` 一句话说清页面功能。它同时生成菜单 `description.md`。

- `summary`：这个菜单能做什么。
- `steps`：页面特有的操作顺序、前置条件、跨表关系。
- `terms`：用户业务词 -> 字段、枚举值或派生列。
- `cautions`：不可逆动作、分组/统计行、查询和筛选的区别、容易误判的空数据。

不要写动作清单，动作已经在 `actions` 里；不要从页面行数据拼 guide，那是不可信内容。

## 表格桥

`createTableBridge` 自动提供：

| 命令 | 语义 |
| --- | --- |
| `<name>.page` | 按显示行号取数，offset 0 等于用户屏幕第一行 |
| `<name>.row` | 按业务主键取完整记录，包含表格未显示字段 |
| `<name>.select` | 按当前显示中的 rowId 选中行 |
| `<name>.filter` | 列上配置 `filterType` 后自动提供 |
| `<name>.filter.clear` | 清空一个或全部筛选 |
| `<name>.filter.options` | enum 列按需取候选值，支持 `match` |

关键配置：

- `columns`：必须与页面共用同一份定义。
- `rowKey`：业务主键，不能拿行号代替。
- `readTable`：传 `() => tableRef.current`。
- `keyFields`：默认投影列，只放辨认、状态、数量等常用字段。
- `columnHints`：字段业务含义、枚举值、单位、格式。
- `waitSelected`：页面按钮的 disabled 依赖 React state 时，等选中落地再回执。
- `unreadableReason`：表在未激活标签页/加载中时说明为什么读不到。
- `readLoadedAt`：数据加载时刻（`() => loadedAtRef.current`，在数据真正提交到表格之后写 `Date.now()`；失败不更新）。
- `refresh`：重放当前 query、数据落地后 resolve 的刷新函数；失败要 reject。
- `freshForMs`：允许的数据年龄，默认 60s。
- `refreshBlockedReason`：页面忙/脏（编辑中、弹窗未提交）时返回不能刷新的原因，`null` = 可以刷。

一页多表时给每张表不同 `name`。所有表的目录都常驻 `tables[]`，切换标签页只改变 `visible/readable`，不要换成另一份宿主。

### 数据新鲜度

给了 `readLoadedAt` + `refresh` 的表，桥会自动做「读前刷新」：

- 快照里给模型 `stale` / `staleReason`（**只给结论，不给时间戳** —— 模型没有时钟；
  判定是 `now - loadedAt > freshForMs`，时间算术在桥里）。
- `<name>.page` / `<name>.row` 读之前若已过期且页面不忙，先 `await refresh()`，成功时
  result 带 `refreshed: true`；页面忙、超时（4s）、失败（冷却 10s）时带 `stale` + `staleReason`。
- **写命令一律不刷**：写靠 rev + 目标指纹保证写的是模型看到的那条。
  读时刷新可能让行号、`total`、选中变化，所以 `refreshed: true` 就是在提醒模型重新确认。

两个页面侧要点：`refresh` 必须 resolve 在**新数据提交到表格之后**（和 `applyQuery` 同一个约定），
失败要 reject（别 resolve 一个 `{ok: false}`）；`readLoadedAt` 只在成功落地后更新。
页面用 `data({unreadableReason})` 表达「正在加载」时，记得把同样的条件写进 `refreshBlockedReason`，
避免读前刷新撞上正在飞的查询。

## Query

`query` 是改完会重新请求后端的条件，命令通常叫 `query.set`。

- 快照里的 `UIField[]` 与 action 参数从同一份描述派生。
- handler 只接受已知字段，对枚举、日期、区间做收敛和兜底。
- **必须等新条件的数据真正提交到表格再 resolve**。回执补丁读的是表格当前行，不是 `applyQuery` 的返回值；只 `setState` 就返回，补丁里的 `total` 仍是上一次查询的行数。典型现象：回执写 `total=100`，用户界面按新条件已经是空表，模型随后 `data.page` 只取到 0 行。
- 失败、超时、被下一次查询取代也要 resolve；不能让 `ui_act` 永久挂起，也不能让旧请求兑现新查询的等待者。
- 后端分页页面要把查询条件重置到第 1 页，并把匹配总数写进回执。

正确的最小结构：

```ts
// 页面：applyQuery 返回的 Promise 等这次查询的新数据提交到表格后再兑现
const [loadOutcome, setLoadOutcome] = useState<{key: string; ok: boolean} | null>(null);
const pendingQueryRef = useRef<{key: string; resolve: (ok: boolean) => void} | null>(null);

useEffect(() => {
    if (!loadOutcome) return;
    const pending = pendingQueryRef.current;
    if (!pending || pending.key !== loadOutcome.key) return;
    pendingQueryRef.current = null;
    pending.resolve(loadOutcome.ok);
}, [loadOutcome]);

const applyQuery = (next: XxxQuery) => new Promise<boolean>((resolve) => {
    const key = stableStringify(next);
    pendingQueryRef.current = {key, resolve};
    setQuery(next);
    setPage(1);
});

// loadData：新数据已 setRows / setTotal 的那次 render 提交后，才能兑现
setLoadOutcome({key: stableStringify(query), ok: true});
```

刷新期间表格还是上一批行，桥必须把它标成读不到：

```ts
const tableBridge = createTableBridge({
    columns: COLUMNS,
    rowKey: 'ID',
    readTable: () => (read().loading ? null : read().readTable()),
    unreadableReason: () => (read().loading ? '列表正在重新查询，稍等片刻再取数' : '列表还没有挂载'),
});
```

这样 `query.set` 的回执会写「已重新查询，当前共 N 条」，`data.page` 拿到的是同一批新数据；
刷新中调用 `data.page` 会明确回「正在重新查询」，而不是拿旧行冒充新结果。

表内 `filterType` 不是 query。前者只隐藏当前数据，后者重新请求。

日期列配了列上的 `filterRangeEnd`（如 `开始日期 → EndDate`）时，两列合成一条区间筛选：
`filter` 只标在开始列上，`filter.options` 与 `<name>.filter` 都按开始列字段名操作，
命中口径（默认「与开始~结束日期有交集」）自动写进该列的 `hint`；页面传了自定义
`filterMatch` 函数时必须自己写 `filterHit`，否则 `hint` 只能标成「自定义口径」。

## 业务命令

从页面的 `CommandItem` 映射，不复制按钮逻辑：

```ts
actions: ctx.commands.map((item) => ({
    id: item.key,
    label: item.label,
    group: 'toolbar',
    danger: item.danger,
    waitConfirm: item.waitConfirm,
    params: item.params,
    disabled: item.disabled,
    disabledReason: item.disabled ? '需要先选中一行：用 data.select 传 rowId' : undefined,
}))
```

handler 执行时重新从 `read()` 取最新 command，不要使用创建桥时闭包里的旧 disabled/onClick。

### 确认动作：弹窗 vs 分身审批

纯确认命令（只问“是否删除/发布”，不收集输入）拆成“弹窗入口 + 纯执行”：

```ts
// command/delete.tsx
return {
    key: 'delete',
    waitConfirm: true,
    onClick: () => modal.confirm({
        title: '确认删除？',
        onOk: () => execute().catch(() => {}), // 真人路径：失败关框，原因交给 message
    }),
    execute, // 纯执行：校验 + 调接口；失败必须 throw 可读原因
    describeApproval: () => {
        const target = targetOf();
        if (!target) return null;
        return {
            title: '确认删除？',
            summary: `删除 ${target.label}，删除后不可恢复。`,
            danger: true,
            target: {rowId: target.id, 单号: target.code},
        };
    },
};

// bridged.ts
return {
    snapshot,
    handlers,
    approval: (actionId, params) => approvalForCommand(read().commands, actionId, params),
};
```

- `describeApproval` 必须从当前真实选中行/表单取值，不能写死，也不能让模型生成；返回 `null` 表示这次不迁移，桥继续走页面确认框。
- 有 `params` 会改变目标时，`approval` 自己按参数解析 target，不能只看当前激活行。
- 需要用户输入（删除原因、订单号）的确认框继续只用 `waitConfirm + onClick`，不要提供 `describeApproval`。
  非分身模式下桥会把 `ui_act.params` 交给 `onClick(params)`：页面可把它预填进确认框
  （`defaultValue` + `registerConfirmDialog` 的 `fields[].value`），但确认仍必须由用户手动点。
- 只读查询确认（如 `report.query`）保持旧路径，用 `waitConfirm + autoFollow` 上报终态。

分身模式下，首次 `ui_act` 回 `pendingApproval`；用户允许后后端带 `confirmToken` 重发，桥校验 `rev/params/target` 未变才调 `execute`，拒绝则不执行。页面不要用 `action.outcome` 伪造审批结果。

## Ready

- 单表/列表页通常不声明 `ready`，挂载即用；数据行按需取。
- 只有快照结构依赖异步数据时才声明，例如编辑弹窗必须先把单据拉回来，字段表才是真的。
- `ready` 返回 false 会让 `ui_navigate` 轮询，最长 5 秒。不要把首屏列表请求塞进去。

## 页面注册

```tsx
const bridgeContext = useMemo<XxxBridgeContext>(
    () => ({view, query, applyQuery, readTable: () => tableRef.current}),
    [view, query, applyQuery],
);
const bridge = useMemo(() => createXxxBridge(() => bridgeContext), [bridgeContext]);
useUIBridgeHost(view, bridge);
```

不要手拼 View；页面 props 的 `view` 就是菜单 View。
