import type { UIAction, UIActionEffect, UIRequestPayload } from '../protocol';

const READ_ACTION = /(?:\.page|\.row|\.filter\.options)$/;
const STATE_ACTION = /(?:^query\.set$|^form\.set(?:Many)?$|\.filter$|\.filter\.clear$|\.select$)/;

/** 解析动作副作用；未知业务动作按 action 处理。 */
export function actionEffect(action: UIAction): UIActionEffect {
  if (action.effect) return action.effect;
  if (READ_ACTION.test(action.id)) return 'read';
  if (STATE_ACTION.test(action.id)) return 'state';
  return 'action';
}

/** read 模式把写动作保留在目录中，但标成不可执行。 */
export function applyActionMode(actions: UIAction[], mode: UIRequestPayload['mode']): UIAction[] {
  if (mode !== 'read') return actions;
  return actions.map((action) =>
    actionEffect(action) === 'action'
      ? {
          ...action,
          disabled: true,
          disabledReason: '只读数字分身不能执行写操作',
        }
      : action,
  );
}

export function actionBlockedByMode(action: UIAction, mode: UIRequestPayload['mode']): boolean {
  return mode === 'read' && actionEffect(action) === 'action';
}
