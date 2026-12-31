import {DeleteOutlined, ExclamationCircleOutlined} from '@ant-design/icons';
import {powerApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {createPageTranslator} from '@/i18n';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import {isBlank, toStringOrEmpty} from '@/utils';
import type {UserCommandFactory} from './types';

const t = createPageTranslator('V0017_V0037');

/**
 * 删除用户（旧客户端 `delUserBtn_ItemClick`）：
 * 确认框「确认要删除用户[工号]?」→ `userAccountDel` → 重新取列表。
 *
 * 点按钮只弹确认框，真实按下的结果以 `action.outcome` 事件上报；
 * `waitConfirm` 让界面桥知道回执是「已触发」而不是「已完成」。
 */
export const deleteCommand: UserCommandFactory = ({modal, message, activeRow, reload}) => {
    const targetOf = () => {
        if (!activeRow) return null;
        const userID = toStringOrEmpty(activeRow.UserID).trim();
        if (isBlank(userID)) return null;
        return {
            userID,
            userNo: toStringOrEmpty(activeRow.UserNo).trim() || userID,
        };
    };

    /** 真正的删除：真人确认与分身审批共用，失败向上抛 */
    const execute = async (): Promise<void> => {
        const target = targetOf();
        if (!target) throw new Error(t('请先选中要删除的用户'));
        try {
            await powerApi.deleteUserAccount(target.userID);
        } catch (error) {
            const reason = ErrorMessage(error, t('用户删除失败'));
            emitActiveUIEvent('action.outcome', {
                actionId: 'delete',
                outcome: 'failed',
                targetIds: [target.userID],
                message: reason,
            });
            throw new Error(reason);
        }
        emitActiveUIEvent('action.outcome', {
            actionId: 'delete',
            outcome: 'confirmed',
            targetIds: [target.userID],
            message: t('删除成功'),
        });
        await reload();
    };

    return {
        key: 'delete',
        label: t('删除'),
        icon: <DeleteOutlined/>,
        danger: true,
        waitConfirm: true,
        disabled: !activeRow,
        onClick: () => {
            const target = targetOf();
            if (!target) {
                void message.warning(t('请先选中要删除的用户'));
                return;
            }
            modal.confirm({
                icon: <ExclamationCircleOutlined/>,
                title: t('删除用户'),
                content: t('确认要删除用户[{userNo}]?', {vars: {userNo: target.userNo}}),
                okText: t('确认删除'),
                cancelText: t('取消'),
                okButtonProps: {danger: true},
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'delete',
                        outcome: 'cancelled',
                        targetIds: [target.userID],
                    });
                },
                onOk: async () => {
                    try {
                        await execute();
                        void message.success(t('删除成功'));
                    } catch (error) {
                        void message.error(error instanceof Error ? error.message : t('用户删除失败'));
                        // 返回 rejected promise 让确认框保持打开，用户能看清失败原因
                        return Promise.reject(error);
                    }
                },
            });
        },
        execute,
        describeApproval: () => {
            const target = targetOf();
            if (!target) return null;
            return {
                title: t('删除用户'),
                summary: t('删除用户「{userNo}」（用户ID：{userID}），删除后不可恢复。', {
                    vars: {userNo: target.userNo, userID: target.userID},
                }),
                danger: true,
                target: {用户账户: target.userNo, 用户ID: target.userID},
            };
        },
    };
};
