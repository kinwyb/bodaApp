/**
 * Agent 对话页面：只负责把各层拼起来。
 *
 *   chat/use-agent-chat   → 会话状态与流式更新（业务逻辑）
 *   transport/            → ws / 演示实现（协议对接）
 *   components/           → 各块界面
 *
 * 本文件按项目约定只导出组件 —— 内部子组件不导出，避免破坏 Vite Fast Refresh。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as AntdApp, Avatar, Button, Modal, Tag } from 'antd';
import { Bubble } from '@ant-design/x';
import type { BubbleItemType } from '@ant-design/x';
import {
  CloudServerOutlined,
  PaperClipOutlined,
  ReloadOutlined,
  RobotOutlined,
  UserOutlined,
} from '@ant-design/icons';

import { formatFileSize } from '@/utils';
import type {
  AgentAssistantContent,
  AgentComposerApi,
  AgentConnectionStatus,
  AgentMedia,
} from './types';
import { assistantContentOf, hasRenderableContent, taskSourceLabel, timelineOf } from './types';
import { AGENT_MAX_AUTO_RETRY } from './constants';
import {
  resolveAgentFileUrl,
  useAgentFilePreview,
  workspaceFileUrl,
} from './files';
import type { AgentFilePreviewTarget } from './files';
import { isDigitalTwinSession, mediaKeyOf } from './protocol';
import { useAgentChat } from './chat/use-agent-chat';
import { AgentAnswer } from './components/AgentAnswer';
import { AgentApprovalModal } from './components/AgentApproval';
import { AgentComposer } from './components/AgentComposer';
import { AgentConversationPanel } from './components/AgentConversationPanel';
import { AgentHeader } from './components/AgentHeader';
import { AgentMessageFooter } from './components/AgentMessageFooter';
import { AgentSettingsDrawer } from './components/AgentSettingsDrawer';
import { AgentTwinStatusBar } from './components/AgentTwinStatusBar';
import { AgentWelcome } from './components/AgentWelcome';
import './agent.css';

const ASSISTANT_AVATAR = (
  <Avatar className="agent-avatar agent-avatar-ai" icon={<RobotOutlined />} size={32} />
);
const USER_AVATAR = <Avatar className="agent-avatar agent-avatar-user" icon={<UserOutlined />} size={32} />;

function fileNameOf(url?: string): string | undefined {
  if (!url) return undefined;
  const clean = url.split('?')[0];
  const name = clean.slice(clean.lastIndexOf('/') + 1);
  return name || undefined;
}

/**
 * 气泡角色配置：工厂 + useMemo 保证引用稳定（每次渲染重建会重置打字动画）。
 * 审批回调是稳定的 useCallback，roles 对象只在回调变化时重建。
 */
function createBubbleRoles(
  onApproval?: (approvalId: string, decision: 'accept' | 'decline') => void,
  onShowApproval?: (approvalId: string) => void,
  onUserInput?: (requestId: string, answers: Record<string, string[]>) => void,
) {
  return {
    assistant: {
      placement: 'start' as const,
      variant: 'borderless' as const,
      typing: false as const,
      avatar: ASSISTANT_AVATAR,
      /*
       * 宽度：内容少时跟着内容走，内容多（表格/长文）撑满对话区，右侧不再留大片空白。
       * x 的结构是 root(flex) > body(按内容收缩) > content，
       * 必须先把 body 撑开（flex:1），100% 这个上限才有参照；
       * body 是 column flex，默认 stretch 会把 content 拉满，所以 content 要 alignSelf:flex-start。
       */
      styles: {
        root: { width: '100%' },
        body: { flex: 1, minWidth: 0 },
        content: { width: 'fit-content', maxWidth: '100%', alignSelf: 'flex-start' },
      },
      contentRender: (content: unknown, info: { status?: string }) => (
        <AgentAnswer
          content={content as AgentAssistantContent}
          streaming={info.status === 'loading'}
          onApproval={onApproval}
          onShowApproval={onShowApproval}
          onUserInput={onUserInput}
        />
      ),
    },
    user: {
      placement: 'end' as const,
      // 白底上用 filled（浅灰填充），和助手那块灰色内容卡区分得开
      variant: 'filled' as const,
      typing: false as const,
      avatar: USER_AVATAR,
      contentRender: (content: unknown) => <div className="agent-user-text">{String(content)}</div>,
    },
  };
}

