import {
    CheckCircleOutlined,
    CloseOutlined,
    CopyOutlined,
    DeleteOutlined,
    EditOutlined,
    NumberOutlined,
    SafetyCertificateOutlined,
    SaveOutlined,
    UndoOutlined,
} from '@ant-design/icons';
import {sewProcessApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {CommandItem} from '@/components/CommandBar';
import {useCommands} from '@/components/commands';
import {createPageTranslator} from '@/i18n';
import {toStringOrEmpty} from '@/utils';
import type {SewProcessWorkListContext, SewProcessWorkListFactory} from './types';

const t = createPageTranslator('V0386_V0389_V0392');

const infoEditPowerID = '44C69312-4075-402F-94DD-5CD7D8256751' //明细编辑权限ID
const listEditPowerID = 'B6D78576-4DF0-4FD3-95D3-296B7A246362' //列表编辑权限ID
const workCompletePowerID = 'CDB80F42-D965-43FB-851C-A288DA6E3F84' //工序完成权限ID
const costCompletePowerID = 'D8339793-44C4-4C44-B70A-AA0F85906BA7' //工价完成权限ID
const deletePowerID = 'DFB039D3-FD18-432A-964A-D0B72E8111F4' //删除权限ID

const rowIDOf = (row: { SewProcessWorkID?: string | null } | null): string =>
    toStringOrEmpty(row?.SewProcessWorkID);

/** 复制：以当前行为样板新开一张单（旧站 type=add，保存时清主键） */
export const copyCommand: SewProcessWorkListFactory = ({activeRow, openDetail, message}) => ({
    key: 'copy',
    label: t('复制'),
    icon: <CopyOutlined/>,
    disabled: !activeRow,
    menuCode: infoEditPowerID,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t('请选择复制数据'));
            return;
        }
        openDetail(activeRow, true);
    },
});

/**
 * 编辑：进入行内编辑。
 *
 * 编辑是连续状态（换行会提交上一行并让新行接着编辑），所以只要处于编辑态，
 * 命令条上就只保留「保存 / 取消编辑」，不要再冒出第三个「编辑」。
 */
export const editCommand: SewProcessWorkListFactory = ({activeRow, editRowID, beginEdit}) => (
    editRowID
        ? []
        : {
            key: 'edit',
            label: t('编辑'),
            icon: <EditOutlined/>,
            disabled: !activeRow,
            onClick: beginEdit,
            dividerBefore: true,
            menuCode: listEditPowerID,
        }
);

/** 保存：只存工时 / 工价，不改「是否完成工价」 */
export const saveEditCommand: SewProcessWorkListFactory = ({editRowID, saveEdit, message}) => (
    editRowID
        ? {
            key: 'saveEdit',
            label: t('保存'),
            icon: <SaveOutlined/>,
            type: 'primary',
            menuCode: listEditPowerID,
            onClick: () => {
                void saveEdit().catch((error: unknown) => {
                    void message.error(String(error));
                });
            },
            execute: saveEdit,
        }
        : []
);

/** 取消编辑：恢复进入编辑前的工时 / 工价 */
export const cancelEditCommand: SewProcessWorkListFactory = ({editRowID, cancelEdit}) => (
    editRowID
        ? {
            key: 'cancelEdit',
            label: t('取消编辑'),
            icon: <CloseOutlined/>,
            onClick: cancelEdit,
        }
        : []
);

/** 保存完成工价：旧站主按钮；下拉里的「取消完成」是同一个业务的逆向操作 */
export const completeCostCommand: SewProcessWorkListFactory = (context) => {
    const {activeRow, patchRow, clearEdit, message, reload} = context;

    const complete = async (): Promise<void> => {
        if (!activeRow) throw new Error(t('请先选中一条'));
        if (!activeRow.WorkComplete) throw new Error(t('工序未完成'));
        if (activeRow.CostComplete) throw new Error(t('已完成了'));
        const id = rowIDOf(activeRow);
        try {
            await sewProcessApi.completeCost(id, String(activeRow.TotalGs ?? ''), String(activeRow.TotalGj ?? ''));
            patchRow(id, {CostComplete: true});
            clearEdit();
            void message.success(t('保存成功'));
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            throw new Error(text);
        }
    };

    const uncomplete = async (): Promise<void> => {
        if (!activeRow) throw new Error(t('请先选中一条'));
        if (!activeRow.WorkComplete) throw new Error(t('工序未完成'));
        if (!activeRow.CostComplete) throw new Error(t('工价未完成'));
        const id = rowIDOf(activeRow);
        try {
            await sewProcessApi.uncompleteCost(id);
            patchRow(id, {CostComplete: false});
            void message.success(t('取消成功'));
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, t('操作失败'));
            void message.error(text);
            throw new Error(text);
        }
    };

    return {
        key: 'completeCost',
        label: t('工价完成'),
        icon: <NumberOutlined/>,
        disabled: !activeRow,
        dividerBefore: true,
        menuCode: costCompletePowerID,
        children: [
            {
                key: 'completeCost.undo',
                label: t('取消完成'),
                icon: <UndoOutlined/>,
                menuCode: costCompletePowerID,
                onClick: () => void uncomplete().catch(() => {
                }),
                execute: uncomplete,
            },
        ],
        onClick: () => void complete().catch(() => {
        }),
        execute: complete,
    };
};

