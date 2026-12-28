import {SyncOutlined} from '@ant-design/icons';
import {ErrorMessage} from '@/api/request';
import {planOrderNodeApi} from '@/api/modules/plan/planOrderNode';
import {createPageTranslator} from '@/i18n';
import {toStringOrEmpty} from '@/utils';
import type {PlanOrderNodeCommandFactory} from './types';

const t = createPageTranslator('V0253_V0311');

/**
 * 重新计算节点（旧客户端 `refreshNodeData_ItemClick`）。
 *
 * 按当前行的订单号重算，成功后只提示用户刷新 —— 旧客户端也不自动重查（见 C# 文案）。
 */
export const refreshNodeDataCommand: PlanOrderNodeCommandFactory = ({activeRow, message}) => {
    const execute = async (): Promise<string> => {
        const row = activeRow;
        if (!row) throw new Error(t('没有选中行：先选中要重新计算的节点'));
        const orderCode = toStringOrEmpty(row.OrderCode);
        if (!orderCode) throw new Error(t('当前行没有订单号，无法重新计算'));
        await planOrderNodeApi.refresh(orderCode);
        return t('节点数据已重新计算，请刷新加载最新数据');
    };

    return {
        key: 'refreshNodeData',
        label: t('重新计算节点'),
        icon: <SyncOutlined/>,
        disabled: !activeRow,
        dividerBefore: true,
        onClick: () => {
            void execute()
                .then((text) => {
                    void message.success(text);
                })
                .catch((error: unknown) => {
                    void message.error(ErrorMessage(error, t('重新计算失败')));
                });
        },
        execute,
    };
};
