import React, {useCallback, useMemo, useState} from 'react';
import {App, Button, Modal, Space, Upload} from 'antd';
import {UploadOutlined} from '@ant-design/icons';
import {dyOrderAuxApi, UPLOAD_URL} from '@/api';
import {ErrorMessage, getToken} from '@/api/request';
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
 * 上传打样单附件（单个文件，覆盖旧附件）。
 *
 * ⚠️ 旧前端这个功能的保存请求写坏了（`data: query` 里的 `query` 在作用域里不存在，
 * 一点保存就 ReferenceError）。也就是说线上这个按钮实际是坏的，**没有可参考的请求体**。
 * 这里按「文件名 + 文件地址」的最保守形状提交，联调时必须核对。
 */
export const AttachModal: React.FC<Props> = ({view, open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [fileUrl, setFileUrl] = useState('');
    const [fileName, setFileName] = useState('');
    const [saving, setSaving] = useState(false);

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (!row) return {ok: false, message: '这张单的详情还没加载完'};
        if (!fileUrl) {
            void message.warning(t("请先上传附件"));
            return {ok: false, message: '请让用户先在界面上传附件（文件不能通过桥注入）'};
        }
        setSaving(true);
        try {
            await dyOrderAuxApi.saveExtendFile({
                dyOrderID: row.DyOrderID,
                extendFile: fileUrl,
                extendFileName: fileName,
            });
            void message.success(t("保存成功"));
            onSaved();
            return {ok: true, message: `附件已保存：${fileName}`};
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [fileName, fileUrl, message, onSaved, row]);

    const handleOk = () => {
        void submit();
    };

    const bridgeContext = useMemo(() => ({
        id: 'dyOrderAttach',
        title: t('上传附件'),
        mode: 'edit' as const,
        fields: () => [
            {
                id: 'fileUrl',
                label: t('附件地址'),
                type: 'readonly' as const,
                readOnly: true,
                readOnlyReason: '文件必须由用户在界面上传，桥不能注入文件内容',
                hint: fileUrl ? `已上传：${fileUrl}` : '尚未上传',
            },
            {
                id: 'fileName',
                label: t('附件文件名'),
                type: 'readonly' as const,
                readOnly: true,
                readOnlyReason: '由上传控件带出',
                hint: fileName || '尚未上传',
            },
        ],
        values: () => ({fileUrl, fileName}),
        lockReason: () => saving ? '保存中，暂时不能改' : !row ? '单据还没加载完' : null,
        submit,
        close: onClose,
        ready: () => Boolean(row),
        guide: {
            summary: '上传并保存打样单附件',
            steps: ['文件必须由用户在界面上传；上传完成后 form.submit 保存'],
            cautions: ['只读分身不能修改；桥无法替代文件上传'],
        },
    }), [fileName, fileUrl, onClose, row, saving, submit]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t("上传附件")}
            width={520}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText={t("保存")}
            cancelText={t("取消")}
        >
            <div style={{marginBottom: 8}}>{t("打样单附件")}</div>
            <Space orientation="vertical">
                <Upload
                    name="file"
                    action={UPLOAD_URL}
                    headers={{token: getToken() ?? ''}}
                    accept=".xls,.xlsx,.docx"
                    maxCount={1}
                    showUploadList={false}
                    onChange={(info) => {
                        setFileName(info.file.name);
                        if (info.file.status === 'done') {
                            const response = info.file.response as { code?: number; data?: string } | undefined;
                            if (response?.code === 0) setFileUrl(response.data ?? '');
                            else void message.error(t("上传失败"));
                        }
                    }}
                >
                    <Button icon={<UploadOutlined/>}>{t("点击上传")}</Button>
                </Upload>
                <span style={{color: '#4b5563', fontSize: 12}}>
                    {fileUrl
                        ? t('已上传：{name}', {vars: {name: fileName}})
                        : t('只能上传 xls / xlsx / docx')}
                </span>
                <span style={{color: '#6b7280', fontSize: 12}}>
                    {t("支持上传打样单：")}{row?.StyleCode ?? ''} {row?.ProductName ?? ''} {t("对应附件内容")}</span>
            </Space>
        </Modal>
    );
};