/** 工序完成 */
export const completeStepCommand: SewProcessWorkListFactory = ({activeRow, patchRow, message, reload}) => {
    const execute = async (): Promise<void> => {
        if (!activeRow) throw new Error(t('请先选中一条'));
        if (activeRow.WorkComplete) throw new Error(t('已完成了'));
        const id = rowIDOf(activeRow);
        try {
            await sewProcessApi.completeStep(id);
            patchRow(id, {WorkComplete: true});
            void message.success(t('确认成功'));
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, t('操作失败'));
            void message.error(text);
            throw new Error(text);
        }
    };
    return {
        key: 'completeStep',
        label: t('工序完成'),
        icon: <SafetyCertificateOutlined/>,
        disabled: !activeRow,
        menuCode: workCompletePowerID,
        onClick: () => void execute().catch(() => {
        }),
        execute,
    };
};

/** 复制单据编码（旧站每行后面的复制图标） */
export const copyCodeCommand: SewProcessWorkListFactory = ({activeRow, copyCode, message}) => ({
    key: 'copyCode',
    label: t('复制编码'),
    icon: <CheckCircleOutlined/>,
    disabled: !activeRow,
    dividerBefore: true,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t('请先选中一条'));
            return;
        }
        void copyCode();
    },
    execute: copyCode,
});

/** 删除：光标停在「先选中再删」，与旧站一致 */
export const deleteCommand: SewProcessWorkListFactory = ({activeRow, message, modal, reload}) => {
    const execute = async (): Promise<void> => {
        if (!activeRow) throw new Error(t('请先选中一条'));
        const id = rowIDOf(activeRow);
        try {
            await sewProcessApi.workDel(id);
            void message.success(t('删除成功'));
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, t('删除失败'));
            void message.error(text);
            throw new Error(text);
        }
    };
    return {
        key: 'delete',
        label: t('删除'),
        icon: <DeleteOutlined/>,
        danger: true,
        waitConfirm: true,
        dividerBefore: true,
        disabled: !activeRow,
        menuCode: deletePowerID,
        onClick: () => {
            if (!activeRow) {
                void message.warning(t('请先选中一条'));
                return;
            }
            modal.confirm({
                title: t('删除缝制工序'),
                content: t('确定删除工序 {code} 吗？', {vars: {code: rowIDOf(activeRow)}}),
                okText: t('删除'),
                okButtonProps: {danger: true},
                cancelText: t('取消'),
                onOk: () => execute().catch(() => {
                }),
            });
        },
        execute,
        describeApproval: () => {
            if (!activeRow) return null;
            const id = rowIDOf(activeRow);
            return {
                title: t('删除缝制工序'),
                summary: `删除缝制工序 ${id}，删除后不可恢复。`,
                danger: true,
                target: {
                    SewProcessWorkID: id,
                    StyleCode: toStringOrEmpty(activeRow.StyleCode),
                    SewProcessWorkName: toStringOrEmpty(activeRow.SewProcessWorkName),
                },
            };
        },
    };
};

const COMMANDS: SewProcessWorkListFactory[] = [
    copyCommand,
    editCommand,
    saveEditCommand,
    cancelEditCommand,
    completeCostCommand,
    completeStepCommand,
    copyCodeCommand,
    deleteCommand,
];

export function useSewProcessWorkCommands(context: SewProcessWorkListContext): CommandItem[] {
    return useCommands(context, COMMANDS);
}
