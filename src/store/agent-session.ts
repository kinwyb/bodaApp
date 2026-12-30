/**
 * Agent 连接在浏览器端持久化的身份标识。
 *
 * ws 续聊用 sessionID、数字分身用 viewerID，都存在 sessionStorage：刷新页面后
 * 还能接回同一条连接。但 sessionStorage 只跟标签页走、不跟登录账号走；换账号后
 * 继续带上一账号的 sessionID，服务端会拿 token 解析出的用户与 sessionID 里的用户
 * 比对并拒绝升级连接。因此登录身份变化时必须由 store/auth 调这里清理。
 *
 * 纯函数 + 注入 Storage，方便 node:test。
 */
export const AGENT_SESSION_ID_STORAGE_KEY = 'buibui.agent.session-id';
export const AGENT_VIEWER_ID_STORAGE_KEY = 'buibui.agent.viewer-id';

export type AgentSessionStorage = Pick<Storage, 'removeItem'>;

export function resetAgentSession(storage: AgentSessionStorage | null | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(AGENT_SESSION_ID_STORAGE_KEY);
    storage.removeItem(AGENT_VIEWER_ID_STORAGE_KEY);
  } catch {
    // 隐私模式等场景下存不了也删不了，不影响登录流程
  }
}

/** 当前标签页的 sessionStorage；受限环境返回 null */
export function browserAgentSessionStorage(): AgentSessionStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** 登录账号切换时清掉上一账号的 Agent 连接标识 */
export function resetBrowserAgentSession(): void {
  resetAgentSession(browserAgentSessionStorage());
}
