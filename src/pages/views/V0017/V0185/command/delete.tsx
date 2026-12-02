import {DeleteOutlined, ExclamationCircleOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {menuKey} from '../menuTree';
import type {MenuCommandFactory} from './types';

const t = createPageTranslator('V0017_V0185');

/**
 * 删除：删掉树上当前选中的功能（旧客户端 `delBtn_ItemClick`）。
 * 确认文案沿用旧客户端「是否确认删除[ 名称 ]?」，`waitConfirm` 让界面桥知道这条命令只弹框、
 * 真实结果以 `action.outcome` 事件为准。
 */
export const deleteCommand: MenuCommandFactory = ({
                                                      modal,
                                                      message,
                                                      activeNode,
                                                      isRootSelected,
                                                      canDelete,
                                                      remove,
                                                  }) => {
    const targetOf = () => {
        const key = activeNode && !isRootSelected ? menuKey(activeNode) : '';
        if (!key) return null;
        return {key, name: toStringOrEmpty(activeNode?.MenuName)};
    };

    const execute = async () => {
        const target = targetOf();
        if (!target) throw new Error(t('请先在功能树上选中一个要删除的功能'));
        const result = await remove();
        emitActiveUIEvent('action.outcome', {
            actionId: 'delete',
            outcome: result.ok ? 'confirmed' : 'failed',
            targetIds: [target.key],
            message: result.message,
        });
        if (!result.ok) throw new Error(result.message || t('删除失败'));
    };

    return {
        key: 'delete',
        label: t('删除'),
        icon: <DeleteOutlined/>,
        danger: true,
        waitConfirm: true,
        disabled: !canDelete,
        onClick: () => {
            const target = targetOf();
            if (!target) {
                void message.warning(t('请先在功能树上选中一个要删除的功能'));
                return;
            }
            modal.confirm({
                icon: <ExclamationCircleOutlined/>,
                title: t('删除功能'),
                content: `是否确认删除[ ${target.name} ]?`,
                okText: t('确认删除'),
                cancelText: t('取消'),
                okButtonProps: {danger: true},
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'delete',
                        outcome: 'cancelled',
                        targetIds: [target.key],
                    });
                },
                onOk: async () => {
                    await execute().catch(() => {});
                },
            });
        },
        execute,
        describeApproval: () => {
            const target = targetOf();
            if (!target) return null;
            return {
                title: t('删除功能'),
                summary: `删除功能「${target.name || target.key}」，删除后不可恢复。`,
                danger: true,
                target: {功能名称: target.name || '—', 功能标识: target.key},
            };
        },
    };
};
