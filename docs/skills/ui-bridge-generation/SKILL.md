---
name: ui-bridge-generation
description: 为 bodaWay 页面生成、补全或审查 bridged.ts 界面桥。用户要求让 agent 观察或操作某页面，接入页面桥/弹窗桥，补 query、table、form、action、event、waitConfirm、ready，或排查桥已注册但导航、快照、命令、回执异常时使用。
---

# UI Bridge Generation

目标不是“让 `bridged.ts` 文件存在”，而是让 agent 能安全地看懂当前页面、读取真实数据、执行页面已有的全部能力，并得到可行动的回执。

## 开工前

1. 确认页面目录与 View，例如 `src/pages/views/V0189/V0279/V0280` -> `V0189_V0279_V0280`。页面从 props 拿到 `view` 后原样传给桥。
2. 先读现有 `index.tsx`、`columns.ts`、`command/`、`models/`，判断页面实际拥有哪些查询、表格、命令和弹窗。
3. 页面已存在就做增量，不重写；接口 DTO、字段名和权限沿用页面现状。
4. 只改页面私有目录。不要为了接桥擅自修改 `src/components/**` 或桥的公共实现。

按任务读取 references：

| 任务 | 必读 |
| --- | --- |
| 生成/补全页面级 `bridged.ts` | [references/page-bridge.md](references/page-bridge.md) |
| 表单弹窗使用 `useUIBridgeDialog`、`form.*`、明细批量写入 | [references/dialog-bridge.md](references/dialog-bridge.md) |
| 设计 actions、事件、`waitConfirm`、rev/full/patch/result | [references/events-and-receipts.md](references/events-and-receipts.md) |
| 交付前逐项核对 | [references/checklist.md](references/checklist.md) |
| 需要完整骨架 | [assets/page-bridged.template.ts](assets/page-bridged.template.ts)、[assets/dialog-bridge.template.ts](assets/dialog-bridge.template.ts) |

## 核心不变量

- **页面目录下的 `bridged.ts` 是接入标记**。没有它，页面不会进入 agent 导航；注册了 `useUIBridgeHost` 却漏文件时，开发期控制台会报错。
- **`bridged.ts` 只放常量与纯函数**。不导出组件，不调 React hook，不持有会过期的状态快照。
- **宿主存 getter**。页面传入 `read: () => context`，桥在被调用那一刻读取最新 state、ref、命令和表单。不要在创建 bridge 时把 state 拷成一份。
- **快照是目录，不是数据**。表格只给 `name/rowKey/columns/total/sorts/filters/selection`；行数据用 `<表名>.page` 或 `<表名>.row` 按需取。
- **动作只能有一个来源**。页面命令来自 `CommandItem`，表格命令来自 `createTableBridge`，字段命令来自 `createFormWriteActions`。不要另写一份平行命令表。
- **确认动作拆成“弹窗入口 + execute”**。`waitConfirm` 命令若要支持分身审批，`CommandItem` 必须同时提供 `execute()`（纯执行，不含弹窗）和 `describeApproval()`（从当前真实选中行/表单合成标题、摘要、target）；页面桥用 `approval(actionId, params)` 暴露它。分身模式下桥回 `pendingApproval`，用户允许后直接走 `execute`，不再弹页面框。需要输入内容（删除原因、订单号）的确认框不迁移；非分身模式下可经 `onClick(params)` 把 agent 传来的值预填进确认框，确认仍由用户手动点。
- **弹窗优先套通用桥**。普通单表单弹窗用 `createDialogFormBridge`，表格 / 明细弹窗用 `createDialogRowsBridge`；只有上传、穿梭框、逐行按钮等交互确实不匹配时，才在页面私有目录手写 `UIDialogHost`。
- **页面不处理协议细节**。rev、结构指纹、full/patch/result、事件抑制、弹窗覆盖都由公共桥处理。页面只描述当前视野和命令语义。
- **异步查询等新数据落地再回执**。`query.set` 的回执补丁从**表格**读行数，不是从接口返回值读；只 `setState` 就返回，会把上一次查询的行数当成新条件的结果。刷新期间表格必须 `readable:false`，不能让 `data.page` 读到旧行。
- **`guide.summary` 是菜单描述唯一来源**。`description.md` 由 `scripts/sync-menu-descriptions.mjs` 自动生成，不要手改。

## 工作流

### 1. 建模页面视野

列出 agent 此刻需要知道的东西：

- `guide.summary/steps/terms/cautions`：页面功能、硬顺序、业务术语、陷阱。
- `query`：改完会重新请求后端的页面级查询条件。
- `tables[]`：集合固定的所有表；单表也用数组。
- `actions`：用户能点的业务命令与通用读/筛选/选中命令。
- `events`：只声明真实用户交互需要主动通知 agent 的事件。

