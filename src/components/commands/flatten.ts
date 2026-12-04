import type {CommandItem} from '@/components/CommandBar';
import type {UIBridgeHandler} from "@/pages/agent/ui-bridge";
import {runCommandItem} from '@/components/commandItem';

/**
 * 命令条 → 叶子命令。
 *
 * 界面桥不认「容器」：审核 / 签字 / 辅助功能这类下拉本身没有动作，
 * 直接把它们当 action 扔给模型，模型会试图「执行辅助功能」。所以只把真正能点的子项交出去。
 *
 * **父级禁用会传给子项**：下拉本身 disabled 时用户根本展不开，子项也就点不到。
 * 不继承的话，桥会给出十几个「看起来可用」的子命令，模型点一条、被内部守卫
 * 用一句 `message.warning('没选中数据')` 拦下 —— 而那句提示模型看不到。
 *
 * 列表桥（`../bridged.ts`）与详情桥（`../models/detail/detailBridge.ts`）共用这一个实现 ——
 * 「页面上的按钮」长什么样，两边必须是同一条规则。
 */
export function flattenCommands(items: CommandItem[], inheritedDisabled = false): CommandItem[] {
    return items.flatMap((item) => {
        const disabled = inheritedDisabled || Boolean(item.disabled);
        if (item.children?.length) return flattenCommands(item.children, disabled);
        // 没有继承到禁用时原样返回：CommandItem 可能带图标等字段，不必复制
        return disabled === Boolean(item.disabled) ? [item] : [{...item, disabled}];
    });
}

/**
 * 命令行执行handler
 * @param commands
 * @param handler
 */
export function flattenCommandsHandler(commands: CommandItem[], handler: Record<string, UIBridgeHandler>) {
    flattenCommands(commands).forEach((item) => {
        handler[item.key] = (params, execCtx) => {
            const latest = flattenCommands(commands).find((command) => command.key === item.key);
            if (!latest) throw new Error(`「${item.label}」当前不存在`);
            if (!latest.onClick && !latest.execute) throw new Error(`「${item.label}」当前不可执行`);
            return runCommandItem(latest, {...execCtx, params});
        };
    });
}
