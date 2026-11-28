/** 数字分身任务的独立本地会话标识，不进入普通聊天列表。 */
export const DIGITAL_TWIN_CONVERSATION_ID = '__digital_twin__';

const DIGITAL_TWIN_SESSION_MARKER = '_twin_';

/** 服务端数字分身执行会话使用 ws_<userID>_twin_<viewerID>。 */
export function isDigitalTwinSession(sessionID: string): boolean {
  return sessionID.includes(DIGITAL_TWIN_SESSION_MARKER);
}
