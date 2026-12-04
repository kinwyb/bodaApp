import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Form, Modal, Select} from 'antd';
import {dyDictApi, dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {fetchEmployeesByRole} from '@/services/employee';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {createDialogFormBridge} from '@/pages/agent/ui-bridge';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


type Props = {
    view: string;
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
export const DifficultyModal: React.FC<Props> = ({view, open, row, onClose, onSaved}) => {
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

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (!row) return {ok: false, message: '这张单的详情还没加载完'};
        let values: { diffcultyID: string; dyUser: string };
        try {
            values = await form.validateFields();
        } catch {
            return {ok: false, message: '请先填写难度系数与打样师'};
        }
        setSaving(true);
        try {
            await dyOrderFlowApi.saveDifficulty(row.DyOrderID, values.diffcultyID, values.dyUser);
            void message.success(t("保存难度系数成功"));
            onSaved();
            return {ok: true, message: `已保存难度系数：${values.diffcultyID}，打样师 ${values.dyUser}`};
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [form, message, onSaved, row]);

    const handleOk = () => {
        void submit();
    };

    const bridgeContext = useMemo(() => ({
        id: 'dyOrderDifficulty',
        title: t('难度系数'),
        mode: 'edit' as const,
        fields: () => [
            {
                id: 'diffcultyID',
                label: t('难度系数'),
                type: 'select' as const,
                required: true,
                options: difficulties.map((item) => String(item.ID ?? '')),
                hint: difficulties.length > 0
                    ? difficulties.slice(0, 20).map((item) => `${String(item.DifficultyLevel ?? '')}=${String(item.ID ?? '')}`).join('、')
                    : '难度系数字典还在加载',
            },
            {
                id: 'dyUser',
                label: t('指派打样师'),
                type: 'select' as const,
                required: true,
                options: employees,
            },
        ],
        values: () => form.getFieldsValue(),
        write: (patch: Record<string, unknown>) => form.setFieldsValue(patch),
        lockReason: () => saving ? '保存中，暂时不能改' : !row ? '单据还没加载完' : null,
        submit,
        close: onClose,
        ready: () => Boolean(row),
        guide: {
            summary: '维护难度系数并指派打样师',
            steps: ['form.setMany 写 diffcultyID / dyUser（可写字典值或下拉候选值），再 form.submit'],
            cautions: ['只读分身不能修改；已派工或部分样品类别不允许改'],
        },
    }), [difficulties, employees, form, onClose, row, saving, submit]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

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
