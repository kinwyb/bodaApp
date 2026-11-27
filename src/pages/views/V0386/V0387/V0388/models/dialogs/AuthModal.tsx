import React, {useEffect, useMemo, useState} from 'react';
import {App, Modal, Select, Spin} from 'antd';
import type {EmployeeRecord} from '@/api';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {fetchAllEmployees} from '@/services/employee';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

type Props = {
    open: boolean;
    row: DyOrderList | null;
    onClose: () => void;
    onSaved: () => void;
};

/**
 * 分配权限（哪些人能看/改这张单）。
 *
 * 只有超管能打开。旧界面是「部门 + 工号」两级穿梭，这里简化为按部门分组的员工多选：
 * 结果一样（一组工号），但少一层交互。
 *
 * ⚠️ 旧系统保存时**只增不删**（取消勾选不会移除已授权的记录），这里按「整表覆盖」提交，
 * 语义更符合用户在界面上看到的结果。如果后端只支持追加，需要回退成差量提交。
 */
export const AuthModal: React.FC<Props> = ({open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
    const [selected, setSelected] = useState<string[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open || !row) return;
        setLoading(true);
        (async () => {
            try {
                const [emps, granted] = await Promise.all([
                    // 权限分配要看全量在职员工（不分岗位），同样走服务层缓存
                    fetchAllEmployees(),
                    dyOrderFlowApi.powerQuery(row.DyOrderID),
                ]);
                setEmployees(emps);
                const data = granted.data as unknown;
                // 后端可能给工号数组，也可能给对象数组；两种都兜住
                if (Array.isArray(data)) {
                    setSelected(data.map((item) => (
                        typeof item === 'string' ? item : String((item as { EmployeeNo?: string }).EmployeeNo ?? '')
                    )).filter(Boolean));
                } else {
                    setSelected([]);
                }
            } catch (error) {
                void message.error(ErrorMessage(error, '加载权限失败'));
            } finally {
                setLoading(false);
            }
        })();
    }, [open, row, message]);

    /** 按部门分组，避免几千人的平铺下拉 */
    const options = useMemo(() => {
        const groups = new Map<string, EmployeeRecord[]>();
        employees.forEach((item) => {
            const key = item.Department || '未分部门';
            const list = groups.get(key) ?? [];
            list.push(item);
            groups.set(key, list);
        });
        return [...groups.entries()].map(([department, list]) => ({
            label: department,
            options: list.map((item) => ({
                label: `${item.Employee}（${item.EmployeeNo}）`,
                value: item.EmployeeNo,
            })),
        }));
    }, [employees]);

    const handleOk = async () => {
        if (!row) return;
        setSaving(true);
        try {
            await dyOrderFlowApi.powerSave({dyOrderID: row.DyOrderID, employeeNos: selected});
            void message.success('设置成功');
            onSaved();
        } catch (error) {
            void message.error(ErrorMessage(error, '设置失败'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={open}
            title="分配权限"
            width={640}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText="保存"
            cancelText="取消"
        >
            <Spin spinning={loading}>
                <Select
                    mode="multiple"
                    style={{width: '100%'}}
                    placeholder="选择可以查看这张单的员工"
                    value={selected}
                    options={options}
                    showSearch={{
                        optionFilterProp: 'label'
                    }}
                    onChange={(next) => setSelected(next)}
                    maxTagCount="responsive"
                />
                <div style={{marginTop: 8, color: '#9ca3af', fontSize: 12}}>
                    保存后以当前勾选为准（未勾选的会被移除）
                </div>
            </Spin>
        </Modal>
    );
};