### 2. 生成页面桥

使用 `createTableBridge` 接管列目录、行号取数、主键取整行、选中、筛选和枚举候选值。页面只补：

- 业务 `query.set`；
- `CommandItem` 到 `UIAction` 的映射；
- 纯确认的 `waitConfirm` 命令提供 `execute` + `describeApproval`，并在宿主上暴露 `approval(actionId, params)`；有 `params` 改变目标时要按参数解析 target；
- 业务事件；
- 必要时给 `visible`、`readable`、`active`、`selection` 覆盖值；
- 数据新鲜度（可选）：给 `createTableBridge` 传 `readLoadedAt` + `refresh`（忙/脏时再给 `refreshBlockedReason`），
  读前会自动判断是否过期并重查 —— 详见 `references/page-bridge.md` 的「数据新鲜度」；
- 页面结构真正依赖异步数据时才给 `ready()`。

### 3. 接入页面

页面里保持三行式装配：

```tsx
const bridgeContext = useMemo<XxxBridgeContext>(() => ({view, ...latestStateAndReaders}), [deps]);
const bridge = useMemo(() => createXxxBridge(() => bridgeContext), [bridgeContext]);
useUIBridgeHost(view, bridge);
```

### 4. 接入弹窗

每个弹窗独立声明自己的字段、锁、命令、`detail.*` 与提交语义，并使用 `useUIBridgeDialog(view, host, open)` 仅在打开期间注册。不要在页面 `bridged.ts` 里转述弹窗。

优先使用全局通用弹窗桥（`@/pages/agent/ui-bridge`）：

- 普通表单：`createDialogFormBridge` —— 传字段表、当前值、写入函数、`submit/close`；
- 表格 / 明细：`createDialogRowsBridge` —— 传列目录、行读取/整份写回、`submit/close`；
- 通用桥已处理 `form.setMany / form.set / form.submit / form.cancel`、`items.get / items.set / items.update`、
  字段锁、回执与 read/action 标注。弹窗本身只写“字段 + 取值 + 提交”这一薄适配；
- 只有上传控件、穿梭框、逐行操作按钮等通用表单/表格模型表达不了的交互，才手写 `UIDialogHost`。

分身 read 模式下，弹窗写操作必须不可用：通用桥会把 `form.set* / form.submit / items.set / items.update`
标成 `effect: 'action'`，纯读的 `items.get` 标成 `effect: 'read'`；手写桥也要照这个口径标。

### 5. 校验

先运行结构审计：

```bash
node <skill目录>/scripts/audit_bridge.mjs V0189_V0279_V0280
```

再运行项目检查：

```bash
npm run menu:descriptions
npx tsc -b
npx oxlint <本次修改文件>
```

最后按 [references/checklist.md](references/checklist.md) 做语义检查。静态审计通过不代表业务语义正确。

## 常见失败

- 页面注册了桥，但没有 `bridged.ts`，所以导航不可见。
- 快照塞了数据行，或拿页面 `dataSource` 当显示行，导致“第 N 条”与用户屏幕不一致。
- 页面复制了一份 `columns` 或 `CommandItem`，界面改了而桥没改。
- **`query.set` 只 setState 就返回，不等待请求落地**。回执补丁读的是表格当前行，不是这次请求的返回值：典型现象是回执写 `total=100`，用户界面按新条件已经是空表，模型随后 `data.page` 只取到 0 行。正确做法是让 `applyQuery` 的 Promise 在**新条件的数据提交到表格后**再 resolve；刷新期间把表格标成 `readable:false`，`data.page` 宁可说「正在查询」也不要读上一批行。
- `ready()` 等首屏接口，导航被慢接口拖到超时。列表快照不需要等数据行。
- 删除/发布只弹确认框，却把回执写成“已完成”。
- 分身审批通过后仍调 `onClick`，用户被要求确认两次。
- 审批摘要写死或由模型生成，没有绑定当前选中行；审批期间换了行，仍对新目标执行。
- 把需要填删除原因/订单号的弹窗也改成审批，审批框无法收集输入。
- 表单逐字段写 16 次，而不是 `form.setMany` 一次写入。
- 明明能用通用弹窗桥，却在每个弹窗里重抄一份 `form.setMany / form.submit / items.*` 与回执。
- 弹窗字段表与 JSX/锁规则各维护一份，界面锁了但 agent 仍能写。
- 事件在 `ui_act` 回调或渲染期间自动触发，而不是只在真实用户交互中触发。
