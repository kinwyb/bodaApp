import {EditOutlined} from '@ant-design/icons';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';
import {assertFlowable} from './guards';

/**
 * 签字 / 取消签字。
 *
 * 序：发布 → 审核 → 签字 → 派工。所以签字要求「已审核且未派工」，
 * 派工之后要取消签字得先收回派工。
 */
export const signCommand: DyOrderListCommandFactory = ({activeRow, message, reload}) => {
    const run = async (isSign: boolean) => {
        const row = activeRow;
        if (!assertFlowable(row, 'sign', message)) return;
        try {
            await dyOrderFlowApi.sign(row.DyOrderID, isSign);
            void message.success(isSign ? '签字成功' : '取消签字成功');
            await reload();
        } catch (error) {
            void message.error(ErrorMessage(error, '操作失败'));
        }
    };

    return {
        key: 'sign',
        label: '签字',
        icon: <EditOutlined/>,
        disabled: !activeRow,
        children: [
            {key: 'sign.confirm', label: '签字', icon: null, onClick: () => void run(true)},
            {key: 'sign.cancel', label: '取消签字', icon: null, onClick: () => void run(false)},
        ],
    };
};
