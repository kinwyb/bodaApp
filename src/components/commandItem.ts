import type {CommandItem} from './CommandBar';

/** 分身审批要展示给用户的摘要；与桥的 `UIActionApprovalDraft` 结构一致 */
export type CommandApprovalDraft = {
  title?: string;
  summary: string;
  danger?: boolean;
  target?: Record<string, unknown>;
};

/** 按动作 ID 取审批描述；未迁移或当前无法描述时返回 null */
export function approvalForCommand(
  commands: CommandItem[],
  actionId: string,
  params?: Record<string, unknown>,
): CommandApprovalDraft | null {
  const item = commands.find((command) => command.key === actionId);
  return item?.describeApproval?.(params) ?? null;
}

/**
 * 执行一条命令按钮。
 *
 * - 审批放行：直接走 `execute`，跳过确认弹窗；
 * - 真人点击 / 未迁移：走 `onClick`，保持原有确认体验；非分身模式下把 agent 的
 *   `params` 一并交给它，带输入的确认框据此预填（确认仍由用户手动点）；
 * - 旧 `waitConfirm` 路径：回执明确“只是弹了框、尚未生效”。
 */
export function runCommandItem(
  item: CommandItem,
  ctx?: {approved?: boolean; params?: Record<string, unknown>},
): unknown {
  if (ctx?.approved) {
    // 审批已经过了；缺执行入口时必须报错，绝不能退回去再弹一个确认框。
    if (!item.execute) throw new Error(`命令「${item.label}」已审批但缺少执行入口`);
    return item.execute(ctx.params);
  }
  item.onClick?.(ctx?.params);
  if (item.waitConfirm && !ctx?.approved) {
    /*
     * 非分身模式下用户要在页面确认框里自己点确认（这是硬性要求），但对话里已经给过的
     * 输入值会带进弹窗预填，所以回执里告诉模型别再让用户重填一遍。
     */
    const preset = ctx?.params && Object.keys(ctx.params).length > 0
      ? '本次传入的参数已带入确认框，用户可直接确认或修改；'
      : '';
    return `「${item.label}」已触发，但还没有生效：界面上弹出了确认框，用户点「确认」之后才会执行。`
      + preset
      + '不要重复调用这条命令；结果以稍后重新 ui_observe / 读表格为准';
  }
  return `已执行：${item.label}`;
}
