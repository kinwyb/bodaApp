/**
 * 命令式确认框（antd `modal.confirm`）的轻量弹窗桥。
 *
 * `modal.confirm` 不经过 `useUIBridgeDialog`，桥默认看不见它：弹窗打开期间
 * `ui_observe` 仍会返回下面的列表页快照，模型只能反复 observe，看不出“现在有一个确认框”。
 *
 * 页面在弹窗打开时登记一份描述，`composeSnapshot` 就会像普通弹窗一样切到 `form` 段，
 * 并把 `mode` 标成 `confirm`。确认框没有 `form.*` 命令：输入与确认仍由用户在界面上完成
 * （非分身模式下 agent 的 `ui_act.params` 可由页面预填成初始值，但不会代点确认）。
 */

import type { App } from 'antd';
import type { UIField, UIForm } from '../protocol';
import { getDialogHost, getWorkbenchHost, registerDialogHost } from './store';
import type { UIDialogHost } from './types';

/** 确认框里由用户填写的字段；只描述，不提供写入命令 */
export type ConfirmDialogField = {
  /** 稳定字段 ID；不填按 `dialogField1` 递增生成 */
  id?: string;
  label: string;
  type?: 'text' | 'textarea';
  /**
   * 打开弹窗时的初始值（大多数确认框为空）。
   *
   * 非分身模式下页面可把 agent 传入的 `ui_act.params` 预填到这里省掉用户重复输入；
   * 确认仍由用户自己点，确认框不提供代填 / 代点命令。
   */
  value?: string;
  required?: boolean;
  hint?: string;
};

/** 一个确认框给模型看的全部信息 */
export type ConfirmDialogDescription = {
  /** 稳定 ID，例如 `confirm:cancel` */
  id: string;
  title: string;
  /** 人类可读的影响说明；也会作为弹窗 guide 的 summary */
  summary?: string;
  danger?: boolean;
  fields?: ConfirmDialogField[];
  confirmText?: string;
  cancelText?: string;
};

export type ConfirmDialogHandle = {
  /** 返回当前弹窗描述；桥在 `ui_observe` 时读取 */
  describe: () => ConfirmDialogDescription;
  /** 弹窗关闭时调用；重复调用无副作用 */
  close: () => void;
};

function toFields(fields: ConfirmDialogField[] | undefined): UIField[] {
  return (fields ?? []).map((field, index) => ({
    id: field.id ?? `dialogField${index + 1}`,
    label: field.label,
    type: field.type ?? 'text',
    value: field.value,
    required: field.required,
    hint: field.hint,
  }));
}

function toForm(description: ConfirmDialogDescription): UIForm {
  return {
    id: description.id,
    title: description.title,
    mode: 'confirm',
    recordId: null,
    fields: toFields(description.fields),
    errors: [],
  };
}

/**
 * 登记当前确认框，返回 `describe` / `close`。
 *
 * 用法：
 * ```ts
 * const dialog = registerConfirmDialog({id: 'confirm:cancel', title, fields: [...]});
 * modal.confirm({ ..., afterClose: dialog.close });
 * ```
 *
 * 已有表单弹窗打开时不再覆盖它：确认框多出现在表单内的二次确认，此时用户视线仍在表单上。
 */
export function registerConfirmDialog(
  description: ConfirmDialogDescription,
  view?: string,
): ConfirmDialogHandle {
  const activeView = view ?? getWorkbenchHost()?.currentView() ?? '';
  const noop: ConfirmDialogHandle = {
    describe: () => description,
    close: () => {},
  };
  if (!activeView || getDialogHost(activeView)) return noop;

  const confirmText = description.confirmText ?? '确认';
  const cancelText = description.cancelText ?? '取消';
  const host: UIDialogHost = {
    snapshot: () => toForm(description),
    // 确认框只能由用户点，不暴露 form.submit / dialog.confirm 这类代点命令
    actions: () => [],
    handlers: {},
    guide: {
      summary: description.summary ?? description.title,
      cautions: [
        `当前是界面确认框：只能在页面上点「${confirmText}」或「${cancelText}」。`,
        '这张快照就是弹窗的全部信息；弹窗未关闭前不要反复 ui_observe。',
        ...(description.danger ? ['这是不可逆或高影响操作，确认前请核对目标与说明。'] : []),
      ],
    },
  };

  const unregister = registerDialogHost(activeView, () => host);
  let closed = false;
  return {
    describe: () => description,
    close: () => {
      if (closed) return;
      closed = true;
      unregister();
    },
  };
}

type AppModal = ReturnType<typeof App.useApp>['modal'];

const bridgedModalCache = new WeakMap<AppModal, AppModal>();

/**
 * 给页面命令用的 `modal` 包一层：所有 `modal.confirm` 自动登记一个通用描述。
 *
 * 命令如果先调了 `registerConfirmDialog()` 提供更细的字段说明，这里不会再覆盖它
 * （`registerConfirmDialog` 发现有弹窗宿主时返回空句柄）。
 */
export function withConfirmDialogBridge(modal: AppModal): AppModal {
  const cached = bridgedModalCache.get(modal);
  if (cached) return cached;
  const bridged: AppModal = {
    ...modal,
    confirm: ((config: Parameters<AppModal['confirm']>[0]) => {
      const title = typeof config.title === 'string' ? config.title : '确认操作';
      const handle = registerConfirmDialog({
        id: `confirm:${title}`,
        title,
        summary: typeof config.content === 'string' ? config.content : undefined,
        danger: config.okButtonProps?.danger === true,
        confirmText: typeof config.okText === 'string' ? config.okText : undefined,
        cancelText: typeof config.cancelText === 'string' ? config.cancelText : undefined,
      });
      return modal.confirm({
        ...config,
        afterClose: () => {
          handle.close();
          config.afterClose?.();
        },
      });
    }) as AppModal['confirm'],
  };
  bridgedModalCache.set(modal, bridged);
  return bridged;
}
