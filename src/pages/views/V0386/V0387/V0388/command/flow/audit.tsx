import {AuditOutlined} from '@ant-design/icons';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';
import {assertFlowable} from './guards';

/**
 * 审核 / 取消审核。
 *
 * 做成下拉：主操作是审核，取消审核是反向操作，放一起避免误点。
 * 两道闸门（先发布才能审核、已签字不能再审核）见 `guards.ts`。
 */
export const auditCommand: DyOrderListCommandFactory = ({activeRow, message, reload}) => {
    const run = async (isAudit: boolean) => {
        const row = activeRow;
        if (!assertFlowable(row, 'audit', message)) return;
        try {
            await dyOrderFlowApi.audit(row.DyOrderID, isAudit);
            void message.success(isAudit ? '审核成功' : '取消审核成功');
            await reload();
        } catch (error) {
            void message.error(ErrorMessage(error, '操作失败'));
        }
    };

    return {
        key: 'audit',
        label: '审核',
        icon: <AuditOutlined/>,
        disabled: !activeRow,
        dividerBefore: true,
        children: [
            {key: 'audit.confirm', label: '审核', icon: null, onClick: () => void run(true)},
            {key: 'audit.cancel', label: '取消审核', icon: null, onClick: () => void run(false)},
        ],
    };
};
