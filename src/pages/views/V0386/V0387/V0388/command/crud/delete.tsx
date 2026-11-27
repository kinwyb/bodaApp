import {DeleteOutlined} from '@ant-design/icons';
import {dyOrderApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderListCommandFactory} from '../types';

/**
 * 删除。
 *
 * 旧系统没有二次确认，点了就删。这里补一个 `modal.confirm` —— 单据删掉不可恢复，
 * 加一次确认的收益远大于「少点一下」的便利。`waitConfirm` 让界面桥知道
 * 「弹框了不等于删完了」。
 */
export const deleteCommand: DyOrderListCommandFactory = ({activeRow, message, modal, reload}) => ({
    key: 'delete',
    label: '删除',
    icon: <DeleteOutlined/>,
    danger: true,
    disabled: !activeRow,
    waitConfirm: true,
    onClick: () => {
        if (!activeRow) {
            void message.warning('没选中数据');
            return;
        }
        const target = activeRow;
        modal.confirm({
            title: '删除打样单',
            content: `确定删除打样单「${target.StyleCode ?? ''}」吗？删除后不可恢复。`,
            okText: '删除',
            okButtonProps: {danger: true},
            cancelText: '取消',
            onOk: async () => {
                try {
                    await dyOrderApi.del(target.DyOrderID);
                    void message.success('删除成功');
                    await reload();
                } catch (error) {
                    void message.error(ErrorMessage(error, '删除失败'));
                }
            },
        });
    },
});