/**
 * 断线横幅：固定在聊天区顶部。
 *
 * 为什么不放顶栏：顶栏是 `height: 60px` 的定量容器 + `Space wrap`，
 * 紧凑形态（480px 面板）再加一个按钮就会换行掉出可视区 —— 重连入口因此常年"看不见"。
 * 横幅是正常文档流里的第一条，宽度自适应，断线一定在。
 *
 * 只在 idle / error / failed 出现。connecting 交给顶栏那个常驻状态标签（点重连后它会立刻变
 * 「连接中」），这样既点得出反馈，也不会在正常首连时闪一下横幅。
 */
const AgentConnectionBanner: React.FC<{
  connection: AgentConnectionStatus;
  mode: 'mock' | 'websocket';
  onReconnect: () => void;
}> = ({ connection, mode, onReconnect }) => {
  if (mode !== 'websocket') return null;
  if (connection === 'connected' || connection === 'connecting') return null;

  /*
   * failed（自动重连已用尽）与 error（仍在自动重试）必须说两种话：
   * 前者只能靠用户点按钮，后者等一会儿会自己接上。
   * 混成一句「正在自动重试」的话，用户会一直等一个早就不再发生的连接。
   */
  const stopped = connection === 'failed';
  const retrying = connection === 'error';
  const alert = stopped || retrying;
  return (
    <div className={`agent-conn-banner${alert ? ' agent-conn-banner-error' : ''}`}>
      <span className="agent-conn-banner-text">
        {stopped
          ? `自动重连 ${AGENT_MAX_AUTO_RETRY} 次均未成功，已停止自动重试。确认后端服务已启动后请点击「重新连接」`
          : retrying
            ? `连接已断开，正在自动重试（最多 ${AGENT_MAX_AUTO_RETRY} 次，最长每 15 秒一次），恢复后自动接上`
            : '尚未连接到后端服务'}
      </span>
      <Button size="small" danger={alert} icon={<ReloadOutlined />} onClick={onReconnect}>
        {stopped ? '重新连接' : '立即重连'}
      </Button>
    </div>
  );
};

/**
 * 组件属性。
 *
 * `embedded`：嵌在工作台左侧（见 layouts/WorkbenchLayout）时的形态 ——
 * 顶栏更紧凑、不再提供「返回管理后台」（右边就是后台）。
 * 不传则是独立的整页 Agent（路由 /agent）。
 */
type AgentChatPageProps = {
  embedded?: boolean;
  /** 工作台文件面板入口（顶栏文件夹按钮）；不传则不显示 */
  onOpenFiles?: () => void;
  /** 当前 agent 变化时上报（工作台文件面板跟随切换目录树） */
  onAgentChange?: (agent: string) => void;
};

