/**
 * 界面事件声明的查找规则（纯函数）。
 *
 * 事件可以声明在弹窗层或页面层：弹窗打开期间**弹窗优先**，但弹窗没声明的必须**回退到页面**。
 * 不能只用 `getDialogHost(view) ?? getPageHost(view)` 取「当前视野」再查 ——
 * 确认框（`registerConfirmDialog`）这类弹窗宿主不声明任何事件，那样会把页面声明的
 * `action.outcome` 一并挡掉：用户点取消 / 确认后事件发不出去，模型永远收不到终态。
 */

import type { UIEventDefinition } from './types';

type EventHost = { events?: UIEventDefinition[] };

/** 按顺序在 hosts 里找事件声明：先命中的优先（传参时弹窗放前面、页面放后面） */
export function findUIEventDefinition(
  hosts: ReadonlyArray<EventHost | null | undefined>,
  event: string,
): UIEventDefinition | null {
  for (const host of hosts) {
    const definition = host?.events?.find((item) => item.id === event);
    if (definition) return definition;
  }
  return null;
}

/** 该 actionId 是否在事件声明的 `waitConfirmFor` 覆盖范围里（支持单值或数组） */
export function matchesWaitConfirmFor(
  definition: Pick<UIEventDefinition, 'waitConfirmFor'>,
  actionId: string,
): boolean {
  if (!actionId) return false;
  const targets = definition.waitConfirmFor;
  return Array.isArray(targets) ? targets.includes(actionId) : targets === actionId;
}

/** 任一 host 为这条 waitConfirm 命令声明了 autoFollow 终态（弹窗优先、页面兜底） */
export function hasWaitConfirmAutoFollow(
  hosts: ReadonlyArray<EventHost | null | undefined>,
  actionId: string,
): boolean {
  return hosts.some((host) =>
    (host?.events ?? []).some(
      (item) =>
        item.delivery === 'immediate' &&
        item.autoFollow === true &&
        matchesWaitConfirmFor(item, actionId),
    ),
  );
}
