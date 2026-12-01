import React, {useEffect, useState} from 'react';
import {App, Form, Input, Modal, Radio, Select} from 'antd';
import {dyDictApi, dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyMLType, DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


export type SimpleSettingKind = 'category' | 'tdPlate' | 'special' | 'fabric';

type Props = {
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
export const SimpleSettingModal: React.FC<Props> = ({open, kind, row, onClose, onSaved}) => {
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

    const handleOk = async () => {
        if (!row || !kind) return;
        const values = await form.validateFields();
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
        } catch (error) {
            void message.error(ErrorMessage(error, t('设置失败')));
        } finally {
            setSaving(false);
        }
    };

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
