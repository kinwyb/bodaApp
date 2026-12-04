import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Form, Input, Modal, Radio, Select} from 'antd';
import {dyDictApi, dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyMLType, DyOrderList} from "@/api/schemas/plm/dyOrder.ts";
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {createDialogFormBridge} from '@/pages/agent/ui-bridge';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


export type SimpleSettingKind = 'category' | 'tdPlate' | 'special' | 'fabric';

type Props = {
    view: string;
    open: boolean;
    kind: SimpleSettingKind | null;
    row: DyOrderList | null;
    onClose: () => void;
    onSaved: () => void;
};

const TITLES: Record<SimpleSettingKind, string> = {
    category: '设置分类',
    tdPlate: 'TD/制版',
    special: '特殊设置',
    fabric: '面料设置',
};

/**
 * 四个「填一个值就提交」的设置型弹窗。
 *
 * 它们的交互骨架完全一样（一个字段 + 保存），所以共用一个组件、按 kind 换字段。
 * 分开写四份只会让「改提示语」变成改四处。
 *
 * 特殊设置是唯一没有输入的：它提交的是固定的难度系数与打样师（旧系统写死的常量），
 * 相当于把单据标记成「特殊件」，所以界面上只做确认。
 */
export const SimpleSettingModal: React.FC<Props> = ({view, open, kind, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [form] = Form.useForm<{ level?: string; memo?: string; mlTypeID?: string }>();
    const [mlTypes, setMlTypes] = useState<DyMLType[]>([]);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        form.resetFields();
        if (kind === 'fabric') {
            (async () => {
                try {
                    const res = await dyDictApi.mlType();
                    setMlTypes(res.data ?? []);
                } catch {
                    // 面料字典拿不到时下拉为空
                }
            })();
        }
    }, [open, kind, form]);

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (!row || !kind) return {ok: false, message: '弹窗目标还未就绪'};
        let values: { level?: string; memo?: string; mlTypeID?: string };
        try {
            values = await form.validateFields();
        } catch {
            return {ok: false, message: '请先填写必填项'};
        }
        setSaving(true);
        try {
            if (kind === 'category') {
                await dyOrderFlowApi.saveStyleLevel(row.DyOrderID, values.level ?? '');
            } else if (kind === 'tdPlate') {
                await dyOrderFlowApi.saveErrData(row.DyOrderID, values.memo ?? '');
            } else if (kind === 'special') {
                /*
                 * 旧系统写死的两个常量：特殊件的难度系数与打样师。
                 * 不是从字典里选的 —— 这就是「特殊设置」的含义。
                 */
                await dyOrderFlowApi.saveDifficulty(
                    row.DyOrderID,
                    'FB5EC97B-60A1-4248-9CF3-A6A6F6116A06',
                    '张磊',
                );
            } else {
                await dyOrderFlowApi.saveMlType(row.DyOrderID, values.mlTypeID ?? '');
            }
            void message.success(t("设置成功"));
            onSaved();
            return {ok: true, message: `${t(TITLES[kind])}已保存`};
        } catch (error) {
            const text = ErrorMessage(error, t('设置失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [form, kind, message, onSaved, row]);

    const handleOk = () => {
        void submit();
    };

    const fields = useMemo(() => {
        if (kind === 'category') {
            return [{
                id: 'level',
                label: t('款式分类'),
                type: 'select' as const,
                required: true,
                options: ['A', 'B', 'C'],
                hint: 'A=简单类，B=复杂类，C=特殊类',
            }];
        }
        if (kind === 'tdPlate') {
            return [{id: 'memo', label: t('制版说明'), type: 'textarea' as const, required: true}];
        }
        if (kind === 'fabric') {
            return [{
                id: 'mlTypeID',
                label: t('面料类型'),
                type: 'select' as const,
                required: true,
                options: mlTypes.map((item) => String(item.ID ?? '')),
            }];
        }
        return [];
    }, [kind, mlTypes]);

    const bridgeContext = useMemo(() => ({
        id: `dyOrderSetting.${kind ?? 'none'}`,
        title: kind ? t(TITLES[kind]) : t('辅助设置'),
        mode: 'edit' as const,
        fields: () => fields,
        values: () => form.getFieldsValue(),
        write: kind === 'special'
            ? undefined
            : (patch: Record<string, unknown>) => form.setFieldsValue(patch),
        lockReason: () => saving ? '保存中，暂时不能改' : !row || !kind ? '弹窗目标还未就绪' : null,
        submit,
        close: onClose,
        ready: () => Boolean(row && kind),
        guide: {
            summary: kind === 'special' ? '确认把单据标记为特殊件' : '填写一个设置字段并保存',
            steps: kind === 'special'
                ? ['直接 form.submit；这是固定值的确认操作，不需要填字段']
                : ['form.setMany 写字段，再 form.submit'],
            cautions: ['只读分身不能修改；取消用 form.cancel'],
        },
    }), [fields, form, kind, onClose, row, saving, submit]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    if (!kind) return null;

    return (
        <Modal
            open={open}
            title={t(TITLES[kind])}
            width={520}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText={t("保存")}
            cancelText={t("取消")}
        >
            <Form form={form} labelCol={{flex: '100px'}} colon={false}>
                {kind === 'category' && (
                    <Form.Item name="level" label={t("款式分类")} rules={[{required: true, message: t("请选择分类")}]}>
                        <Radio.Group>
                            <Radio value="A">{t("简单类(A)")}</Radio>
                            <Radio value="B">{t("复杂类(B)")}</Radio>
                            <Radio value="C">{t("特殊类(C)")}</Radio>
                        </Radio.Group>
                    </Form.Item>
                )}
                {kind === 'tdPlate' && (
                    <Form.Item name="memo" label={t("制版说明")} rules={[{required: true, message: t("请填写说明")}]}>
                        <Input.TextArea rows={4} placeholder={t("请具体描述")}/>
                    </Form.Item>
                )}
                {kind === 'special' && (
                    <div style={{color: '#4b5563'}}>
                        {t("将把这张单标记为特殊件（固定难度系数与打样师），确定继续吗？")}</div>
                )}
                {kind === 'fabric' && (
                    <Form.Item name="mlTypeID" label={t("面料类型")} rules={[{required: true, message: t("请选择面料类型")}]}>
                        <Select
                            placeholder={t("请选择")}
                            showSearch
                            filterOption={(input, option) =>
                                String(option?.label ?? '').includes(input)}
                            options={mlTypes.map((item) => ({
                                label: String(item.MlTypeName ?? item.ID ?? ''),
                                value: String(item.ID ?? ''),
                            }))}
                        />
                    </Form.Item>
                )}
            </Form>
        </Modal>
    );
};
