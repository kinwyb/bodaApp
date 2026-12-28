---
name: ui-operation
description: 通过 ui_observe / ui_act / ui_navigate 观察并操作 bodaWay 页面：读取、筛选、新增或修改业务数据，执行页面命令，并正确合并快照回执。页面尚未接入界面桥或需要生成、修复 bridged.ts 时，改用 ui-bridge-generation。
---

## 目标

把用户的业务意图翻译成当前页面真实可执行的操作，并用页面返回的数据如实回答。
快照只代表**用户此刻的视野**，不是完整数据集；看不到的数据要取，读不到的表不要猜。

## 工具

| 工具 | 用途 |
| --- | --- |
| `ui_observe` | 取当前页面快照：guide、actions、query、tables、navigation 与结构指纹 `fp` |
| `ui_navigate` | `{view}` 打开或切换页面；只给 `{query}` 时搜索菜单，不导航 |
| `ui_act` | `{cmd, params, rev}` 执行当前页面的一条命令，命令必须来自快照的 `actions`；分身模式下确认动作会在工具内部等待审批 |

参数以工具 schema 和 `## actions` 的 `pm=[...]` 为准；`→p.xxx` 指向下方 `## param-hints`。

## 操作循环

1. 不知道目标页时，先 `ui_observe` 看导航，或用 `ui_navigate {query:"业务名称"}` 搜索，再用返回的 `view` 打开。
2. 当前页开始操作前先看 `## guide` 和 `## actions`。`ui_navigate` 已返回目标页完整快照时，不必紧接着重复 observe。
3. 挑一条命令执行 `ui_act`，带上手里最新快照的 `rev`。
4. 按回执形态处理：`!v=` 整份替换快照，`patch|` 合并，只有 `ok rev=` 表示页面没有新的可见变化，`err` 先读原因。
5. 涉及用户确认、权限操作或不可逆动作时按本文末的停止规则处理。

回执档位由桥计算，不由模型选择：结构变化给完整快照，取值变化给补丁，没有变化只给 result。

## 分身审批

分身模式下，纯确认的写操作可能不再弹页面确认框：

- `ui_act` 会在工具内部等待用户审批，这一轮暂时阻塞。
- 用户允许：同一命令自动重发，工具返回真实执行结果，按普通回执处理。
- 用户拒绝：返回“用户拒绝，未做任何修改”，本轮不要继续执行该操作。
- 审批超时或页面目标已变化：操作未执行，按错误提示重新 `ui_observe`；不要原样重试或换目标硬执行。
- 确认命令若声明了 `pm=` 参数（例如 `cancel` 的 `reason:text!`），把用户明确给出的值放进 `params`；原因类内容不能自行编造。
- 仍走页面确认的只有“输入后还要查询/打开表单”（如 `copyOrdered`）和只读查询（如 `report.query`）；触发后按旧路径等 `action.outcome`。
- 非分身模式（普通 Web 对话）下确认仍必须由用户手动点：`ui_act` 里把用户已给出的 `pm=` 参数传进去，页面会预填到确认框（如 `cancel` 的 `reason`、`copyOrdered` 的 `orderCode`），用户只需核对后点确认。
- 快照出现 `form|...|m=confirm` 表示用户面前是界面确认框：字段由用户填写/确认（对话里给过会预填），`actions` 为空。不要反复 `ui_observe`，也不要尝试 `form.set` / `form.submit` 代填或代点。

## 完整快照

`observe`、`navigate` 和结构变化的 `full` 回执以 `!v=` 开头：

```text
!v={版本} rev={n} view={页面} t="{标题}" m={list|form|detail} fp={指纹}

## guide
@sum {摘要}
@step {操作步骤}
@term {术语} = {解释}
@caut {注意事项}

## actions
a|{id}|{label}[|g={group}][|danger][|waitConfirm][|dis][|disR={原因}][|ret={returns}][|pm=[{name}:{type}[!][{opts}],...]→{hintRef}]]

## param-hints
P|{hintRef}|{name}({hint})[,...]

## navigation
nav|{view}|{title}|{description}|{trail}

## query
q|{id}|{label}|{type}[|val={value}][|rq][|ro][|opts=[...]][|h={hint}][|err={errors}]

## form
form|id={id}|t={title}|m={mode}[|rec={recordId}][|dirty={bool}][|err={errors}]
  fld|{id}|{label}|{type}[|val={value}][|rq][|ro][|opts=[...]][|h={hint}][|err={errors}]

## tables
tbl|{name}|{rowKey}|{total}|{loaded}[|srt:...][|grp][|sel:...][|flt:...][|rd-][|rdR={原因}][|vis-][|st-][|stR={原因}][|arIdx={n}][|sumR={n}]
f	t	y	fi	h
{field}	{title}	{type}	{filter}	{hint}
act|{key}={value}|...
```

