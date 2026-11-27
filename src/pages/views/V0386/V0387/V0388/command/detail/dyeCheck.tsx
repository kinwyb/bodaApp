import {MedicineBoxOutlined} from '@ant-design/icons';
import type {DyOrderDetailCommandFactory} from '../detailTypes';

/**
 * 染色师傅意见（详情页专属）。
 *
 * 旧系统无条件显示这个按钮；这里也一直显示——是否已有意见由弹窗自己查详情决定。
 */
export const dyeCheckCommand: DyOrderDetailCommandFactory = ({activeRow, openDialog, message}) => ({
    key: 'dyeCheck',
    label: '染色师傅意见',
    icon: <MedicineBoxOutlined/>,
    disabled: !activeRow,
    dividerBefore: true,
    onClick: () => {
        if (!activeRow) {
            void message.warning('这张单的详情还没加载完');
            return;
        }
        openDialog('dyeCheck');
    },
});
