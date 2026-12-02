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
- [ ] 页面**没有**独立查询表单（只有筛选面板）时，桥里没有 `query` / `query.set` —— 全部交给 `filterType`。
- [ ] `applyQuery` 除了 `setQuery`，还回写了查询控件（`form.setFieldsValue`）或控件直接受控在 state 上。
- [ ] 日期 / 数值区间拆成**起止两个参数**（`type: 'date'` 或 `'number'`），没有压成单值；
      `hint` 写清格式、「含当天」与「清空传空串」。
- [ ] 页面侧区间两端都读写（`FilterModel` 的 `min` / `max`），写回只填有值的一端。
- [ ] `query.set` 的合并语义（只改传入项 / 整份替换）在 label 或 guide 里说清；起晚于止会被回绝。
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
- [ ] `date` / `number` 列的 `filterType` 与快照 `filters` 的「起~止」写法一致，页面没有另做一次单值转换。

## 命令

- [ ] 业务命令来自 `CommandItem`，没有复制按钮逻辑。
- [ ] actions 与 handlers 的 id 一一对应。
- [ ] disabled 时有模型可读的 disabledReason。
- [ ] 确认类 waitConfirm 命令提供 `execute(params)` 与 `describeApproval(params)`，宿主暴露 `approval(actionId, params)` 并透传参数。
- [ ] 审批摘要来自当前真实选中行/表单；审批期间目标变化会让令牌作废。
- [ ] 分身审批通过后直接走 `execute`，不再弹页面确认框。
- [ ] 单值输入用 `CommandItem.params` 声明，审批卡展示原值；缺值时先报错让模型问用户。
- [ ] 输入后还要查询/开表单的弹窗与只读查询确认没有被误迁移。
- [ ] 未迁移的 waitConfirm 命令仍只触发确认框，回执不说“已完成”。
- [ ] `modal.confirm` 打开时用 `registerConfirmDialog()` 登记描述、`afterClose` 释放；弹窗期间 observe 返回 `m=confirm`，不重复返回页面快照。
- [ ] 纯读命令按需标 `returns: 'result'`，其它命令没有乱写档位。
- [ ] handler 执行时从 getter 取最新 command/state。
- [ ] `query.set` 等异步命令等请求真正落地，失败也放行。

## 弹窗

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
- [ ] 分身模式执行一个纯确认命令：应出审批框；允许后执行、拒绝不执行；审批期间改选中应作废。
- [ ] 如果接了弹窗，打开后确认页面层被 form 层覆盖，关闭后恢复。
