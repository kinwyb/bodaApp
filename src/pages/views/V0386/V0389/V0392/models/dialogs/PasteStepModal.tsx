import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Button, Input, Modal, Space} from 'antd';
import {SnippetsOutlined} from '@ant-design/icons';
import {usePageI18n} from '@/i18n/context';
import {
    createDialogFormBridge,
    useUIBridgeDialog,
    type DialogFormBridgeContext,
    type DialogFormOutcome,
} from '@/pages/agent/ui-bridge';

type Props = {
    view: string;
    open: boolean;
    onClose: () => void;
    /** 确认后把单据编码交给页面，由页面调表单的 copyFrom */
    onConfirm: (processID: string) => Promise<void>;
};

/**
 * 粘贴工序弹窗（旧站详情页顶部的「输入复制单据编码 + 粘贴」）。
 *
 * 打开时尝试读一次剪贴板；浏览器不给权限也没关系，用户可以手输编码。
 */
export const PasteStepModal: React.FC<Props> = ({view, open, onClose, onConfirm}) => {
    const {t} = usePageI18n();
    const {message} = App.useApp();
    const [code, setCode] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        void navigator.clipboard?.readText?.()
            .then((text) => setCode(text.trim()))
            .catch(() => {
                // 没有剪贴板权限就保持空，让用户手输
            });
    }, [open]);

    const submit = useCallback(async (): Promise<DialogFormOutcome> => {
        const id = code.trim();
        if (!id) return {ok: false, message: t('请输入要复制的单据编码')};
        setSaving(true);
        try {
            await onConfirm(id);
            return {ok: true, message: '已把来源单据的四组工序复制到当前表单；执行 edit 保存后才入库'};
        } catch (error) {
            return {ok: false, message: String(error instanceof Error ? error.message : error)};
        } finally {
            setSaving(false);
        }
    }, [code, onConfirm, t]);

    const confirm = () => {
        void submit().then((outcome) => {
            if (!outcome.ok) void message.error(outcome.message);
        });
    };

    const bridgeContext = useMemo<DialogFormBridgeContext>(() => ({
        id: 'sewProcessWorkPaste',
        title: t('粘贴工序'),
        mode: 'copy',
        fields: () => [{
            id: 'SewProcessWorkID',
            label: '复制单据编码',
            type: 'text',
            required: true,
            hint: '要复制四组工序的缝制工序 SewProcessWorkID',
        }],
        values: () => ({SewProcessWorkID: code}),
        write: (patch) => {
            if ('SewProcessWorkID' in patch) setCode(String(patch.SewProcessWorkID ?? ''));
        },
        lockReason: () => saving ? '保存中，暂时不能改' : null,
        submit,
        close: onClose,
        guide: {
            summary: '按另一条缝制工序的单据编码，把四组工序复制到当前详情',
            steps: [
                '用 form.set 或 form.setMany 写 SewProcessWorkID',
                'form.submit 复制四组工序；弹窗关闭后还要在详情执行 edit 保存',
            ],
            cautions: ['复制只复制工序明细，不复制单据头', '来源单据编码写错会查询失败，不会修改当前单'],
        },
    }), [code, onClose, saving, submit, t]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t('粘贴工序')}
            onCancel={onClose}
            onOk={confirm}
            okText={t('确定复制')}
            cancelText={t('取消')}
            confirmLoading={saving}
            destroyOnHidden
            maskClosable={false}
        >
            <Space.Compact style={{width: '100%'}}>
                <Input
                    placeholder={t('输入复制单据编码')}
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    onPressEnter={confirm}
                    prefix={<SnippetsOutlined/>}
                />
                <Button
                    onClick={() => void navigator.clipboard?.readText?.().then((text) => setCode(text.trim())).catch(() => {
                        void message.error(t('读取剪贴板失败'));
                    })}
                >
                    {t('从剪贴板粘贴')}
                </Button>
            </Space.Compact>
        </Modal>
    );
};
