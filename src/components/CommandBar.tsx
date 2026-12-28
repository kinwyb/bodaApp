import React, { useMemo } from 'react';
import { Button, Dropdown } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import type { MenuProps } from 'antd';
import { usePermission } from '@/store/permission-context';
import { AuthButton } from './Permission';
import type { CommandApprovalDraft } from './commandItem';
import type { UIActionParam } from '@/pages/agent/protocol';

export interface CommandItem {
  key: string;
  /** 按钮文字 */
  label: string;
  /** 按钮图标，建议 18px 左右的线性图标 */
  icon: React.ReactNode;
  /**
   * 该命令在系统菜单里声明的按钮名（如 新增 / 编辑 / 删除）。
   * 填了就按权限显隐，未声明则整个按钮不渲染。
   */
  permission?: string;
  /** 直接指定按钮 MenuCode，优先级高于 permission */
  menuCode?: string;
  danger?: boolean;
  disabled?: boolean;
  /**
   * 点下去只是**弹出确认框**，真正生效要等用户在界面上点确认。
   *
   * 目前只有界面桥读它（`bridged.ts` 用它把回执从「已执行」换成「已触发，等用户确认」）：
   * 界面上按钮本来就点了就弹框，不需要额外处理；但 agent 没有「点确认」这个动作，
   * 不说明白它会把「弹框了」当成「做完了」。
   */
  waitConfirm?: boolean;
  /** 是否在该按钮前插入竖分割线 */
  dividerBefore?: boolean;
  /**
   * 点击入口。
   *
   * `params` 只由界面桥在 agent 执行 `ui_act` 时传入（真人点击时为空）：
   * 需要用户在确认框里补填内容的命令，可以把对话里已经给过的值预填进输入框；
   * 确认仍由用户在弹窗上手动点，桥不会代点。
   */
  onClick?: (params?: Record<string, unknown>) => void;
  /**
   * 确认动作的纯执行入口（不含确认弹窗）。
   *
   * 真人点击仍走 `onClick`（弹窗 + 确认后执行）；分身模式审批通过后，
   * 页面桥直接调用这里，避免同一个操作让用户确认两次。
   * 失败时必须抛错，桥才能把具体原因回给模型。
   */
  execute?: (params?: Record<string, unknown>) => unknown | Promise<unknown>;
  /**
   * 分身模式下的审批描述。返回 null 表示该命令尚未迁移，继续走页面确认弹窗。
   *
   * 内容必须从当前真实选中行/表单值合成，不能让模型自己写目标。
   */
  describeApproval?: (params?: Record<string, unknown>) => CommandApprovalDraft | null;
  /**
   * 命令参数说明（会原样进入快照的 `actions[].params`）。
   *
   * 需要模型传值的确认动作在这里声明参数，例如取消订单的 `reason`；
   * 参数由 `ui_act` 的 `params` 传入：审批摘要展示、执行，以及非分身模式下的确认框预填，
   * 都用同一份值。
   */
  params?: UIActionParam[];
  /**
   * 下拉子项。**有这个字段就渲染成下拉按钮**，点击展开子命令；`onClick` 在这种情况下不生效
   * （主操作要显式放进 children，避免「点一下按钮」和「点一下菜单项」语义分叉）。
   *
   * 纯增量字段：不传的页面行为与原来完全一致。
   */
  children?: CommandItem[];
}

export interface CommandBarProps {
  /** 当前页面 View，用于解析按钮权限；不传则不过滤权限 */
  view?: string;
  items: CommandItem[];
  className?: string;
}

/**
 * 桌面端风格的命令条：图标在上、文字在下，图标加大，支持权限过滤。
 *
 * <CommandBar view={view} items={[
 *   { key: 'add', label: '新增', icon: <PlusOutlined />, permission: '新增', onClick },
 * ]} />
 */
export const CommandBar: React.FC<CommandBarProps> = ({ view, items, className }) => {
  const { actions } = usePermission();
  const actionItems = useMemo(() => (view ? actions.get(view) ?? [] : []), [actions, view]);

  const rendered = items.flatMap((item) => {
    const action = item.permission
      ? actionItems.find((entry) => entry.name === item.permission)
      : undefined;
    // 声明了权限名但菜单里没有对应按钮 → 视为无权限，整个按钮不渲染
    if (item.permission && !action && !item.menuCode) return [];

    const menuCode = item.menuCode ?? action?.menuCode;
    const parts: React.ReactNode[] = [];
    if (item.dividerBefore) {
      parts.push(<span key={`${item.key}-divider`} className="command-bar-divider" />);
    }

    /*
     * 下拉命令：按钮只负责展开菜单，真正的动作在子项里。
     *
     * 不用 antd 的 Dropdown.Button：它渲染的是横向双按钮，与 `.command-item` 的
     * 「图标上、文字下」竖排样式冲突（右半边箭头会矮一截）。普通 Button + Dropdown
     * 的视觉与其它命令完全一致，代价是「点按钮」变成「开菜单」，比 split-button 少一次误触。
     */
    if (item.children?.length) {
      const menuItems: MenuProps['items'] = item.children.map((child) => ({
        key: child.key,
        label: child.label,
        disabled: child.disabled,
        danger: child.danger,
      }));
      parts.push(
        <Dropdown
          key={item.key}
          trigger={['click']}
          disabled={item.disabled}
          menu={{
            items: menuItems,
            onClick: ({ key }) => {
              item.children?.find((child) => child.key === key)?.onClick?.();
            },
          }}
        >
          <Button
            className="command-item"
            type="text"
            icon={item.icon}
            danger={item.danger}
            disabled={item.disabled}
          >
            <span>
              {item.label}
              <DownOutlined style={{ fontSize: 9, marginLeft: 2 }} />
            </span>
          </Button>
        </Dropdown>,
      );
      return parts;
    }

    const common = {
      className: 'command-item',
      type: 'text' as const,
      icon: item.icon,
      danger: item.danger,
      disabled: item.disabled,
      // 不透传 React 的点击事件：onClick 的参数约定是 agent 的 ui_act.params
      onClick: () => item.onClick?.(),
    };
    parts.push(
      menuCode ? (
        <AuthButton key={item.key} menuCode={menuCode} {...common}>
          {item.label}
        </AuthButton>
      ) : (
        <Button key={item.key} {...common}>
          {item.label}
        </Button>
      ),
    );
    return parts;
  });

  return <div className={className ? `command-bar ${className}` : 'command-bar'}>{rendered}</div>;
};
