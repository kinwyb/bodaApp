import type {Part} from '@/api';
import type {CommandContext, CommandFactory} from '@/components/commands';
import type {PartFormMode} from '../types';

/**
 * 部位档案命令条的依赖。
 *
 * `message` / `modal` 由通用层 `CommandBaseContext` 提供，这里只声明本页需要的：
 * 选中行、重查、打开弹窗。
 */
export type PartCommandDeps = {
    /** 当前激活行（鼠标最后点选 / 键盘移动到的行），没有则为 null */
    activeRow: Part | null;
    /** 是否有选中行，驱动按钮 disabled */
    hasSelection: boolean;
    /** 当前选中的全部行：删除按勾选批量提交 */
    getSelectedRows: () => Part[];
    /** 按当前查询条件重新加载列表 */
    reload: () => Promise<void>;
    /** 打开新增 / 编辑弹窗（mode 语义见 PartFormMode） */
    openForm: (mode: PartFormMode, record: Part | null) => void;
};

export type PartCommandContext = CommandContext<PartCommandDeps>;
export type PartCommandFactory = CommandFactory<PartCommandContext>;
