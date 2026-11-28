/**
 * 顶栏：会话标题 + 连接状态 + 会话记录入口 + agent 选择 + 常用操作。
 *
 * 会话的「新建 / 历史」由外部传入的 conversationSlot 承载（见 AgentConversationPanel），
 * 这里不关心它长什么样，只负责给它一个位置。
 */

import React, { useMemo } from 'react';
import { Button, Dropdown, Select, Space, Switch, Tag, Tooltip, Typography } from 'antd';
import {
  ClearOutlined,
  CloudServerOutlined,
  EllipsisOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  ReloadOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import type { AgentConnectionStatus, AgentExecutorStatus, AgentInfo } from '../types';
import { CONNECTION_HINT, CONNECTION_META, FALLBACK_AGENT_OPTIONS, RECONNECTABLE_STATUSES } from '../constants';
import { useI18n } from '@/i18n/context';

const { Text } = Typography;

export const AgentHeader: React.FC<{
  title: string;
  messageCount: number;
  agent: string;
  agents: AgentInfo[];
  onAgentChange: (name: string) => void;
  connection: AgentConnectionStatus;
  mode: 'mock' | 'websocket';
  temporary?: boolean;
  latency?: number;
  /** 紧凑形态（嵌在工作台左栏时）：标题更短、agent 下拉更窄、按钮只留图标 */
  compact?: boolean;
  /** 会话记录入口（弹出新建 + 历史会话） */
  conversationSlot?: React.ReactNode;
  onOpenSettings: () => void;
  onClear: () => void;
  onCreate: () => void;
  onReconnect: () => void;
  digitalTwinEnabled: boolean;
  executorEnabled: boolean;
  executorStatus: AgentExecutorStatus;
  executorMessage: string;
  onExecutorChange: (enabled: boolean) => void;
  /** 打开工作台文件浏览面板（仅工作台嵌入时提供） */
  onOpenFiles?: () => void;
  /** 数字分身观测模式：隐藏普通会话入口与对话操作。 */
  observerMode?: boolean;
}> = ({
  title,
  messageCount,
  agent,
  agents,
  onAgentChange,
  connection,
  mode,
  temporary = false,
  latency,
  compact = false,
  conversationSlot,
  onOpenSettings,
  onClear,
  onCreate,
  onReconnect,
  digitalTwinEnabled,
  executorEnabled,
  executorStatus,
  executorMessage,
  onExecutorChange,
  onOpenFiles,
  observerMode = false,
}) => {
  const { t } = useI18n();
  const agentOptions = useMemo(
    () =>
      agents.length > 0
        ? agents.map((item) => ({
            value: item.name,
            label: item.name,
            title: item.description ?? item.name,
          }))
        : FALLBACK_AGENT_OPTIONS,
    [agents],
  );

  const statusTag =
    mode === 'mock'
      ? { text: t('演示模式'), color: 'gold' }
      : { ...CONNECTION_META[connection], text: t(CONNECTION_META[connection].text) };
  /**
   * 断开状态下，状态标签本身也当作重连入口（最不容易被忽略的那个位置）。
   * failed 尤其要给：那正是「已经停手、只能人来点」的状态。
   */
  const tagClickable = mode === 'websocket' && RECONNECTABLE_STATUSES.includes(connection);
  /** 按钮与提示语随状态变化：idle 是「连接」，error 还在自动重试，failed 已停手 */
  const reconnectTip =
    connection === 'failed'
      ? t('自动重连已停止，点击重新连接')
      : connection === 'error'
        ? t('连接异常，点击重连')
        : t('未连接，点击连接');

  /**
   * 副标题：紧凑形态里省掉 agent 名字 —— 它就在右边的下拉里，
   * 再写一遍在 480px 的面板里会把副标题挤成两行。
   */
  const subtitle = [
    messageCount > 0 ? t('{count} 条消息', { vars: { count: messageCount } }) : t('新会话'),
    compact ? '' : agent || t('未选择 agent'),
    latency !== undefined ? `${latency}ms` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const executorText = (() => {
    if (executorStatus === 'online') return t('分身在线');
    if (executorStatus === 'readying') return t('分身启动中');
    if (executorStatus === 'revoked') return t('分身已被接管');
    if (executorStatus === 'error') return t('分身启用失败');
    return t('开启数字分身');
  })();
  const executorHint = executorMessage || executorText;
  const executorDisabled =
    !digitalTwinEnabled || (connection !== 'connected' && !executorEnabled);

  return (
    <header className={`agent-header${compact ? ' agent-header-compact' : ''}`}>
      <div className="agent-header-left">
        <div className="agent-header-title">
          <div className="agent-header-name-row">
            <Text strong ellipsis className="agent-header-name">
              {title}
            </Text>
            {temporary ? (
              <Tag color="orange" variant="filled">
                {t('临时会话')}
              </Tag>
            ) : null}
          </div>
          <span className="agent-header-sub">{subtitle}</span>
        </div>
      </div>

      <Space size={8} wrap>
        {/* 状态标签：断开时说明会自动重试，且可以直接点它重连 */}
        <Tooltip
          title={
            mode === 'mock'
              ? t('当前是本地演示数据')
              : tagClickable
                ? `${t(CONNECTION_HINT[connection])}${t('（点击可重连）')}`
                : t(CONNECTION_HINT[connection])
          }
        >
          <Tag
            color={statusTag.color}
            className={`agent-status-tag${tagClickable ? ' agent-status-tag-clickable' : ''}`}
            onClick={tagClickable ? onReconnect : undefined}
          >
            {statusTag.text}
          </Tag>
        </Tooltip>
        {digitalTwinEnabled ? (
          <Tooltip title={executorHint}>
            <span className="agent-twin-control">
              <CloudServerOutlined className="agent-twin-icon" />
              <span className="agent-twin-label">{compact ? t('数字分身') : executorText}</span>
              <Switch
                size="small"
                checked={executorEnabled}
                loading={executorStatus === 'readying'}
                disabled={executorDisabled}
                onChange={onExecutorChange}
                aria-label={executorText}
              />
            </span>
          </Tooltip>
        ) : null}
        {/* 会话记录入口（新建 / 历史），由 AgentConversationPanel 提供 */}
        {temporary || observerMode ? null : conversationSlot}
        {/*
          断开入口：idle（未连接）、error（连接异常）、failed（自动重连已停手）都必须有，
          而且紧凑形态也要给 —— 缩成纯图标（约 32px）就不会把 60px 的顶栏挤换行。
          failed 状态下这是**唯一**的恢复路径，漏掉它用户就只能刷新页面。
        */}
        {mode === 'websocket' && RECONNECTABLE_STATUSES.includes(connection) ? (
          compact ? (
            <Tooltip title={reconnectTip}>
              <Button
                size="small"
                type="text"
                danger={connection !== 'idle'}
                icon={<ReloadOutlined />}
                onClick={onReconnect}
              />
            </Tooltip>
          ) : (
            <Button
              size="small"
              danger={connection !== 'idle'}
              icon={<ReloadOutlined />}
              onClick={onReconnect}
            >
              {connection === 'idle' ? t('连接') : t('重连')}
            </Button>
          )
        ) : null}
        <Select
          className={`agent-model-select${compact ? ' agent-model-select-compact' : ''}`}
          value={agent || undefined}
          onChange={onAgentChange}
          variant="borderless"
          popupMatchSelectWidth={260}
          placeholder={t('选择 agent')}
          options={agentOptions}
          disabled={observerMode}
        />
        {onOpenFiles ? (
          <Tooltip title={t('文件浏览')}>
            <Button type="text" icon={<FolderOpenOutlined />} onClick={onOpenFiles} />
          </Tooltip>
        ) : null}
        {/*
          紧凑形态把「对话参数 / 清空」收进一个更多菜单：
          480px 的面板里，四个按钮并排会顶到换行（顶栏变成两行）。
        */}
        {observerMode ? null : compact ? (
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                {
                  key: 'settings',
                  icon: <SettingOutlined />,
                  label: t('对话参数'),
                  onClick: onOpenSettings,
                },
                {
                  key: 'clear',
                  icon: <ClearOutlined />,
                  label: t('清空当前对话'),
                  onClick: onClear,
                },
              ],
            }}
          >
            <Button type="text" icon={<EllipsisOutlined />} />
          </Dropdown>
        ) : (
          <>
            <Tooltip title={t('对话参数')}>
              <Button type="text" icon={<SettingOutlined />} onClick={onOpenSettings} />
            </Tooltip>
            <Tooltip title={t('清空当前对话')}>
              <Button type="text" icon={<ClearOutlined />} onClick={onClear} />
            </Tooltip>
          </>
        )}
        {/* 紧凑形态里「新建对话」就在会话浮层顶部，顶栏不再放一个重复按钮 */}
        {compact || temporary || observerMode ? null : (
          <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>
            {t('新对话')}
          </Button>
        )}
      </Space>
    </header>
  );
};
