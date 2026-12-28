# 命令、事件与回执

## Action 设计

`UIAction` 是模型唯一允许执行的入口：

- `id`：稳定且与 handler 完全一致。
- `label`：用户能看懂的动作名。
- `group`：`toolbar | filter | form | row`。
- `danger`：不可逆或高影响动作。
- `disabled/disabledReason`：禁用时写清“为什么 + 下一步该怎么做”。
- `waitConfirm`：需要用户确认的写动作必须标。纯确认命令同时提供 `execute` + `describeApproval`；需要输入内容的弹窗只保留页面确认。
- `params`：每个参数的 name/type/required/hint 要能让模型一次填对。
- `returns`：正常省略；纯读命令可显式 `result` 省掉等待和 diff。

模型能做的事必须出现在 actions 中。只在快照里给 selection/filter/query 的当前值，不提供修改命令，模型就无法操作它们。

## 确认动作的两条路径

### 真人点击（旧路径）

删除、发布、复制等“先弹确认框”的命令：

1. action 标 `waitConfirm: true`；
2. handler 只触发界面动作；命令声明了 `params` 时，把 `ui_act.params` 经 `runCommandItem` 传给
   `onClick(params)`，确认框据此预填用户已在对话里给过的值（确认仍由用户手动点）；
3. 回执明确“已触发、尚未生效，等用户确认”；
4. 用户最终确认/取消/失败通过 `action.outcome` 立即事件上报；
5. 不要重复执行，也不要假装动作已经完成。

### 分身审批（新路径）

纯确认命令（不收集输入）额外提供：

- `CommandItem.execute()`：纯执行，失败 throw 可读原因；
- `CommandItem.describeApproval()`：从当前真实选中行/表单合成 `{title, summary, danger, target}`；
- `UIBridgeHost.approval(actionId, params)`：按动作与参数返回上面的描述。

分身模式下，桥不再调 `onClick`，而是回 `pendingApproval`；后端发 approval 并阻塞本轮。用户允许后带 `confirmToken` 重发，桥校验 `rev/params/target` 未变才调 `execute`；拒绝则回“用户拒绝，未做任何修改”。

这条路径的终态由 `ui_act` 的返回值直接交给模型，**不需要也不应该**再发 `action.outcome`。审批期间用户改了选中行会令牌作废，不要对新目标执行。

### 怎么选

- 纯确认（删除、发布、恢复）：迁移到分身审批。
- 需要填原因、订单号等输入：保留页面确认框，不要提供 `describeApproval`。
- 只读查询确认（如 `report.query`）：保留旧路径，用 `waitConfirm + autoFollow`。

## 页面事件

事件只用于真实用户交互主动通知 agent，不是可执行命令：

```ts
events: [{
    id: 'selection.change',
    label: '选中变化',
    mergeBy: ['table'],
    payload: [{name: 'table', type: 'text', required: true}, {name: 'rowId', type: 'text'}],
}]
```

在真实点击/选择回调里调用 `emitActiveUIEvent(...)`。不要在渲染、`ui_act` handler 或快照生成时上报。

事件声明按「当前弹窗优先、页面兜底」查找：确认框（`registerConfirmDialog` / `withConfirmDialogBridge`）
只提供快照，不声明事件，不能因为它打开了就查不到页面声明的 `action.outcome`。

普通事件使用 `delivery: 'batch'` 默认值，按 `mergeBy` 合并；确认框终态使用：

```ts
{
    id: 'action.outcome',
    delivery: 'immediate',
    waitConfirmFor: ['delete', 'publish'],
    payload: [
        {name: 'actionId', type: 'text', required: true},
        {name: 'outcome', type: 'text', required: true},
    ],
}
```

`delivery: 'immediate'` 必须配 `waitConfirmFor`，否则公共桥拒绝发送。

`immediate` 表示确认 / 取消终态立即单条发送，不参与普通事件缓冲（不等阈值）；命中
`waitConfirmFor` 的 waitConfirm 上下文时顺手认领它，声明了 `autoFollow` 的上下文即使界面联动关闭也发这一条。

已迁移到分身审批的命令不需要 `action.outcome`；它继续服务真人点击与旧 `waitConfirm` 路径。

## Rev 与回执档位

页面不要自己决定 full/patch/result。

- `result`：纯读，不改状态。
- `patch`：结构不变，只变了取值、行数、选中、筛选、字段值、错误。
- `full`：结构变了，例如打开/关闭弹窗、换模式、列目录或 action 表变化。

旧 rev 的规则：

- 纯读直接放行；
- 幂等写（`form.set*`、`query.set`、`<table>.filter*`、`<table>.select`）在结构与写目标未变时放行；
- submit/delete/新增等不可重放命令必须重新 observe；
- 页面自定义的幂等命令命名要遵守公共桥的识别规则，否则会被误判。

## 查询与筛选

| | 页面 `query` | 表格 `filters` |
| --- | --- | --- |
| 作用 | 重新请求后端数据 | 纯前端隐藏当前行 |
| 命令 | 通常 `query.set` | `<表名>.filter` |
| 来源 | 页面查询表单 | 列上的 `filterType` |
| 回执 | 等请求落地 | 由表格桥同步 |

两者都会影响 `total`。guide 要提醒模型同时检查。

### 查询回执的时序

`query.set` 的回执补丁是从**表格**生成，不是从接口返回值生成。页面如果只做
`setQuery(next); setPage(1); return;`，补丁发出去时新请求还没回来，`total` 仍是上一次查询的行数。

典型错位：

1. 回执：`已重新查询` + `tot=100`；
2. 用户屏幕：新条件已经是空表；
3. 模型下一步 `data.page`：0 行。

这不是缓存，是查询请求与回执快照抢跑。页面必须：

- `applyQuery` 的 Promise 等新数据提交到表格后再 resolve；
- 失败/超时/被下一次查询取代也 resolve，回执说明「未落地」；
- 刷新期间 `readTable` 返回 null 或在快照里标 `readable:false`，让 `data.page` 明确拒绝读旧行；
- `query.set` 回执最好带上落地后的真实行数，例如「已重新查询，当前共 0 条」。

## 错误与回执文案

错误是给模型执行下一步看的信息，不是日志：

- 缺参数：告诉它从哪里取，例如 `rowId` 来自 `data.page`。
- 行不存在：说明可能被筛选、收起或主键错，并给出下一步。
- 字段锁住：说明哪个字段能解锁，或请用户手动设置。
- 保存失败：保留后端原话和具体行/字段/格子的校验原因。
- 不可重放动作被旧 rev 拒绝：明确要求重新 `ui_observe`。

不要只回“失败”“不可用”“操作错误”。