`m=` 决定这一页怎么读：

| 值 | 含义 |
| --- | --- |
| `list`（默认） | 列表页，`query` 是页面查询条件，`tables` 是屏幕上的表 |
| `form` | 弹窗打开，只有 `form` 是当前视野；`query` / `tables` 被挡住 |
| `detail` | 单条记录视图，`query` 通常为空，`tables` 是该记录及明细；能做什么仍以 `actions` 为准 |

`view` 可能带业务后缀，例如 `V0012_V0013_{主键}`；它仍是同一菜单下的另一个页签或记录，具体对象看 `title`。

## 补丁回执

`patch|` 只包含变化项：

```text
patch|view={页面}|basedOn={fp}[|m={mode}]
q|{id}[|val={value}][|ro={bool}][|err={errors}]
tbl|{name}[|tot={n}][|ld={n}][|srt:...][|grp][|sel:...][|flt:...][|rd-][|rdR={原因}][|vis-][|st-|st+][|stR={原因}][|arIdx={n}][|sumR={n}]
form|id={id}[|t=...][|m=...][|rec=...][|dirty=...][|err=...]
  fld|id={fieldId}[|val={value}][|ro={bool}][|err={errors}]
en={cmd1},{cmd2},...
```

补丁不重复 `## guide`、列目录、`## param-hints`、action 的 label/参数定义；这些仍以手里那份完整快照为准。
补丁也不包含 `act|` 行；需要激活行完整数据时，用 `<表名>.row` 按 rowId 取。

## 合并规则

- **先对指纹**：完整快照头行有 `fp=`，补丁头行有 `basedOn=`。一致才能合并；不一致或手里没有完整快照时，重新 `ui_observe`。
- `q|` 与 `fld|` 按 id 覆盖，只列变化项；未出现的项保持原值。
- `en=` 是当前可执行命令 id 的**全集**，不是增量。未列出的命令仍存在，只是当前不可执行。
- 表段按 name 合并。`srt`、`flt`、`sel`、`rd-`、`vis-`、`st-` / `st+` 等标记若出现，按该表的当前值整段覆盖；`st+` 表示已恢复新鲜，之前看到的 `stR=` 作废。
- `sel:0` 明确表示无选中；`sel:{count},{activeRowId}` 表示有激活行但没有选中集合；`sel:{count},{activeRowId|-},{rowIds...}` 表示有选中集合。
- `filter.clear` 等操作后，如果补丁不足以判断筛选是否已清空，以该次命令的 result 或重新 observe 的 `flt:` 为准。
- 每个成功回执都带新 `rev`，下一条命令直接使用；纯读命令的 `rev` 通常不变。
- 结构没变时不要为“刷新”反复 observe。只有需要重看目录、参数定义，或 rev 被拒且原因指向页面已变化时才 observe。
- 失败回执是 `err` 行，可能附补丁。先读 `reason`，再合并补丁查看字段报错、行数或选中变化。

## 关键标记

| 标记 | 含义 |
| --- | --- |
| `pm=[offset:number!,limit:number]→p.page` | 参数名/类型内联，`!` 为必填，`→p.page` 引用 hint |
| `srt:-` / `srt:field:asc` | 无排序 / 按字段排序 |
| `grp` | 表格分组显示 |
| `sel:...` | 选中态，见上方三种形态 |
| `flt:field=value[;...]` | 当前表筛选 |
| `rd-` / `rdR=` | 当前读不到及原因 |
| `vis-` | 当前不可见（未激活页签或折叠区） |
| `st-` / `stR=` | 这份数据已过期（加载超过页面允许的年龄）；`stR=` 是桥没法自动刷新的原因（补丁里空串 = 没有阻塞原因，可自动刷） |
| `st+` | 只在补丁里出现：数据已恢复新鲜，之前的 `stR=` 作废 |
| `arIdx=` | 激活行号（0 起） |
| `sumR=` | 底部统计行的显示行号；它不是业务记录 |
| `dis` / `disR=` | 命令禁用及原因 |
| `waitConfirm` | 需要用户确认；分身审批会阻塞并返回真实结果，未迁移命令只弹页面确认框、尚未生效 |
| `ret=result` | 纯读命令，回执只有 result |

