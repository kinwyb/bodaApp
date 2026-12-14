import type {CommandContext, CommandFactory} from '@/components/commands';

/** 列表命令依赖：只做「创建」和「刷新」，编辑 / 删除在卡片上（旧站也是行内按钮） */
export type StyleListCommandDeps = {
    /** 打开一张空白的详情页签（type=add） */
    openCreate: () => void;
    /** 按当前条件重查 */
    reload: () => Promise<void>;
};

export type StyleListCommandContext = CommandContext<StyleListCommandDeps>;
export type StyleListCommandFactory = CommandFactory<StyleListCommandContext>;

/** 详情命令依赖：编辑 / 保存是同一个按钮，复制是只读态才有 */
export type StyleDetailCommandDeps = {
    editing: boolean;
    saving: boolean;
    hasStyleID: boolean;
    back: () => void;
    startEdit: () => void;
    cancelEdit: () => void;
    save: () => Promise<void>;
    copy: () => void;
};

export type StyleDetailCommandContext = CommandContext<StyleDetailCommandDeps>;
export type StyleDetailCommandFactory = CommandFactory<StyleDetailCommandContext>;
