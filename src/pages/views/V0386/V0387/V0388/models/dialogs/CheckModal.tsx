import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Form, Input, Modal, Radio} from 'antd';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CHECK_TYPE} from '../../constants';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {createDialogFormBridge} from '@/pages/agent/ui-bridge';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


type Props = {
    view: string;
    open: boolean;
    /** 1 = 打样核板，3 = 客户确认品质 */
    checkType: typeof CHECK_TYPE.BOARD | typeof CHECK_TYPE.CUSTOMER;
    row: DyOrderList | null;
    onClose: () => void;
    onSaved: () => void;
};

/**
 * 品质判定弹窗（打样核板 / 客户确认品质共用）。
 *
 * 两者的差别只有标题与 checkType：都是「合格 / 不合格 + 描述」。
 * 判为不合格时描述必填 —— 旧系统同样的规矩（「请填写不合格原因」）。
 *
 * ⚠️ `isPass` 的取值口径（1=合格 / 0=不合格）是从旧界面反推的，
 * 后端 DTO 未实测。联调时以真实请求为准，改这一个常量即可。
 */
export const CheckModal: React.FC<Props> = ({view, open, checkType, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [form] = Form.useForm<{ isPass: number; memo: string }>();
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        form.resetFields();
        form.setFieldsValue({isPass: 1, memo: ''});
    }, [open, form]);

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (!row) return {ok: false, message: '这张单的详情还没加载完'};
        let values: { isPass: number; memo: string };
        try {
            values = await form.validateFields();
        } catch {
            return {ok: false, message: '请先填写判定结果与描述'};
        }
        if (values.isPass === 0 && !String(values.memo ?? '').trim()) {
            void message.warning(t("请填写不合格原因"));
            return {ok: false, message: '判为不合格时，必须填写不合格原因'};
        }
        setSaving(true);
        try {
            await dyOrderFlowApi.saveCheck({
                dyOrderID: row.DyOrderID,
                checkType,
                isPass: values.isPass,
                memo: values.memo ?? '',
            });
            void message.success(t("保存成功"));
            onSaved();
            return {ok: true, message: '品质判定已保存'};
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [checkType, form, message, onSaved, row]);

    const handleOk = () => {
        void submit();
    };

    const bridgeContext = useMemo(() => ({
        id: `dyOrderCheck.${checkType}`,
        title: checkType === CHECK_TYPE.BOARD ? t('打样核板') : t('客户确认品质'),
        mode: 'edit' as const,
        fields: () => [
            {
                id: 'isPass',
                label: t('判定结果'),
                type: 'number' as const,
                required: true,
                hint: '1=合格，0=不合格',
            },
            {id: 'memo', label: t('描述'), type: 'textarea' as const, hint: '不合格时必填'},
        ],
        values: () => form.getFieldsValue(),
        write: (patch: Record<string, unknown>) => form.setFieldsValue(patch),
        errors: () => {
            const values = form.getFieldsValue();
            return values.isPass === 0 && !String(values.memo ?? '').trim()
                ? ['判为不合格时，必须填写不合格原因']
                : [];
        },
        lockReason: () => saving ? '保存中，暂时不能改' : !row ? '单据还没加载完' : null,
        submit,
        close: onClose,
        ready: () => Boolean(row),
        guide: {
            summary: '记录品质判定结果与描述',
            steps: ['form.setMany 写 isPass（1/0）与 memo，再 form.submit'],
            cautions: ['只读分身不能修改；不合格时 memo 必填'],
        },
    }), [checkType, form, onClose, row, saving, submit]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={checkType === CHECK_TYPE.BOARD ? t('打样核板') : t('客户确认品质')}
            width={560}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText={t("保存")}
            cancelText={t("取消")}
        >
            <Form form={form} labelCol={{flex: '100px'}} colon={false}>
                <Form.Item name="isPass" label={t("判定结果")} rules={[{required: true, message: t("请选择结果")}]}>
                    <Radio.Group>
                        <Radio value={1}>{t("合格")}</Radio>
                        <Radio value={0}>{t("不合格")}</Radio>
                    </Radio.Group>
                </Form.Item>
                <Form.Item noStyle shouldUpdate>
                    {() => {
                        const failed = form.getFieldValue('isPass') === 0;
                        return (
                            <Form.Item
                                name="memo"
                                label={failed ? t('不合格原因') : t('描述')}
                                rules={failed ? [{required: true, message: t("请填写不合格原因")}] : []}
                            >
                                <Input.TextArea rows={4} placeholder={t("请具体描述")}/>
                            </Form.Item>
                        );
                    }}
                </Form.Item>
            </Form>
        </Modal>
    );
};