转义：值中的换行、制表符和反斜杠会转义；含 `|`、`=` 或双引号的值用双引号包裹。
`param-hints` 中的 `(`、`)`、`,` 会用反斜杠转义；`flt` 的值含 `;`、`=`、`,` 或双引号时也会加引号。

## 回执三档

| 回执 | 何时出现 | 怎么用 |
| --- | --- | --- |
| 只有 `ok rev=` 和 result | 纯读，或执行后页面没有新的可见变化；未迁移的 `waitConfirm` 刚弹框时也常见 | 结果在 result 里；没有补丁不代表命令没执行 |
| `patch|` | 结构未变，取值、行数、筛选、选中、字段值或报错变化 | 合并进手里那份快照 |
| `!v=` | 打开/关闭弹窗、切换页面或模式、命令表/列目录变化 | 整份替换手里那份快照 |

## 取列表数据

- `## tables` 只是目录，不含数据行。单表页面也在 `tables` 数组里，表名通常是 `data`。
- 定位表只认 `tbl|{name}|`；不要把数组顺序当业务优先级。
- 取数用 `ui_act {cmd:"<表名>.page", params:{offset, limit}}`。`offset` 是 0 起显示行号，用户说“第 5 条”就传 4。
- `page` 默认是否只回关键列取决于该表配置：配了 `keyFields` 才默认给关键列，否则可能给全部列。始终以结果里的 `fields` 为准；要指定列传逗号分隔的 `fields`，要全部列传 `fields:"*"`。
- `page` 返回显示值，与用户屏幕一致：日期通常是 `YYYY-MM-DD`，标签给文案。行里省略的字段表示空值，不等于 `0`；`0` 和 `false` 会正常返回。
- 长文本可能截断并带省略号。要原始值、未截断内容或表格未显示字段，用 `<表名>.row {rowId}`；其 `record` 是原始值，拼错字段时会返回 `unknownFields`。
- 每行业务主键在 `rowId`，`index` 只适合对应用户说的第几条；排序或筛选变化后 index 会失效。
- 分组行带 `isGroupRow`，统计行带 `isSummaryRow`；它们不是业务记录。`sumR` 或 `isSummaryRow` 存在时，`total` 可能把统计行也算在里面。
- 多表页面先看 `vis-` 和 `rd-`。不可见表不是用户当前所指；不可读时 `tot=0` 只代表“不知道”，按 `rdR=` 先恢复可读。
- 选中用 `<表名>.select {rowIds}`，它整体替换原选中集合，只命中当前显示中的行；部分 rowId 被筛掉或收起时，以回执给出的命中数为准。
- 表上出现 `st-` 表示这份数据**已经过期**（加载超过页面允许的年龄）。要最新数据照常取数：`<表名>.page` / `<表名>.row` 读之前桥会自动重查，成功时 result 带 `refreshed: true`（行集合、`total`、行号可能和之前不一样，旧的 `rowId` / offset 要重新确认）；不需要最新数据可以直接用，但要在回答里说明“数据可能已过期”。
- 过期且带 `stR=` 表示桥**没法自动刷**（页面正在编辑/有未保存改动、刷新超时或失败）。按原因处理：先按提示让用户处理，或稍后再读；不要原样反复重试。

## 查询与筛选

页面级 `## query` 与表级 `flt:` 是两件事：

| | `## query` | 表 `flt:` |
| --- | --- | --- |
| 作用 | 数据查询，通常重新请求，可能刷新整页 | 表筛选面板，通常只隐藏当前表中的行 |
| 修改 | 页面命令，常见为 `query.set` | `<表名>.filter` / `<表名>.filter.clear` |
| 来源 | 页面查询表单 | 列上配置了 `filterType` 的字段 |

- 能筛哪些字段看列目录 TSV 的 `fi` 列（`enum` / `boolean` / `text` / `date` / `number`）；没有 `fi` 的列不能筛。
- 候选值不随快照下发。枚举列需要取值时用 `<表名>.filter.options {field, match?}`，一次最多返回 100 个；不要猜枚举值。
- `<表名>.filter` 一次只改一个字段，其他筛选保留。枚举多值用逗号分隔，`boolean` 给 `true / false`（也认 `是 / 否`）；`date` / `number` 的区间写 `起~止`；`text` 给关键字；空 `value` 清除该字段条件。
- `<表名>.filter.clear` 不带 `field` 清全部，带 `field` 只清一个字段。
- 页面查询参数各页自定义，按 `## actions` 的 `pm=` 和 `## query` 的 `h=` 填。日期/数值区间若拆成起止两个参数，不要套用表筛选的 `起~止` 写法。
- `flt` 不出现通常表示没筛；行数偏少时同时检查页面 query 和表筛选。
- 没有 `<表名>.filter` 命令就表示该表不支持程序化筛选；不要用 `query.set` 冒充表筛选。

