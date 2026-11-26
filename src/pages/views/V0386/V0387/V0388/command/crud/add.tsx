import {PlusOutlined} from '@ant-design/icons';
import type {DayangCommandFactory} from '../types';

/** 新增打样单：不依赖选中行 */
export const addCommand: DayangCommandFactory = ({openForm}) => ({
    key: 'add',
    label: '新增',
    icon: <PlusOutlined/>,
    onClick: () => openForm('add', null),
});
