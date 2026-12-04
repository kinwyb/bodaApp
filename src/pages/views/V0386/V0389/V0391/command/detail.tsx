import {ArrowLeftOutlined, CloseOutlined, CopyOutlined, EditOutlined, SaveOutlined} from '@ant-design/icons';
import type {CommandItem} from '@/components/CommandBar';
import {useCommands} from '@/components/commands';
import {createPageTranslator} from '@/i18n';
import type {SewProcessDetailContext, SewProcessDetailFactory} from './types';

const t = createPageTranslator('V0386_V0389_V0391');

const editPowerID = '1E27D6FB-223E-4D43-BF76-D7DE945BFE97' //编辑权限ID

/**
 * 编辑 / 保存共用一个按钮：默认只读，点一下进入编辑态并放开 BOM 与工序表；
 * 再点一下提交，保存成功才退回只读。校验失败时留在编辑态，用户改完接着存。
 */
const editCommand: SewProcessDetailFactory = ({editing, setEditing, save, message}) => ({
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
    execute: async () => {
        if (!editing) {
            setEditing(true);
            return '已进入编辑态；改完后再次执行 edit 保存';
        }
        await save();
        setEditing(false);
        return '已保存';
    },
});

/** 取消编辑：只在编辑态出现；丢弃本地改动，不调保存接口 */
const cancelEditCommand: SewProcessDetailFactory = ({editing, cancelEdit}) => (
    editing
        ? {
            key: 'cancelEdit',
            label: t('取消编辑'),
            icon: <CloseOutlined/>,
            onClick: cancelEdit,
        }
        : []
);

/** 复制工艺：打开弹窗选来源工艺，确认后由页面转调表单的 copyMaterialsFrom */
const copyCommand: SewProcessDetailFactory = ({openCopy}) => ({
    key: 'copy',
    label: t('复制工艺'),
    icon: <CopyOutlined/>,
    dividerBefore: true,
    menuCode: editPowerID,
    onClick: openCopy,
});

const backCommand: SewProcessDetailFactory = ({back}) => ({
    key: 'back',
    label: t('返回列表'),
    icon: <ArrowLeftOutlined/>,
    onClick: back,
});

const COMMANDS: SewProcessDetailFactory[] = [backCommand, copyCommand, editCommand, cancelEditCommand];

export function useSewProcessDetailCommands(context: SewProcessDetailContext): CommandItem[] {
    return useCommands(context, COMMANDS);
}
