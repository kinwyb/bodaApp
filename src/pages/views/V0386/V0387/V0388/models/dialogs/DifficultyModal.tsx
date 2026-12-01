import React, {useEffect, useState} from 'react';
import {App, Form, Modal, Select} from 'antd';
import {dyDictApi, dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {fetchEmployeesByRole} from '@/services/employee';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


type Props = {
    open: boolean;
    row: DyOrderList | null;
    onClose: () => void;
    onSaved: () => void;
};

/**
 * 难度系数（含打样师指派）。
 *
 * 这是**派工的前置**：难度系数决定工价倍率，打样师决定派给谁，
 * 两个字段一起提交（后端是一个接口）。
 *
 * 禁用规则（命令入口已经拦过一遍，这里不用重复判断）：
 * 已派工的不许改；缝制样、辅料染色样这两种样品类别不许改。
 */
export const DifficultyModal: React.FC<Props> = ({open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [form] = Form.useForm<{ diffcultyID: string; dyUser: string }>();
    const [difficulties, setDifficulties] = useState<Array<{
        ID?: string | null;
        DifficultyLevel?: string | null
    }>>([]);
    const [employees, setEmployees] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        form.resetFields();
        form.setFieldsValue({
            diffcultyID: '',
            // 已经维护过就打样师带出来，省一次选择
            dyUser: row?.DyUser ?? '',
        });
        (async () => {
            try {
                const [dict, options] = await Promise.all([
                    dyDictApi.difficulty(),
                    fetchEmployeesByRole('D'),
                ]);
                setDifficulties(dict.data ?? []);
                // 打样师下拉只要姓名，岗位过滤已经在服务层做过
                setEmployees(options.map((item) => item.employee));
            } catch {
                // 字典拿不到时下拉为空，用户能看到但没有可选项
            }
        })();
    }, [open, row, form]);

    const handleOk = async () => {
        const values = await form.validateFields();
        if (!row) return;
        setSaving(true);
        try {
            await dyOrderFlowApi.saveDifficulty(row.DyOrderID, values.diffcultyID, values.dyUser);
            void message.success(t("保存难度系数成功"));
            onSaved();
        } catch (error) {
            void message.error(ErrorMessage(error, t('保存失败')));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={open}
            title={t("难度系数")}
            width={520}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText={t("保存")}
            cancelText={t("取消")}
        >
            <Form form={form} labelCol={{flex: '100px'}} colon={false}>
                <Form.Item name="diffcultyID" label={t("难度系数")} rules={[{required: true, message: t("请选择难度系数")}]}>
                    <Select
                        placeholder={t("请选择")}
                        options={difficulties.map((item) => ({
                            label: String(item.DifficultyLevel ?? ''),
                            value: String(item.ID ?? ''),
                        }))}
                    />
                </Form.Item>
                <Form.Item name="dyUser" label={t("指派打样师")} rules={[{required: true, message: t("请选择打样师")}]}>
                    <Select
                        placeholder={t("请选择")}
                        showSearch
                        options={employees.map((item) => ({label: item, value: item}))}
                    />
                </Form.Item>
            </Form>
        </Modal>
    );
};