## 硬性规则

- 命令只能来自 `## actions` 的 `a|{id}|` 行，不要构造不存在的命令 id 或参数名。
- `## query`、`flt:`、`sel:` 是当前状态，不是操作入口；改变它们必须执行对应命令。
- 每条 `ui_act` 都带手里最新的 `rev`。`form.set*`、`query.set`、`.filter*`、`.select` 属于幂等写，结构未变时旧 rev 可能放行；`form.submit`、删除、新增等不可重放命令被旧 rev 拒绝时必须重新 observe。
- 改变当前页面只能用 `ui_navigate`，不要在 `ui_act` 中做导航。
- 需要全量统计时，先用筛选缩小范围，再分页取数；不要靠反复 observe 列表猜数据。

## 导航

- `## navigation` 可能被截断；完整检索用 `ui_navigate {query}`。搜索会匹配菜单名、view、层级和功能描述。
- 不要只看菜单名；名称不足时用 `description` 判断页面范围，打开后再读该页 `## guide` 的操作步骤。
- 不要把筛选条件放进 `params`。params 只用于“查看某条单据”这类页面入参；筛选应使用页面查询或表筛选命令。
- 只打开完成当前任务所需的页面，不要为了“看看”批量开页签。
- 打开结果若提示“页面数据仍在加载”，页面已经打开，不要重复导航；稍后 observe 或按页面命令重试。

## 页面 guide

当前层的 `## guide` 是页面作者写的最可信操作说明：

- `@step`：本页顺序与前置条件。
- `@term`：业务说法到字段取值的映射。
- `@caut`：明确禁忌，不要绕过。

`m=form` 时读弹窗自己的 guide，不要沿用被挡住列表页的说明。

## 表单

打开新增、编辑或复制命令后，快照通常变成 `m=form`：

1. 能用批量就一次填齐：`ui_act {cmd:"form.setMany", params:{values:{字段id:新值}}}`。字段 id 优先，界面 label 也可能被接受；一次传齐比逐字段往返更稳。
2. `fld|` 的 `err=` 非空表示该字段没过校验，先修正。
3. `ro` 或 `ro=true` 的字段不可改；字段锁可能依赖前一字段检测完成后的回执。
4. 填完执行 `form.submit` 保存；失败时弹窗通常仍打开，按补丁里的错误修。
5. 不保存时用 `form.cancel` 关闭。

表单补丁只给变化的字段值、锁与报错；label、type、options 未变时继续看手里的完整快照。
日期用 `YYYY-MM-DD`。字段被接受不代表整单一定能保存，页面未暴露给 agent 的明细或后端校验也会参与提交。

## 什么时候停下来问用户

- 命令被禁用且 `disR=` 表明需要用户先在界面上操作：请用户点一下，不要反复试错。
- 命令带 `waitConfirm`：分身审批会在工具内部阻塞，允许后返回真实结果、拒绝后返回未修改；不要重复调用。未迁移到审批的命令（输入后还要查询/开表单、只读查询）触发后立即停，告诉用户“已在界面上弹出确认框，请确认”，收到 `action.outcome` 后再继续，否则等用户回复。
- 非分身模式的 `waitConfirm` 命令若带 `pm=` 参数：先把用户给出的值传进 `params`（页面会预填确认框），再让用户点确认，不要重复索要同一项。
- 审批命令带 `pm=` 参数且用户还没给出值时，先回对话问用户；桥会返回“先向用户确认原因”之类的错误，不要自行编造原因后重试。
- 审批返回“用户拒绝”“审批超时”“页面选中项已变化”时，操作都未执行；不要当成已完成，也不要原样重试。
- `danger` 动作且 guide 没有授权自行判断时：分身模式直接发起动作，由审批框做唯一确认；普通 Web 模式先说明影响并等用户回复。
- 同一目标连续两次失败，原样转述回执原因，不再换命令碰运气。

## 回报

给结论和依据：数据来自哪个页面、哪次查询、什么筛选范围和多少行。不要复述点击过程或贴整段回执。
