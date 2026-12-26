/**
 * 界面桥出口。
 *
 * 五条使用路径：
 * - 工作台：`useWorkbenchBridge({ currentView, navigation, openView })`（在 MainLayout 里，常驻）
 * - 业务页面：`useUIBridgeHost(view, { snapshot, handlers, ready })` 把自己交给 agent
 * - 弹窗：`useUIBridgeDialog(view, { snapshot, actions, handlers }, open)` 打开时顶掉页面那层
 * - 表格的读写：`createTableBridge({ columns, readTable, keyFields })` —— 列目录、行数、排序、
 *   按行号取数据都在这一层（页面只给列定义、ref 与默认投影列）
 * - 命令式确认框：`registerConfirmDialog()` / `withConfirmDialogBridge()` ——
 *   让 `modal.confirm` 打开期间 `ui_observe` 返回弹窗描述（`form.mode=confirm`），而不是页面快照
 * - 回执档位：桥比对新旧快照的结构指纹自己定（结构变了 full、什么都没变 result、否则 patch）；
 *   `returns` 只是覆盖，通常只有纯读命令需要标（省掉等页面落定那一趟）
 * - 表单弹窗的读写：`createFormWriter` + `createFormWriteActions` / `createFormWriteHandlers`
 *   （批量字段、锁判断、类型转换、回执都在这一层，弹窗只给字段表与锁规则）
 * - 通用弹窗：普通表单用 `createDialogFormBridge`，表格/明细用 `createDialogRowsBridge`；
 *   页面只给字段或行列目录、取值写入与提交语义，只有特殊交互才手写 `UIDialogHost`
 * - 传输层装配：`transport.onUIRequest(createUIRequestHandler())`
 * - 协议结构：见 ../protocol/ui.ts
 */

export { createUIRequestHandler } from './handler';
export { actionBlockedByMode, actionEffect, applyActionMode } from './action-policy';
export {
  clearWaitConfirms,
  consumeWaitConfirm,
  currentRev,
  emitActiveUIEvent,
  emitUIEvent,
  isUIWorkbenchReady,
  registerUIEventSink,
  setUIEventCaptureEnabled,
} from './store';
export { bridgedViewPaths, isBridgedView } from './bridged';
export { createTableBridge, toUIColumns } from './table';
export type { TableBridge, TableBridgeOptions, TableReadApi } from './table';
export { DEFAULT_FRESH_MS, REFRESH_COOLDOWN_MS, REFRESH_TIMEOUT_MS } from './freshness';
export { registerConfirmDialog, withConfirmDialogBridge } from './confirm-dialog';
export type {
  ConfirmDialogDescription,
  ConfirmDialogField,
  ConfirmDialogHandle,
} from './confirm-dialog';
export {
  createFormWriteActions,
  createFormWriteHandlers,
  createFormWriter,
  normalizeFieldValue,
  resolveFieldEntries,
  summarizeLabels,
  toAgentValue,
  toArrayParam,
  toObjectParam,
} from './form';
export type {
  FieldEntry,
  FieldOutcome,
  FormFieldSpec,
  FormWriter,
  FormWriterOptions,
  SequencedFieldSpec,
} from './form';
export { createDialogFormBridge } from './dialog-form';
export type {
  DialogFormBridgeContext,
  DialogFormField,
  DialogFormOutcome,
} from './dialog-form';
export { createDialogRowsBridge } from './dialog-rows';
export type { DialogRowsBridgeContext } from './dialog-rows';
export type {
  UIActionApprovalDraft,
  UIEventDefinition,
  UIBridgeExecContext,
  UIBridgeHandler,
  UIBridgeHost,
  UIDialogHost,
  UIWorkbenchHost,
} from './types';
export { useUIBridgeDialog, useUIBridgeHost, useWorkbenchBridge } from './use-ui-bridge-host';
