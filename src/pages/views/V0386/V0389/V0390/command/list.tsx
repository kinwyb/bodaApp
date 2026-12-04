import {CheckCircleOutlined, DeleteOutlined, EyeOutlined, StopOutlined, SyncOutlined} from '@ant-design/icons';
import {knitProcessApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {CommandItem} from '@/components/CommandBar';
import {createPageTranslator} from '@/i18n';
import {useCommands} from '@/components/commands';
import type {KnitProcessListContext, KnitProcessListFactory} from './types';

const t = createPageTranslator('V0386_V0389_V0390');

const deletePowerID = 'E498E3D0-6AFB-4C21-8F23-AA58A6786A33' //删除权限ID
const syncPowerID = '0E23406F-F87B-4A91-B731-F4C0AA85BABD' //同步权限ID
const enablePowerID = '4608794F-34D4-4E33-894C-512DB5A4A58C' //启用停用权限ID

/** 同步工艺：把勾选的工艺推到生产（旧站「同步工艺」，body 是 ID 数组） */
export const syncCommand: KnitProcessListFactory = ({getSelectedRows, message, reload}) => {
    const execute = async () => {
        const ids = getSelectedRows().map((row) => String(row.KnitProcessID));
        if (ids.length === 0) throw new Error(t('请先勾选工艺'));
        try {
            await knitProcessApi.syncToProduce(ids);
            void message.success(t('同步成功'));
            await reload();
        } catch (error) {
            const text = ErrorMessage(error, t('同步失败'));
            void message.error(text);
            throw new Error(text);
        }
    };
    return {
        key: 'sync',
        label: t('同步工艺'),
        icon: <SyncOutlined/>,
        disabled: getSelectedRows().length === 0,
        menuCode: syncPowerID,
        onClick: () => void execute().catch(() => {
        }),
        execute,
    };
};

/** 删除：旧站逐条删，这里同样逐条提交，中途失败保留已删结果 */
export const deleteCommand: KnitProcessListFactory = ({getSelectedRows, message, modal, reload}) => {
    const execute = async () => {
        const ids = getSelectedRows().map((row) => String(row.KnitProcessID));
        if (ids.length === 0) throw new Error(t('请先勾选工艺'));
        try {
            for (const id of ids) await knitProcessApi.del(id);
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
        disabled: getSelectedRows().length === 0,
        dividerBefore: true,
        waitConfirm: true,
        menuCode: deletePowerID,
        onClick: () => {
            const count = getSelectedRows().length;
            if (count === 0) {
                void message.warning(t('请先勾选工艺'));
                return;
            }
            modal.confirm({
                title: t('删除织造工艺'),
                content: t('确定删除选中的 {count} 条工艺吗？', {vars: {count: String(count)}}),
                okText: t('删除'),
                okButtonProps: {danger: true},
                cancelText: t('取消'),
                onOk: async () => {
                    await execute().catch(() => {
                    });
                },
            });
        },
        execute,
    };
};

/** 查看：打开详情页签（与双击行等价） */
export const viewCommand: KnitProcessListFactory = ({activeRow, openDetail, message}) => ({
    key: 'view',
    label: t('查看'),
    icon: <EyeOutlined/>,
    disabled: !activeRow,
    onClick: () => {
        if (!activeRow) {
            void message.warning(t('请先选中一条'));
            return;
        }
        openDetail(activeRow);
    },
});

/** 停用 / 启用：旧站是 split-button 下拉，这里用带子项的命令 */
export const enableCommand: KnitProcessListFactory = ({getSelectedRows, setEnabled, message}) => {
    const run = (value: 0 | 1) => {
        if (getSelectedRows().length === 0) {
            void message.warning(t('请先勾选工艺'));
            return;
        }
        void setEnabled(value);
    };
    return {
        key: 'enable',
        label: t('停用所选'),
        icon: <StopOutlined/>,
        danger: true,
        disabled: getSelectedRows().length === 0,
        dividerBefore: true,
        menuCode: enablePowerID,
        children: [
            {
                key: 'enable.on',
                label: t('启用'),
                icon: <CheckCircleOutlined/>,
                menuCode: enablePowerID,
                onClick: () => run(1),
            },
            {
                key: 'enable.off',
                label: t('停用所选'),
                icon: <StopOutlined/>,
                menuCode: enablePowerID,
                onClick: () => run(0),
            },
        ],
        onClick: () => run(0),
    };
};

const COMMANDS: KnitProcessListFactory[] = [
    viewCommand,
    deleteCommand,
    enableCommand,
    syncCommand,
];

export function useKnitProcessCommands(context: KnitProcessListContext): CommandItem[] {
    return useCommands(context, COMMANDS);
}
