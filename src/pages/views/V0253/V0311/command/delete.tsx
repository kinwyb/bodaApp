import {DeleteOutlined} from '@ant-design/icons';
import {ErrorMessage} from '@/api/request';
import {planOrderNodeApi} from '@/api/modules/plan/planOrderNode';
import {createPageTranslator} from '@/i18n';
import {emitActiveUIEvent} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {V0311_DELETE_POWER_ID} from './power';
import type {PlanOrderNodeCommandFactory} from './types';

const t = createPageTranslator('V0253_V0311');

/**
 * 删除：确认后删掉当前选中行（旧客户端 `delBtn_ItemClick`）。
 *
 * 纯确认动作 —— 提供 `execute` 与 `describeApproval`，分身模式下走审批框。
 */
export const deleteCommand: PlanOrderNodeCommandFactory = ({activeRow, message, modal, removeRow}) => {
    const targetId = (): string => toStringOrEmpty(activeRow?.PlanOrderNodeID);

    /** 真正的删除：真人确认与分身审批共用，失败向上抛 */
    const execute = async (): Promise<string> => {
        const row = activeRow;
        const id = targetId();
        if (!row || !id) throw new Error(t('没有选中行：先选中要删除的节点'));
        await planOrderNodeApi.del(id);
        removeRow(id);
        return `已删除订单 ${toStringOrEmpty(row.OrderCode)} 的节点信息`;
    };

    return {
        key: 'delete',
        label: t('删除'),
        icon: <DeleteOutlined/>,
        danger: true,
        disabled: !activeRow,
        menuCode: V0311_DELETE_POWER_ID,
        waitConfirm: true,
        onClick: () => {
            const row = activeRow;
            if (!row) {
                void message.warning(t('请先选中要删除的行'));
                return;
            }
            const orderCode = toStringOrEmpty(row.OrderCode);
            const id = targetId();
            modal.confirm({
                title: t('删除节点'),
                content: t('确定要删除[{orderCode}]节点信息？', {vars: {orderCode}}),
                okText: t('确认'),
                okButtonProps: {danger: true},
                cancelText: t('取消'),
                onCancel: () => {
                    emitActiveUIEvent('action.outcome', {
                        actionId: 'delete',
                        outcome: 'cancelled',
                        targetIds: [id],
                    });
                },
                onOk: async () => {
                    try {
                        const result = await execute();
                        emitActiveUIEvent('action.outcome', {
                            actionId: 'delete',
                            outcome: 'confirmed',
                            targetIds: [id],
                            message: result,
                        });
                        void message.success(result);
                    } catch (error) {
                        const reason = ErrorMessage(error, t('删除失败'));
                        emitActiveUIEvent('action.outcome', {
                            actionId: 'delete',
                            outcome: 'failed',
                            targetIds: [id],
                            message: reason,
                        });
                        void message.error(reason);
                        // 返回 rejected promise 让确认框保持打开，用户能看清失败原因
                        return Promise.reject(error);
                    }
                },
            });
        },
        execute,
        describeApproval: () => {
            const row = activeRow;
            if (!row) return null;
            const orderCode = toStringOrEmpty(row.OrderCode);
            return {
                title: t('删除节点'),
                summary: t('删除订单「{orderCode}」的计划节点信息，删除后不可恢复。', {vars: {orderCode}}),
                danger: true,
                target: {
                    rowId: targetId(),
                    订单号: orderCode,
                    款号: toStringOrEmpty(row.StyleCode),
                    物料编码: toStringOrEmpty(row.ProductCode),
                },
            };
        },
    };
};
