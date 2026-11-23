/**
 * 「设置NC物料」弹窗（C# Views/Dialog/V0375/SettingNCMaterial）。
 *
 * 工艺包物料表右键菜单打开：看款式物料名称、选一个 NC 物料（2 / 3 开头）、绑定。
 * 绑定走 processPackApi.bindNCMaterial，成功后页面刷新工艺包物料信息。
 */

import React, {useCallback, useMemo, useState} from 'react';
import {App, Button, Form, Input, Modal, Space} from 'antd';
import MaterialSelect from '@/components/nc/materialSelect.tsx';
import type {NCMaterial} from '@/api/schemas/nc/NCMaterial.ts';
import type {StyleMaterial} from '@/api/schemas/plm/processPack.ts';
import {processPackApi} from '@/api/modules/plm/processPack.ts';
import {ErrorMessage} from '@/api/request.ts';
import {isBlank, toStringOrEmpty} from '@/utils';
import {createPageTranslator} from '@/i18n';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {createSettingNCMaterialBridge, type SettingNCMaterialBridgeContext} from './settingNCMaterialBridge.ts';

const t = createPageTranslator('V0277_V0375');

export type SettingNCMaterialProps = {
    open: boolean;
    view: string;
    /** 右键的那一行款式物料 */
    material: StyleMaterial | null;
    /** 绑定成功后通知页面刷新物料信息 */
    onSaved?: () => void;
    onClose: () => void;
};

const SettingNCMaterial: React.FC<SettingNCMaterialProps> = ({open, view, material, onSaved, onClose}) => {
    const {message} = App.useApp();
    const [form] = Form.useForm<Record<string, unknown>>();
    /** 选中的 NC 物料编码（C# ncMatreialCode：只由选择器选中写入） */
    const [ncCode, setNcCode] = useState('');
    const [binding, setBinding] = useState(false);

    const applyMaterial = useCallback((nc: NCMaterial) => {
        const code = toStringOrEmpty(nc.code);
        setNcCode(code);
        form.setFieldsValue({MaterialCode: code});
    }, [form]);

    const clearMaterial = useCallback(() => {
        setNcCode('');
        form.setFieldsValue({MaterialCode: undefined});
    }, [form]);

    const bind = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (isBlank(ncCode)) return {ok: false, message: '请先选择NC物料信息'};
        const styleMaterialID = toStringOrEmpty(material?.StyleMaterialID);
        if (isBlank(styleMaterialID)) return {ok: false, message: '款式物料信息异常'};
        try {
            await processPackApi.bindNCMaterial(styleMaterialID, ncCode);
            return {ok: true, message: `已绑定 NC 物料 ${ncCode}`};
        } catch (err) {
            return {ok: false, message: ErrorMessage(err, '绑定失败')};
        }
    }, [ncCode, material]);

    const handleBind = useCallback(async () => {
        if (binding) return;
        setBinding(true);
        try {
            const outcome = await bind();
            if (!outcome.ok) {
                void message.error(t(outcome.message));
                return;
            }
            void message.success(t('绑定成功'));
            onSaved?.();
            onClose();
        } finally {
            setBinding(false);
        }
    }, [binding, bind, message, onSaved, onClose]);

    const bridgeContext = useMemo<SettingNCMaterialBridgeContext>(() => ({
        title: '设置NC物料',
        form,
        applyMaterial,
        bind,
        close: onClose,
    }), [form, applyMaterial, bind, onClose]);
    const dialogBridge = useMemo(() => createSettingNCMaterialBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, dialogBridge, open);

    return (
        <Modal
            open={open}
            title={t('设置NC物料')}
            width={480}
            onCancel={onClose}
            destroyOnHidden
            footer={
                <Space>
                    <Button onClick={onClose}>{t('取消')}</Button>
                    <Button type="primary" loading={binding} disabled={binding}
                            onClick={() => void handleBind()}>{t('绑定')}</Button>
                </Space>
            }
        >
            <Form form={form} layout="horizontal" labelCol={{flex: '96px'}} colon={false}
                  initialValues={{StyleMaterialName: toStringOrEmpty(material?.MaterialName)}}>
                <Form.Item name="StyleMaterialName" label={t('款式物料')}>
                    <Input disabled/>
                </Form.Item>
                <Form.Item name="MaterialCode" label={t('NC物料')}>
                    <MaterialSelect onSelect={applyMaterial} onClear={clearMaterial} filter={['2', '3']}/>
                </Form.Item>
            </Form>
        </Modal>
    );
};

export default SettingNCMaterial;
