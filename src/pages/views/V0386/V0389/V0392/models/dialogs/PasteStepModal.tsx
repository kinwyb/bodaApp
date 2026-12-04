import React, {useEffect, useState} from 'react';
import {App, Button, Input, Modal, Space} from 'antd';
import {SnippetsOutlined} from '@ant-design/icons';
import {usePageI18n} from '@/i18n/context';

type Props = {
    open: boolean;
    onClose: () => void;
    /** 确认后把单据编码交给页面，由页面调表单的 copyFrom */
    onConfirm: (processID: string) => void;
};

/**
 * 粘贴工序弹窗（旧站详情页顶部的「输入复制单据编码 + 粘贴」）。
 *
 * 打开时尝试读一次剪贴板；浏览器不给权限也没关系，用户可以手输编码。
 */
export const PasteStepModal: React.FC<Props> = ({open, onClose, onConfirm}) => {
    const {t} = usePageI18n();
    const {message} = App.useApp();
    const [code, setCode] = useState('');

    useEffect(() => {
        if (!open) return;
        void navigator.clipboard?.readText?.()
            .then((text) => setCode(text.trim()))
            .catch(() => {
                // 没有剪贴板权限就保持空，让用户手输
            });
    }, [open]);

    const confirm = () => {
        const id = code.trim();
        if (!id) {
            void message.warning(t('请输入要复制的单据编码'));
            return;
        }
        onConfirm(id);
    };

    return (
        <Modal
            open={open}
            title={t('粘贴工序')}
            onCancel={onClose}
            onOk={confirm}
            okText={t('确定复制')}
            cancelText={t('取消')}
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
