import {useCallback, useState} from 'react';
import type {DyOrderList} from '@/api/schemas/plm/dyOrder.ts';
import type {DyOrderDialogKind, FormMode} from '../../types';

/**
 * 打样单的弹窗状态（单行弹窗 + 新增/编辑/复制表单）。
 *
 * 抽出来的理由：同一个菜单下有**两个页面实例**（列表页签、详情页签）都要开这同一批弹窗，
 * 状态机只该有一份。两个页面各自 `useDayangDialogState()`，再把返回值和
 * `<DyOrderDialogHost>` 拼起来即可，JSX 也只写一份。
 *
 * **目标行由页面决定**，不在这里：列表页取「最后点选的那行 / 勾选集合」，
 * 详情页取「当前这一张单」—— 那是页面的语义，不是弹窗的。
 */
export type DyOrderDialogState = {
    dialogKind: DyOrderDialogKind | null;
    dialogRow: DyOrderList | null;
    dialogRows: DyOrderList[];
    formOpen: boolean;
    formMode: FormMode;
    formRow: DyOrderList | null;
    /** 打开单行弹窗，对象是传进来的那一行；与单据无关的弹窗（权限设置）传 null */
    openDialog: (kind: DyOrderDialogKind, row: DyOrderList | null) => void;
    /** 打开按批量的弹窗（目前只有「指派 TD」） */
    openBatchDialog: (kind: DyOrderDialogKind, rows: DyOrderList[]) => void;
    closeDialog: () => void;
    openForm: (mode: FormMode, row: DyOrderList | null) => void;
    closeForm: () => void;
};

export function useDyOrderDialogState(): DyOrderDialogState {
    const [dialogKind, setDialogKind] = useState<DyOrderDialogKind | null>(null);
    const [dialogRow, setDialogRow] = useState<DyOrderList | null>(null);
    const [dialogRows, setDialogRows] = useState<DyOrderList[]>([]);

    const [formOpen, setFormOpen] = useState(false);
    const [formMode, setFormMode] = useState<FormMode>('add');
    const [formRow, setFormRow] = useState<DyOrderList | null>(null);

    // 全部用函数式更新、无依赖：页面把它们放进 useMemo/useCallback 依赖里时引用稳定
    const openDialog = useCallback((kind: DyOrderDialogKind, row: DyOrderList | null) => {
        setDialogKind(kind);
        setDialogRow(row);
        setDialogRows([]);
    }, []);

    const openBatchDialog = useCallback((kind: DyOrderDialogKind, rows: DyOrderList[]) => {
        setDialogKind(kind);
        setDialogRow(null);
        setDialogRows(rows);
    }, []);

    const closeDialog = useCallback(() => {
        setDialogKind(null);
        setDialogRow(null);
        setDialogRows([]);
    }, []);

    const openForm = useCallback((mode: FormMode, row: DyOrderList | null) => {
        setFormMode(mode);
        setFormRow(row);
        setFormOpen(true);
    }, []);

    const closeForm = useCallback(() => setFormOpen(false), []);

    return {
        dialogKind,
        dialogRow,
        dialogRows,
        formOpen,
        formMode,
        formRow,
        openDialog,
        openBatchDialog,
        closeDialog,
        openForm,
        closeForm,
    };
}
