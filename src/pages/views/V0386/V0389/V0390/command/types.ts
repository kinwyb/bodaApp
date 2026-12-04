import type {RefObject} from 'react';
import type {KnitProcess} from '@/api';
import type {CommandContext, CommandFactory} from '@/components/commands';
import type {FilterTableApi} from '@/components/grid-table';

/** 列表命令能拿到的依赖（message / modal / tableRef 由 CommandBaseContext 提供） */
export type KnitProcessListDeps = {
    activeRow: KnitProcess | null;
    hasSelection: boolean;
    getSelectedRows: () => KnitProcess[];
    rows: KnitProcess[];
    tableRef: RefObject<FilterTableApi | null>;
    reload: () => Promise<void>;
    /** 打开详情页签（等价双击行） */
    openDetail: (row: KnitProcess) => void;
    /** 用选中的行切换启用状态 */
    setEnabled: (isEnable: 0 | 1) => Promise<void>;
};

export type KnitProcessListContext = CommandContext<KnitProcessListDeps>;
export type KnitProcessListFactory = CommandFactory<KnitProcessListContext>;

/** 详情命令的依赖：保存由表单组件自己实现，命令只转调 */
export type KnitProcessDetailDeps = {
    row: KnitProcess | null;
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

export type KnitProcessDetailContext = CommandContext<KnitProcessDetailDeps>;
export type KnitProcessDetailFactory = CommandFactory<KnitProcessDetailContext>;
