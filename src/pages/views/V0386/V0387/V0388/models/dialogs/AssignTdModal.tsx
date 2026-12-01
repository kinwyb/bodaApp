import React, {useEffect, useMemo, useState} from 'react';
import {App, Modal, Select} from 'antd';
import {dyOrderFlowApi} from '@/api';
import {fetchEmployeesByRole} from '@/services/employee';
import type {EmployeeOption} from '@/services/employee';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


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
    const [employees, setEmployees] = useState<EmployeeOption[]>([]);
    const [td, setTd] = useState<string>('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setTd('');
        (async () => {
            try {
                // 岗位过滤在服务层：只有 SocialNo === 'TD' 的才是 TD
                setEmployees(await fetchEmployeesByRole('TD'));
            } catch {
                // 人员拿不到时下拉为空
            }
        })();
    }, [open]);

    const options = useMemo(
        () => employees.map((item) => ({label: `${item.employee}（${item.employeeNo}）`, value: item.employeeNo})),
        [employees],
    );

    const handleOk = async () => {
        if (!td) {
            void message.warning(t("选择TD"));
            return;
        }
        if (rows.length === 0) {
            void message.warning(t("未选择数据"));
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
            void message.success(t("保存成功"));
        } else {
            void message.warning(t('已完成 {done} 单，{failed} 单失败', {
                vars: {done: rows.length - failed, failed},
            }));
        }
        onSaved();
    };

    return (
        <Modal
            open={open}
            title={t('指派 TD（已选 {count} 单）', {vars: {count: rows.length}})}
            width={460}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText={t("保存")}
            cancelText={t("取消")}
        >
            <Select
                style={{width: '100%'}}
                showSearch={{
                    optionFilterProp: "label"
                }}
                value={td || undefined}
                placeholder={t("请选择 TD")}
                options={options}
                onChange={(next) => setTd(next)}
            />
            <div style={{marginTop: 8, color: '#9ca3af', fontSize: 12}}>
                {t('将对勾选的 {count} 张单逐张指派，失败的单据不会中断其余', {vars: {count: rows.length}})}</div>
        </Modal>
    );
};
