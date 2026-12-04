import {
    ArrowLeftOutlined,
    CloseOutlined,
    EditOutlined,
    EyeOutlined,
    SaveOutlined,
    SnippetsOutlined,
} from '@ant-design/icons';
import type {CommandItem} from '@/components/CommandBar';
import {useCommands} from '@/components/commands';
import {createPageTranslator} from '@/i18n';
import type {SewProcessWorkDetailContext, SewProcessWorkDetailFactory} from './types';

const t = createPageTranslator('V0386_V0389_V0392');

const editPowerID = '44C69312-4075-402F-94DD-5CD7D8256751' //编辑权限ID

/**
 * 编辑 / 保存共用一个按钮：默认只读，点一下进入编辑态并放开工艺名称与四组工序表；
 * 再点一下提交，保存成功才退回只读。
 */
const editCommand: SewProcessWorkDetailFactory = ({editing, setEditing, save, message}) => ({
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
const cancelEditCommand: SewProcessWorkDetailFactory = ({editing, cancelEdit}) => (
    editing
        ? {
            key: 'cancelEdit',
            label: t('取消编辑'),
            icon: <CloseOutlined/>,
            onClick: cancelEdit,
        }
        : []
);

/** 预览：把四组工序合到一张表里看，并可导出 */
const previewCommand: SewProcessWorkDetailFactory = ({openPreview}) => ({
    key: 'preview',
    label: t('预览'),
    icon: <EyeOutlined/>,
    onClick: openPreview,
    dividerBefore: true,
});

/** 粘贴工序：按单据编码把另一条工序的四组明细搬过来 */
const pasteCommand: SewProcessWorkDetailFactory = ({openPaste}) => ({
    key: 'paste',
    label: t('粘贴工序'),
    icon: <SnippetsOutlined/>,
    dividerBefore: true,
    menuCode: editPowerID,
    onClick: openPaste,
});

const backCommand: SewProcessWorkDetailFactory = ({back}) => ({
    key: 'back',
    label: t('返回列表'),
    icon: <ArrowLeftOutlined/>,
    onClick: back,
});

const COMMANDS: SewProcessWorkDetailFactory[] = [
    backCommand,
    previewCommand,
    pasteCommand,
    editCommand,
    cancelEditCommand,
];

export function useSewProcessWorkDetailCommands(context: SewProcessWorkDetailContext): CommandItem[] {
    return useCommands(context, COMMANDS);
}