const AgentChatPage: React.FC<AgentChatPageProps> = ({ embedded = false, onOpenFiles, onAgentChange }) => {
  const { message, modal } = AntdApp.useApp();
  // 工作台挂了文件面板时，上行附件也在面板里预览（独立 /agent 保持新窗口）
  const preview = useAgentFilePreview();
  /** 本轮是否已自动激活过文件页签 */
  const autoPreviewActivatedRef = useRef(false);
  /** 本轮已自动打开过的媒体 key，避免同一文件多帧重复开 tab */
  const autoPreviewSeenRef = useRef(new Set<string>());

  const handleLiveMedia = useCallback(
    (media: AgentMedia[], _conversationId: string, agentName?: string) => {
      if (!preview) return;

      const targets: AgentFilePreviewTarget[] = [];
      const seen = autoPreviewSeenRef.current;
      for (const item of media) {
        const key = mediaKeyOf(item);
        const filePath = typeof item.metadata?.filePath === 'string' ? item.metadata.filePath : '';
        const fileAgent =
          typeof item.metadata?.agent === 'string' ? item.metadata.agent : agentName ?? '';
        const url =
          item.url ??
          (filePath && fileAgent ? workspaceFileUrl(fileAgent, filePath) : undefined);
        if (!url) continue;

        const name = item.name || fileNameOf(item.url) || fileNameOf(filePath) || '附件';
        const nameKey = `name:${name}`;
        if (seen.has(key) || seen.has(nameKey)) continue;
        seen.add(key);
        seen.add(nameKey);
        targets.push({ url, name, key });
      }
      if (targets.length === 0) return;

      const activateFirst = !autoPreviewActivatedRef.current;
      autoPreviewActivatedRef.current = true;
      preview.openFiles(targets, { activateFirst });
    },
    [preview],
  );

  const chat = useAgentChat({ onLiveMedia: handleLiveMedia });

  // 一轮结束或切换会话后，下一批文件重新从「激活第一个」开始。
  useEffect(() => {
    if (chat.streaming) return;
    autoPreviewActivatedRef.current = false;
    autoPreviewSeenRef.current.clear();
  }, [chat.streaming]);

  useEffect(() => {
    autoPreviewActivatedRef.current = false;
    autoPreviewSeenRef.current.clear();
  }, [chat.activeKey]);

  useEffect(() => {
    onAgentChange?.(chat.agent);
  }, [chat.agent, onAgentChange]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [imagePreview, setImagePreview] = useState<{ src: string; name: string } | null>(null);
  /** 数字分身在线时临时查看的历史会话；空表示停留在观测台。 */
  const [twinHistoryView, setTwinHistoryView] = useState({ observerMode: false, key: '' });
  /** 欢迎页快捷指令点选 → 填充输入框（不直接发送），给用户留出修改措辞的余地 */
  const composerRef = useRef<AgentComposerApi>(null);

  const { messages } = chat.activeConversation;
  const isEmpty = messages.length === 0;
  const hasHumanMessage = messages.some((message) => message.role === 'user');
  const observerMode = chat.executorEnabled;
  const visibleConversations = chat.conversations.filter((conversation) => {
    const isTwin = isDigitalTwinSession(conversation.sessionId ?? '');
    return observerMode ? isTwin : !isTwin;
  });
  const twinHistoryKey = twinHistoryView.observerMode === observerMode ? twinHistoryView.key : '';
  const setTwinHistoryKey = (key: string) => setTwinHistoryView({ observerMode, key });
  const twinHistoryConversation = observerMode
    ? visibleConversations.find((conversation) => conversation.key === twinHistoryKey)
    : undefined;
  const viewingTwin = observerMode && !twinHistoryConversation;
  const displayMessages = observerMode
    ? twinHistoryConversation?.messages ?? chat.twinMessages
    : messages;
  const displayIsEmpty = displayMessages.length === 0;
  const displayHasMore = observerMode ? Boolean(twinHistoryConversation?.hasMore) : chat.hasMore;
  const displayHistoryLoading = observerMode
    ? Boolean(twinHistoryConversation?.historyLoading)
    : chat.historyLoading;
  const twinStatusUsage = twinHistoryConversation
    ? twinHistoryConversation.usage
    : chat.twinUsage;

  /** 抽出来单独持有：下面的 useMemo 只依赖它，不必依赖整个 chat 对象 */
  const { clearError, replayTurn } = chat;

  const { respondApproval, respondTwinApproval, respondUserInput } = chat;
  /**
   * 当前待处理审批：从最近的消息往回找第一条 pending。
   * 审批会阻塞 agent 这一轮，正常只有一个；历史 / 已表态的都不算。
   */
  const approvalMessages = observerMode ? displayMessages : messages;
  const pendingApproval = useMemo(() => {
    for (let index = approvalMessages.length - 1; index >= 0; index -= 1) {
      const item = approvalMessages[index];
      if (item.role !== 'assistant') continue;
      const timeline = timelineOf(assistantContentOf(item));
      for (let cursor = timeline.length - 1; cursor >= 0; cursor -= 1) {
        const entry = timeline[cursor];
        if (entry.kind === 'approval' && (entry.approval.status ?? 'pending') === 'pending') {
          return entry.approval;
        }
      }
    }
    return null;
  }, [approvalMessages]);

  /**
   * 审批弹窗的开合直接在渲染期推导，不用 effect：
   * 有 pending 且未被手动收起就打开。用户点 X 记下「已收起的审批 id」，
   * 同一审批的后续流式帧不会把它再顶开；换一条新审批（id 不同）则自动弹出。
   */
  const [dismissedApprovalId, setDismissedApprovalId] = useState('');
  const approvalModalOpen =
    pendingApproval !== null && pendingApproval.id !== dismissedApprovalId;
  const showApproval = useCallback(() => setDismissedApprovalId(''), []);
  const dismissApproval = useCallback(() => {
    setDismissedApprovalId(pendingApproval?.id ?? '');
  }, [pendingApproval]);

  /** roles 引用要稳定，审批回调都是 useCallback，这里随其变化才重建 */
  const bubbleRoles = useMemo(
    () =>
      observerMode
        // 观测台不直接在时间线里给允许/拒绝（统一走审批弹窗），但要保留“查看详情”重新打开弹窗
        ? createBubbleRoles(undefined, showApproval)
        : createBubbleRoles(respondApproval, showApproval, respondUserInput),
    [observerMode, respondApproval, showApproval, respondUserInput],
  );

  // 连接级错误（投不到具体会话的那种）用全局提示，避免悄悄失败
  useEffect(() => {
    if (!chat.lastError) return;
    message.error(chat.lastError);
    clearError();
  }, [chat.lastError, clearError, message]);

  /** 组装 Bubble.List 的数据，content / status 都由消息状态派生 */
  const bubbleItems = useMemo<BubbleItemType[]>(
    () =>
      displayMessages.map((item) => {
        const streaming = item.status === 'streaming';
        const answer = item.role === 'assistant' ? assistantContentOf(item) : null;
        const sourceLabel =
          item.role === 'user' && (item.source || observerMode)
            ? taskSourceLabel(item.source)
            : '';

        const base: BubbleItemType = {
          key: item.key,
          role: item.role,
          content: answer ?? item.content,
          status: streaming ? 'loading' : item.status === 'error' ? 'error' : 'success',
          streaming,
          footerPlacement: 'outer-start',
        };

        // 用户消息带上附件时，放在气泡上方
        if (item.role === 'user' && item.attachments && item.attachments.length > 0) {
          base.header = (
            <div className="agent-user-message-header">
              {sourceLabel ? (
                <Tag color="blue" className="agent-twin-source">
                  {sourceLabel}
                </Tag>
              ) : null}
              <div className="agent-user-files">
                {item.attachments.map((file) => {
                  // 实时附件用文件服务地址；历史附件只有容器路径 + agent，换工作区 URL 打开
                  const href =
                    resolveAgentFileUrl(file.url) ??
                    (file.filePath && file.agent
                      ? workspaceFileUrl(file.agent, file.filePath)
                      : undefined);
                  const openUrl = file.url ?? href;
                  if (file.type?.startsWith('image/') && href) {
                    const inline = href.startsWith('data:');
                    return (
                      <a
                        key={file.uid}
                        className="agent-user-image"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={file.name}
                        onClick={
                          inline
                            ? (event) => {
                                event.preventDefault();
                                setImagePreview({ src: href, name: file.name });
                              }
                            : preview && openUrl
                              ? (event) => {
                                  event.preventDefault();
                                  preview.openFile({ url: openUrl, name: file.name });
                                }
                              : undefined
                        }
                      >
                        <img src={href} alt={file.name} />
                      </a>
                    );
                  }
                  return (
                    <Tag
                      key={file.uid}
                      icon={<PaperClipOutlined />}
                      className="agent-file-tag"
                      title={`${file.name}${file.size ? ` · ${formatFileSize(file.size)}` : ''}`}
                    >
                      {href ? (
                        <a
                          className="agent-file-link"
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={
                            preview && openUrl
                              ? (event) => {
                                  event.preventDefault();
                                  preview.openFile({ url: openUrl, name: file.name });
                                }
                              : undefined
                          }
                        >
                          {file.name}
                        </a>
                      ) : (
                        file.name
                      )}
                      {file.size > 0 ? (
                        <span className="agent-file-size">{formatFileSize(file.size)}</span>
                      ) : null}
                    </Tag>
                  );
                })}
              </div>
            </div>
          );
        } else if (sourceLabel) {
          base.header = (
            <Tag color="blue" className="agent-twin-source">
              {sourceLabel}
            </Tag>
          );
        }

        // 等到第一个真正能显示的片段才收掉骨架：Bubble 在 loading 下不渲染内容，
        // 判据只看正文与工具的话，首轮整段思考会被骨架压住，直到出现工具调用才一次性放出来
        if (answer && streaming && !hasRenderableContent(answer)) {
          base.loading = true;
        }

        if (answer && !streaming) {
          base.footer = (
            <AgentMessageFooter
              text={answer.text}
              createdAt={item.createdAt}
              truncated={item.truncated}
              turnId={item.turnId}
              onReplay={replayTurn}
            />
          );
        }

        return base;
      }),
    [displayMessages, observerMode, replayTurn, preview],
  );

  const confirmClear = useCallback(() => {
    if (isEmpty) {
      message.info('当前会话还没有消息');
      return;
    }
    modal.confirm({
      title: '清空当前对话',
      content: '只清空消息，会话本身会保留。',
      okText: '清空',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: () => chat.clearMessages(),
    });
  }, [chat, isEmpty, message, modal]);

  return (
    <div className="agent-page">
      <section className="agent-main">
        <AgentHeader
          title={
            viewingTwin
              ? '数字分身观测台'
              : twinHistoryConversation?.label ?? chat.activeConversation.label
          }
          messageCount={displayMessages.length}
          agent={chat.agent}
          agents={chat.agents}
          onAgentChange={chat.setAgent}
          connection={chat.connection}
          mode={chat.mode}
          temporary={chat.temporary}
          latency={chat.latency}
          compact={embedded}
          conversationSlot={
            <AgentConversationPanel
              conversations={visibleConversations}
              activeKey={twinHistoryConversation?.key ?? (observerMode ? '' : chat.activeKey)}
              loading={chat.sessionsLoading}
              hasMore={chat.sessionsHasMore}
              deletingKeys={chat.deletingConversationKeys}
              readOnly={observerMode}
              onShowTwin={observerMode ? () => setTwinHistoryKey('') : undefined}
              // 打开浮层时刷新一次：别的端刚聊过的对话也能看到
              onOpenChange={(open) => {
                if (open) chat.refreshSessions();
              }}
              onSwitch={(key) => {
                if (observerMode) setTwinHistoryKey(key);
                chat.switchConversation(key);
              }}
              onCreate={chat.createConversation}
              onDelete={chat.deleteConversation}
              onLoadMore={chat.loadMoreSessions}
            />
          }
          onOpenSettings={() => setSettingsOpen(true)}
          onClear={confirmClear}
          onCreate={chat.createConversation}
          onReconnect={chat.reconnect}
          digitalTwinEnabled={chat.digitalTwin.enabled}
          executorEnabled={chat.executorEnabled}
          executorStatus={chat.executorStatus}
          executorMessage={chat.executorMessage}
          onExecutorChange={chat.setExecutorEnabled}
          onOpenFiles={onOpenFiles}
          observerMode={observerMode}
        />

        <div className="agent-body">
          <AgentConnectionBanner
            connection={chat.connection}
            mode={chat.mode}
            onReconnect={chat.reconnect}
          />
          <div className="agent-chat-surface">
            {(!observerMode || twinHistoryConversation) && (displayHasMore || displayHistoryLoading) ? (
              <div className="agent-history-bar">
                <Button size="small" type="text" loading={displayHistoryLoading} onClick={chat.loadMore}>
                  加载更早的消息
                </Button>
              </div>
            ) : null}

            <div className="agent-messages">
              {viewingTwin && displayIsEmpty ? (
                <div className="agent-twin-waiting">
                  <Avatar
                    className="agent-twin-waiting-icon"
                    size={52}
                    icon={<CloudServerOutlined />}
                  />
                  <div className="agent-twin-waiting-title">
                    {chat.executorStatus === 'readying' ? '数字分身正在上线' : '数字分身已开启'}
                  </div>
                  <div className="agent-twin-waiting-desc">
                    {chat.executorStatus === 'readying'
                      ? '正在建立页面执行通道，请稍候。'
                      : '等待来自企业微信的查询任务，执行过程会实时显示在这里。'}
                  </div>
                </div>
              ) : displayIsEmpty ? (
                <AgentWelcome onPick={(text) => composerRef.current?.fill(text)} />
              ) : (
                <Bubble.List
                  className="agent-bubble-list"
                  items={bubbleItems}
                  role={bubbleRoles}
                  autoScroll
                  style={{ height: '100%' }}
                />
              )}
            </div>
          </div>
        </div>

        {observerMode ? (
          <AgentTwinStatusBar usage={twinStatusUsage} />
        ) : (
          <AgentComposer
            ref={composerRef}
            streaming={chat.streaming}
            mode={chat.mode}
            connection={chat.connection}
            latency={chat.latency}
            usage={chat.usage}
            skills={chat.skills}
            skillsLoading={chat.skillsLoading}
            uiFollow={chat.uiFollow}
            canFollow={hasHumanMessage}
            onUIFollowChange={chat.setUIFollow}
            compact={embedded}
            onSend={chat.send}
            onSteer={chat.steer}
            onAbort={chat.abort}
          />
        )}
      </section>

      <AgentSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        agent={chat.agent}
        agents={chat.agents}
        onAgentChange={chat.setAgent}
        onLoadHistory={chat.loadHistoryById}
      />

      <AgentApprovalModal
        approval={pendingApproval}
        open={approvalModalOpen}
        onClose={dismissApproval}
        onRespond={observerMode ? respondTwinApproval : respondApproval}
      />

      <Modal
        open={imagePreview !== null}
        title={imagePreview?.name}
        footer={null}
        centered
        width="fit-content"
        className="agent-image-preview-modal"
        onCancel={() => setImagePreview(null)}
      >
        {imagePreview ? (
          <img
            className="agent-image-preview"
            src={imagePreview.src}
            alt={imagePreview.name}
          />
        ) : null}
      </Modal>
    </div>
  );
};

export default AgentChatPage;
