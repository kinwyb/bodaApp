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
                                                      activeNode,
                                                      isRootSelected,
                                                      canDelete,
                                                      remove,
                                                  }) => ({
    key: 'delete',
    label: t('删除'),
    icon: <DeleteOutlined/>,
    danger: true,
    waitConfirm: true,
    disabled: !canDelete,
    onClick: () => {
        const name = toStringOrEmpty(activeNode?.MenuName);
        const key = activeNode && !isRootSelected ? menuKey(activeNode) : '';
        modal.confirm({
            icon: <ExclamationCircleOutlined/>,
            title: t('删除功能'),
            content: `是否确认删除[ ${name} ]?`,
            okText: t('确认删除'),
            cancelText: t('取消'),
            okButtonProps: {danger: true},
            onCancel: () => {
                emitActiveUIEvent('action.outcome', {
                    actionId: 'delete',
                    outcome: 'cancelled',
                    targetIds: key ? [key] : [],
                });
            },
            onOk: async () => {
                const result = await remove();
                emitActiveUIEvent('action.outcome', {
                    actionId: 'delete',
                    outcome: result.ok ? 'confirmed' : 'failed',
                    targetIds: key ? [key] : [],
                    message: result.message,
                });
            },
        });
    },
});
