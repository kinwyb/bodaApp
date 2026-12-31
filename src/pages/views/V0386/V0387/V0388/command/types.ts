import type {RefObject} from 'react';
import type {UserInfo} from '@/api/modules/login';
import type {CommandContext, CommandFactory} from '@/components/commands';
import type {FilterTableApi} from '@/components/grid-table';
import type {DyOrderDialogKind, FormMode} from '../types';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

/**
 * 命令能拿到的全部依赖。
 *
 * 只放**命令真的要用**的东西：页面状态、重新加载。
 * `message` / `modal` / `tableRef` 由 `CommandBaseContext` 提供，不在这里重复声明
 * （这里的 `tableRef` 只是把它收窄成 FilterTableApi）。
 *
 * 打开表单 / 弹窗的入口在对应批次接入命令时再加，避免留下「声明了但没人用」的字段。
 */
export type DyOrderListCommandDeps = {
    /** 最后点选的那一行：所有单行命令的对象。**不是**勾选集合 */
    activeRow: DyOrderList | null;
    /** 有无选中行，用来算 disabled */
    hasSelection: boolean;
    /** 勾选的行：唯一消费者是「指派 TD」（旧系统就是这样） */
    getSelectedRows: () => DyOrderList[];
    /** 当前列表数据：导出、以及「列表为空时禁用导出」用 */
    rows: DyOrderList[];
    userInfo: UserInfo | null;
    tableRef: RefObject<FilterTableApi | null>;
    /**
     * 写完数据后重新加载。
     *
     * 命令只管「改完让页面自己拉一遍」，不关心是列表还是详情页签：
     * 列表页传 `loadData`，详情页签传「重拉这张单」。
     */
    reload: () => Promise<void>;
    /** 打开新增 / 编辑 / 复制表单 */
    openForm: (mode: FormMode, row: DyOrderList | null) => void;
    /** 打开某个单行弹窗（没有选中行时内部会提示并忽略；权限设置与单据无关，不要求选中行） */
    openDialog: (kind: DyOrderDialogKind) => void;
};

export type DyOrderListCommandContext = CommandContext<DyOrderListCommandDeps>;

export type DyOrderListCommandFactory = CommandFactory<DyOrderListCommandContext>;
