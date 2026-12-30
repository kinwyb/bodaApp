/**
 * 协议层出口：信封、载荷、语义事件、上下行映射。
 *
 * 与后端的对应关系：
 * - envelope.ts       → protocol/envelope.go
 * - payloads.ts       → protocol/payload.go
 * - uplink/*.ts       → command/*.go（一条上行命令一个文件）
 * - downlink/*.ts     → bridge/*.go（一类下行事件一个文件）
 */

export type { AgentEnvelope } from './envelope';
export { DIGITAL_TWIN_CONVERSATION_ID, isDigitalTwinSession } from './digital-twin';
export {
  AGENT_EVENT,
  CLIENT_TYPE,
  ERROR_CODE,
  KIND,
  PROTOCOL_VERSION,
  SYSTEM_TYPE,
  UI_TYPE,
  clip,
  conversationIdOf,
  newEnvelope,
  uid,
} from './envelope';

export { buildUIResponse, parseUIRequest, UI_SNAPSHOT_VERSION } from './ui';
export {
  composeUIEventMessage,
  formatUIEventBatch,
  parseUIEventMessage,
  userTextOf,
} from './ui-event';
export type { UIEventBatch, UIEventNotice } from './ui-event';
export type {
  UIAction,
  UIActionEffect,
  UIActionParam,
  UIActionReturn,
  UIColumn,
  UIDataSummary,
  UIField,
  UIFieldPatch,
  UIFieldType,
  UIForm,
  UIFormPatch,
  UIGuide,
  UINavItem,
  UIPendingApproval,
  UIRequestOp,
  UIRequestPayload,
  UIResponsePayload,
  UIScreenshotRef,
  UISelection,
  UISnapshot,
  UISnapshotData,
  UISnapshotPatch,
  UITableFilter,
  UITableFilterType,
  UITablePatch,
  UIWindow,
} from './ui';

export type {
  AckData,
  AgentEventData,
  AgentSkillData,
  AgentSkillsData,
  AgentToolCall,
  ApprovalDecisionData,
  ChatApprovalData,
  ChatCancelData,
  ChatSendData,
  DigitalTwinStateData,
  ErrorBody,
  ExecutorReadyData,
  ExecutorRevokedData,
  ExecutorUnreadyData,
  FileErrorData,
  FileInfoData,
  FileListData,
  HelloData,
  HistoryThreadData,
  HistoryTurnData,
  PongData,
  SessionDeleteData,
  SessionDeleteResult,
  SessionHistoryData,
  SessionListData,
  SessionListItem,
  SessionListResult,
  SessionHistoryResult,
  TokenDetailData,
  TokenUsageData,
  TurnReplayData,
  TurnReplayResult,
} from './payloads';

export type { AgentEventHandler, AgentMediaOrigin, AgentStreamEvent } from './events';

export * from './uplink';
export {
  mapAgentEnvelope,
  mapEnvelopeAttachments,
  mediaKeyOf,
  mediaUrlOf,
  parseAck,
  parseAgentSkills,
  parseError,
  parseHello,
  parsePong,
  parseSessionList,
  readSources,
  sendFileMediaOf,
  SEND_FILE_TOOL,
  toHistoryEvent,
  toReplayEvent,
  toToolStep,
} from './downlink';
export type { AgentSessionPage, AgentSkillList, HelloInfo, HistoryMode } from './downlink';
export type { DigitalTwinInfo } from './downlink/system';
