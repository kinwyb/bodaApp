import {ArrowLeftOutlined} from '@ant-design/icons';
import type {DyOrderDetailCommandFactory} from '../detailTypes';

/**
 * 返回列表页签。
 *
 * 只切页签、不关闭详情 —— 用户常在两三条记录之间来回看（同 `TabsApi.openView` 的语义）。
 */
export const backCommand: DyOrderDetailCommandFactory = ({back}) => ({
    key: 'back',
    label: '返回列表',
    icon: <ArrowLeftOutlined/>,
    onClick: () => back(),
});
