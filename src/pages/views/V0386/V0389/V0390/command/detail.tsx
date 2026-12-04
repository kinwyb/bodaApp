import {ArrowLeftOutlined, CloseOutlined, CopyOutlined, EditOutlined, SaveOutlined} from '@ant-design/icons';
import type {CommandItem} from '@/components/CommandBar';
import {useCommands} from '@/components/commands';
import {createPageTranslator} from '@/i18n';
import type {KnitProcessDetailContext, KnitProcessDetailFactory} from './types';

const t = createPageTranslator('V0386_V0389_V0390');

const editPowerID = '7E03853D-B35B-4563-AC7B-D51D511C765D' //编辑权限

/**
 * 编辑 / 保存共用一个按钮：默认只读，点一下进入编辑态并放开表单与明细表；
 * 再点一下提交，保存成功才退回只读。校验失败时留在编辑态，用户改完接着存。
 */
const editCommand: KnitProcessDetailFactory = ({editing, setEditing, save, message}) => ({
    key: 'edit',
    label: editing ? t('保存') : t('编辑'),
    icon: editing ? <SaveOutlined/> : <EditOutlined/>,
    type: 'primary',
    dividerBefore: true,
    menuCode: editPowerID,
    onClick: () => {
        if (!editing) {
            setEditing(true);
            return;
        }
        void save()
            .then(() => setEditing(false))
            .catch((error: unknown) => {
                void message.error(String(error));
            });
    },
});

/** 取消编辑：只在编辑态出现；丢弃本地改动，不调保存接口 */
const cancelEditCommand: KnitProcessDetailFactory = ({editing, cancelEdit}) => (
    editing
        ? {
            key: 'cancelEdit',
            label: t('取消编辑'),
            icon: <CloseOutlined/>,
            onClick: cancelEdit,
        }
        : []
);

/** 复制工艺：打开弹窗选来源工艺，确认后由页面转调表单的 copyFrom */
const copyCommand: KnitProcessDetailFactory = ({openCopy}) => ({
    key: 'copy',
    label: t('复制工艺'),
    icon: <CopyOutlined/>,
    dividerBefore: true,
    menuCode: editPowerID,
    onClick: openCopy,
});

const backCommand: KnitProcessDetailFactory = ({back}) => ({
    key: 'back',
    label: t('返回列表'),
    icon: <ArrowLeftOutlined/>,
    onClick: back,
});

const COMMANDS: KnitProcessDetailFactory[] = [backCommand, copyCommand, editCommand, cancelEditCommand];

export function useKnitProcessDetailCommands(context: KnitProcessDetailContext): CommandItem[] {
    return useCommands(context, COMMANDS);
}
