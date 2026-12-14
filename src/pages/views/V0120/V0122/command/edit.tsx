import {CloseOutlined, EditOutlined} from '@ant-design/icons';
import type {ScheduleMaintenanceCommandFactory} from './types';

export const editCommand: ScheduleMaintenanceCommandFactory = ({
                                                                   editing,
                                                                   employeeLoading,
                                                                   toggleEditing,
                                                               }) => ({
    key: 'edit',
    label: editing ? '取消编辑' : '编辑',
    icon: editing ? <CloseOutlined/> : <EditOutlined/>,
    permission: '编辑',
    disabled: employeeLoading && !editing,
    menuCode: '02D222C3-99AA-4C70-83E4-6E061A826DF0',
    onClick: () => {
        void toggleEditing();
    },
});
