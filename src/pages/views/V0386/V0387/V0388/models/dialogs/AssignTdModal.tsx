import React, {useEffect, useMemo, useState} from 'react';
import {App, Modal, Select} from 'antd';
import type {EmployeeRecord} from '@/api';
import {dyOrderFlowApi, employeeApi} from '@/api';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

type Props = {
    open: boolean;
    /** 勾选的行（指派 TD 是唯一按批量处理的命令） */
    rows: DyOrderList[];
    onClose: () => void;
    onSaved: () => void;
};

/**
 * 指派 TD。
 *
 * 与其它命令不同，它作用于**勾选的多行**（旧系统就是这样），逐单调一次接口。
 *
 * 逐单失败时**不中断**：把成功的做完，最后汇总失败条数。
 * 旧系统在失败时会停在中间、剩下的不处理，还得用户自己去猜哪几单没成功。
 */
export const AssignTdModal: React.FC<Props> = ({open, rows, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
    const [td, setTd] = useState<string>('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setTd('');
        (async () => {
            try {
                const res = await employeeApi.list({isWork: 1});
                // TD 候选是非打样师的那批（SocialNo !== 'D'），与查询条同一口径
                setEmployees((res.data ?? []).filter((item) => item.SocialNo !== 'D'));
            } catch {
                // 人员拿不到时下拉为空
            }
        })();
    }, [open]);

    const options = useMemo(
        () => employees.map((item) => ({label: `${item.Employee}（${item.EmployeeNo}）`, value: item.EmployeeNo})),
        [employees],
    );

    const handleOk = async () => {
        if (!td) {
            void message.warning('选择TD');
            return;
        }
        if (rows.length === 0) {
            void message.warning('未选择数据');
            return;
        }
        setSaving(true);
        let failed = 0;
        for (const row of rows) {
            try {
                // 逐单串行：后端这个接口是按单处理的，并发反而会抢同一张表的行锁
                await dyOrderFlowApi.setTD(row.DyOrderID, td);
            } catch {
                failed += 1;
            }
        }
        setSaving(false);
        if (failed === 0) {
            void message.success('保存成功');
        } else {
            void message.warning(`已完成 ${rows.length - failed} 单，${failed} 单失败`);
        }
        onSaved();
    };

    return (
        <Modal
            open={open}
            title={`指派 TD（已选 ${rows.length} 单）`}
            width={460}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText="保存"
            cancelText="取消"
        >
            <Select
                style={{width: '100%'}}
                showSearch={{
                    optionFilterProp: "label"
                }}
                value={td || undefined}
                placeholder="请选择 TD"
                options={options}
                onChange={(next) => setTd(next)}
            />
            <div style={{marginTop: 8, color: '#9ca3af', fontSize: 12}}>
                将对勾选的 {rows.length} 张单逐张指派，失败的单据不会中断其余
            </div>
        </Modal>
    );
};
