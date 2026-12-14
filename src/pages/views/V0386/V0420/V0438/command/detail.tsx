import {ArrowLeftOutlined, CloseOutlined, CopyOutlined, EditOutlined, SaveOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {CommandItem} from '@/components/CommandBar';
import {useCommands} from '@/components/commands';
import type {StyleDetailCommandContext, StyleDetailCommandFactory} from './types';
import {PLMStyleEditPowerID} from '../types';

const t = createPageTranslator('V0386_V0420_V0438');

/** 返回列表：详情是独立页签，返回到列表页签（没有列表页签就开一个） */
const backCommand: StyleDetailCommandFactory = ({back}) => ({
    key: 'back',
    label: t('返回列表'),
    icon: <ArrowLeftOutlined/>,
    onClick: back,
});

/**
 * 编辑 / 保存：同一个按钮。
 *
 * 只读态点一下放开表单与颜色 / 尺码表；编辑态点一下提交，保存成功才退回只读。
 * 校验失败留在编辑态，用户改完接着存。
 */
const editSaveCommand: StyleDetailCommandFactory = ({editing, saving, startEdit, save, message}) => ({
    key: 'editSave',
    label: editing ? t('保存') : t('编辑'),
    icon: editing ? <SaveOutlined/> : <EditOutlined/>,
    type: 'primary',
    dividerBefore: true,
    disabled: saving,
    menuCode: PLMStyleEditPowerID,
    onClick: () => {
        if (!editing) {
            startEdit();
            return;
        }
        void save().catch((error: unknown) => {
            void message.error(error instanceof Error ? error.message : String(error));
        });
    },
});

/** 取消编辑：只在编辑态出现，丢弃本地改动（不调保存接口） */
const cancelEditCommand: StyleDetailCommandFactory = ({editing, cancelEdit}) => (
    editing
        ? {
            key: 'cancelEdit',
            label: t('取消'),
            icon: <CloseOutlined/>,
            onClick: cancelEdit,
            menuCode: PLMStyleEditPowerID,
        }
        : []
);

/**
 * 复制款式：把当前款式抄一份成新款式（StyleID 与明细行的身份字段清空），
 * 页面进入编辑态，保存后生成一条新记录（旧站 `copyStyleCode` 同此行为）。
 */
const copyCommand: StyleDetailCommandFactory = ({editing, hasStyleID, copy}) => (
    hasStyleID && !editing
        ? {
            key: 'copy',
            label: t('复制'),
            icon: <CopyOutlined/>,
            onClick: copy,
            menuCode: PLMStyleEditPowerID,
        }
        : []
);

const COMMANDS: StyleDetailCommandFactory[] = [
    backCommand,
    editSaveCommand,
    cancelEditCommand,
    copyCommand,
];

export function useStyleDetailCommands(context: StyleDetailCommandContext): CommandItem[] {
    return useCommands(context, COMMANDS);
}
