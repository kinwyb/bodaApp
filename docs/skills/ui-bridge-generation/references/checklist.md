# 界面桥交付检查

## 接入

- [ ] 页面目录有 `bridged.ts`，文件只含常量与纯函数，不 import React、不调 hook。
- [ ] `index.tsx` 用页面 props 的 `view` 调 `useUIBridgeHost(view, bridge)`。
- [ ] context 通过 `read: () => context` 提供最新状态，不复制过期的 state。
- [ ] `guide.summary` 非空；`steps/terms/cautions` 覆盖真实业务难点。
- [ ] `description.md` 已由脚本生成，且与 summary 一致。

## 页面快照

- [ ] 快照只给目录，不塞整表数据行。
- [ ] 单表也在 `tables[]` 中；多表 name 唯一。
- [ ] 页面级查询在 `query`，表内筛选留给 `filterType`。
- [ ] 异步标签页/折叠区正确表达 `visible` 与 `readable`。
- [ ] 分组统计行、服务端分页总数、当前页行数没有被混淆。
- [ ] 没有为了列表首屏接口阻塞 `ready()`。

## 表格

- [ ] `columns` 与页面共用同一份定义。
- [ ] `rowKey` 是业务主键。
- [ ] `keyFields` 是合理的默认投影，没有把几十个细节列全量塞入。
- [ ] 关键字段有 `columnHints`。
- [ ] 依赖选中态的业务按钮配置了 `waitSelected` 或等价等待。
- [ ] enum 过滤依赖 `.filter.options`，不把候选值塞进快照。
- [ ] 接了数据新鲜度：`readLoadedAt` 在数据落地后写、失败不更新；`refresh` 重放当前 query，落地后 resolve、失败 reject；忙/脏时 `refreshBlockedReason` 给原因。

## 命令

- [ ] 业务命令来自 `CommandItem`，没有复制按钮逻辑。
- [ ] actions 与 handlers 的 id 一一对应。
- [ ] disabled 时有模型可读的 disabledReason。
- [ ] 纯确认的 waitConfirm 命令提供 `execute` 与 `describeApproval`，宿主暴露 `approval(actionId, params)`。
- [ ] 审批摘要来自当前真实选中行/表单；审批期间目标变化会让令牌作废。
- [ ] 分身审批通过后直接走 `execute`，不再弹页面确认框。
- [ ] 需要填原因/订单号的确认框和只读查询确认没有被误迁移；非分身模式下用 `onClick(params)` 预填输入（确认仍由用户手动点）。
- [ ] 未迁移的 waitConfirm 命令仍只触发确认框，回执不说“已完成”。
- [ ] 纯读命令按需标 `returns: 'result'`，其它命令没有乱写档位。
- [ ] handler 执行时从 getter 取最新 command/state。
- [ ] `query.set` 等新条件的数据提交到表格后再 resolve；失败/超时/被新查询取代也放行。
- [ ] 刷新期间表格标为 `readable:false` 或 `readTable` 返回 null，`data.page` 不会读到上一批旧行。
- [ ] `query.set` 回执带落地后的真实行数（如「已重新查询，当前共 0 条」），不是「请求已发出」。

## 弹窗

- [ ] 普通表单弹窗优先用 `createDialogFormBridge`，表格/明细弹窗优先用 `createDialogRowsBridge`；只有交互不匹配才手写。
- [ ] 手写 / 通用弹窗桥都正确标注 read/action：写字段、提交、明细写入是 `action`，纯读才是 `read`。
- [ ] 弹窗桥是独立的 `*Bridge.ts`，没有误命名成 `bridged.ts`。
- [ ] 仅在 `open=true` 时 `useUIBridgeDialog`。
- [ ] 字段表、取值、锁、错误都来自弹窗真实状态。
- [ ] 使用 `form.setMany` 批量写入，不逐字段调用。
- [ ] 检测/查人/带出关联字段使用 `sequenced`，解锁顺序正确。
- [ ] 明细使用 `detail.get` + `detail.set` 整份替换，保留 rowId/父单 ID。
- [ ] 保存失败返回可修复的具体原因。
- [ ] 快照结构依赖详情数据时才声明 `ready()`。

## 事件

- [ ] 事件只从真实用户交互上报。
- [ ] payload 必填项和 mergeBy 已声明。
- [ ] immediate 事件只用于未迁移的 waitConfirm 终态，并配置 waitConfirmFor。

## 验证

- [ ] `node <skill目录>/scripts/audit_bridge.mjs <View>` 无 error。
- [ ] `npm run menu:descriptions:check` 通过。
- [ ] `npx tsc -b` 通过。
- [ ] 修改文件 `oxlint` 无新增 error。
- [ ] 开发环境打开页面，`ui_observe` 能看到 guide/query/tables/actions。
- [ ] 读取一条表格数据，确认行号与屏幕顺序一致。
- [ ] 执行一个纯读命令、一个状态变化命令，确认回执档位合理。
- [ ] 等超过 `freshForMs` 后取数：`data.page` 前应自动刷新（result 带 `refreshed: true`）；页面忙时返回 `stale` + `staleReason`。
- [ ] 分身模式执行一个纯确认命令：应出审批框；允许后执行、拒绝不执行；审批期间改选中应作废。
- [ ] 如果接了弹窗，打开后确认页面层被 form 层覆盖，关闭后恢复。
