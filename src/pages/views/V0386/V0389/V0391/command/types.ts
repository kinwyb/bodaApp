import type {SewProcess} from '@/api';
import type {CommandContext, CommandFactory} from '@/components/commands';

/** 详情命令的依赖：保存由表单组件自己实现，命令只转调 */
export type SewProcessDetailDeps = {
    row: SewProcess | null;
    reload: () => Promise<void>;
    back: () => void;
    save: () => Promise<void>;
    /** 当前是否处于编辑态：一个命令按钮在「编辑 / 保存」之间切换 */
    editing: boolean;
    setEditing: (value: boolean) => void;
    /** 放弃本次未保存的编辑，回到加载时的数据 */
    cancelEdit: () => void;
    /** 打开复制工艺弹窗 */
    openCopy: () => void;
};

export type SewProcessDetailContext = CommandContext<SewProcessDetailDeps>;
export type SewProcessDetailFactory = CommandFactory<SewProcessDetailContext>;
