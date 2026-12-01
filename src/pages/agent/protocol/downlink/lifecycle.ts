/**
 * 下行事件：生命周期与错误。
 *
 * - error：这一轮失败（data.error.message 或 data.content）
 * - finished：一轮结束，界面据此把「正在生成」收尾
 * - user_message_start / user_message_completed：普通聊天忽略；数字分身观测台还原远端用户消息
 */

import type { AgentEventHandler } from '../events';
import { AGENT_EVENT } from '../envelope.ts';
import { normalizeMedia } from './attachments.ts';

const remoteUserMessage = (
  data: import('../payloads').AgentEventData,
  conversationId: string,
  eventId: string | undefined,
  include: boolean | undefined,
) =>
  include && data.content
    ? [
        {
          type: 'user-message' as const,
          conversationId,
          text: data.content,
          ...(data.media?.length ? { media: data.media.map(normalizeMedia) } : {}),
          eventId,
          source: data.source?.channel
            ? { channel: data.source.channel, accountID: data.source.accountID }
            : undefined,
        },
      ]
    : [];

export const mapLifecycleEvent: AgentEventHandler = (
  name,
  data,
  conversationId,
  envelope,
  context,
) => {
  switch (name) {
    case AGENT_EVENT.error:
      return [
        {
          type: 'error',
          conversationId,
          message: data.error?.message || data.content || 'Agent 执行失败',
        },
      ];

    case AGENT_EVENT.finished:
      return [{ type: 'reply-done', conversationId }];

    case AGENT_EVENT.userMessageStart:
      return remoteUserMessage(data, conversationId, envelope.eventID, context?.includeUserMessages);

    case AGENT_EVENT.userMessageCompleted:
      return remoteUserMessage(data, conversationId, envelope.eventID, context?.includeUserMessages);

    default:
      return undefined;
  }
};
