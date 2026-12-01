/**
 * 数字分身观测台底部状态条。
 *
 * 分身模式没有输入框，但仍需要把当前任务流的 token 消耗留在固定位置；
 * 用量明细继续复用 AgentTokenMeter，悬停即可查看输入、输出与缓存命中。
 */

import React from 'react';
import type { AgentTokenUsage } from '../types';
import { useI18n } from '@/i18n/context';
import { AgentTokenMeter } from './AgentTokenMeter';

export const AgentTwinStatusBar: React.FC<{ usage?: AgentTokenUsage }> = ({ usage }) => {
  const { t } = useI18n();

  return (
    <footer className="agent-twin-status-bar" aria-label={t('Token 用量')}>
      <span className="agent-twin-status-label">{t('Token 用量')}</span>
      {usage ? (
        <AgentTokenMeter usage={usage} />
      ) : (
        <span className="agent-twin-status-empty">{t('暂无数据')}</span>
      )}
    </footer>
  );
};

AgentTwinStatusBar.displayName = 'AgentTwinStatusBar';
