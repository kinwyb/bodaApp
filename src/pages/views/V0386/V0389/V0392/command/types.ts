import type {RefObject} from 'react';
import type {SewProcessWork} from '@/api';
import type {CommandContext, CommandFactory} from '@/components/commands';
import type {FilterTableApi} from '@/components/grid-table';

/** 列表命令能拿到的依赖（message / modal / tableRef 由 CommandBaseContext 提供） */
export type SewProcessWorkListDeps = {
    activeRow: SewProcessWork | null;
    hasSelection: boolean;
    getSelectedRows: () => SewProcessWork[];
    rows: SewProcessWork[];
    tableRef: RefObject<FilterTableApi | null>;
    reload: () => Promise<void>;
    /** 打开详情页签；copy=true 是「复制成新单」 */
    openDetail: (row: SewProcessWork, copy?: boolean) => void;
    /** 正在行内编辑工时 / 工价的那一行 */
    editRowID: string;
    /** 进入行内编辑（记下原值，取消时恢复） */
    beginEdit: () => void;
    /** 保存行内改动（只存工时 / 工价，不改变完成状态） */
    saveEdit: () => Promise<void>;
    /** 放弃行内改动，恢复进入编辑前的值 */
    cancelEdit: () => void;
    /** 退出行内编辑（保存完成工价后调用，不回滚） */
    clearEdit: () => void;
    /** 改完行内工时 / 工价后同步列表里的那一行 */
    patchRow: (id: string, patch: Partial<SewProcessWork>) => void;
    /** 复制当前行的单据编码到剪贴板 */
    copyCode: () => Promise<void>;
};

export type SewProcessWorkListContext = CommandContext<SewProcessWorkListDeps>;
export type SewProcessWorkListFactory = CommandFactory<SewProcessWorkListContext>;

/** 详情命令的依赖：保存由表单组件自己实现，命令只转调 */
export type SewProcessWorkDetailDeps = {
    row: SewProcessWork | null;
    reload: () => Promise<void>;
    back: () => void;
    save: () => Promise<void>;
    /** 当前是否处于编辑态：一个命令按钮在「编辑 / 保存」之间切换 */
    editing: boolean;
    setEditing: (value: boolean) => void;
    /** 放弃本次未保存的编辑，回到加载时的数据 */
    cancelEdit: () => void;
    /** 打开预览弹窗 */
    openPreview: () => void;
    /** 打开「粘贴工序」弹窗（按单据编码复制另一条工序的明细） */
    openPaste: () => void;
};

export type SewProcessWorkDetailContext = CommandContext<SewProcessWorkDetailDeps>;
export type SewProcessWorkDetailFactory = CommandFactory<SewProcessWorkDetailContext>;
