import {PlusOutlined} from '@ant-design/icons';
import type {DyOrderListCommandFactory} from '../types';

/** 新增打样单：不依赖选中行 */
export const addCommand: DyOrderListCommandFactory = ({openForm}) => ({
    key: 'add',
    label: '新增',
    icon: <PlusOutlined/>,
    onClick: () => openForm('add', null),
});
