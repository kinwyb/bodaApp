import React, {useEffect, useState} from 'react';
import {App, Form, Input, Modal, Radio} from 'antd';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CHECK_TYPE} from '../../constants';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


type Props = {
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
export const CheckModal: React.FC<Props> = ({open, checkType, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [form] = Form.useForm<{ isPass: number; memo: string }>();
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        form.resetFields();
        form.setFieldsValue({isPass: 1, memo: ''});
    }, [open, form]);

    const handleOk = async () => {
        if (!row) return;
        const values = await form.validateFields();
        if (values.isPass === 0 && !String(values.memo ?? '').trim()) {
            void message.warning(t("请填写不合格原因"));
            return;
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
        } catch (error) {
            void message.error(ErrorMessage(error, t('保存失败')));
        } finally {
            setSaving(false);
        }
    };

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
