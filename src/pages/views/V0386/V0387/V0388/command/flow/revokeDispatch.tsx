import {RollbackOutlined} from '@ant-design/icons';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';

/** 收回派工：只有已派工的单据可点 */
export const revokeDispatchCommand: DyOrderListCommandFactory = ({activeRow, message, reload}) => ({
    key: 'revokeDispatch',
    label: '收回派工',
    icon: <RollbackOutlined/>,
    disabled: !activeRow?.IsDispatch,
    onClick: async () => {
        if (!activeRow) {
            void message.warning('没选中数据');
            return;
        }
        if (!activeRow.IsDispatch) {
            void message.warning('打样单未派工');
            return;
        }
        try {
            await dyOrderFlowApi.revokeDispatch(activeRow.DyOrderID);
            void message.success('收回成功');
            await reload();
        } catch (error) {
            void message.error(ErrorMessage(error, '收回失败'));
        }
    },
});
