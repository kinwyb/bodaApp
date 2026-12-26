/**
 * agent 导航时同时保留的业务页签上限。
 *
 * 页签用 keep-alive 缓存页面实例，切页签不重挂载；agent 长期运行时不断 ui_navigate /
 * 打开新页面，页面实例会无限累积、常驻内存。到达上限后再导航前，
 * 先把旧业务页签关掉（当前激活页签除外），再从新的一页重新累积。
 *
 * 只在 agent 的 ui_navigate 路径调用，用户手动开页签不受影响；
 * 也不分页签是谁打开的 —— 对 agent 来说，要激活旧页面也是调用同一个打开方法，
 * 被回收了重新打开即可。
 */
export const MAX_OPEN_TABS = 10;

/** 做上限判断只需要 key，方便单测 */
export type ReclaimableTab = {
  key: string;
};

/**
 * 打开 incomingKey 之前要关掉的旧页签 key。
 *
 * 入参只传可关闭的业务页签（工作台、文件浏览等固定页签不参与计数也不回收）。
 * - 目标页签已经开着：只激活、不新增实例，不需要回收；
 * - 业务页签还没到上限：不回收；
 * - 到达上限：回收除当前激活页签外的全部业务页签 —— 当前正在用的页保证不会被关。
 */
export function tabsToRecycle(
  tabs: readonly ReclaimableTab[],
  incomingKey: string,
  activeKey: string,
  max = MAX_OPEN_TABS,
): string[] {
  if (tabs.some((tab) => tab.key === incomingKey)) return [];
  if (tabs.length < max) return [];
  return tabs.filter((tab) => tab.key !== activeKey).map((tab) => tab.key);
}
