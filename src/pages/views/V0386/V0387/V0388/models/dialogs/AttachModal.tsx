import React, {useState} from 'react';
import {App, Button, Modal, Space, Upload} from 'antd';
import {UploadOutlined} from '@ant-design/icons';
import type {DyOrderRow} from '@/api';
import {dyOrderAuxApi} from '@/api';
import {ErrorMessage, getToken} from '@/api/request';
import {API_BASE_URL} from '@/utils/runtime-config';

type Props = {
    open: boolean;
    row: DyOrderRow | null;
    onClose: () => void;
    onSaved: () => void;
};

const UPLOAD_URL = `${API_BASE_URL}/res/upload`;

/**
 * 上传打样单附件（单个文件，覆盖旧附件）。
 *
 * ⚠️ 旧前端这个功能的保存请求写坏了（`data: query` 里的 `query` 在作用域里不存在，
 * 一点保存就 ReferenceError）。也就是说线上这个按钮实际是坏的，**没有可参考的请求体**。
 * 这里按「文件名 + 文件地址」的最保守形状提交，联调时必须核对。
 */
export const AttachModal: React.FC<Props> = ({open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [fileUrl, setFileUrl] = useState('');
    const [fileName, setFileName] = useState('');
    const [saving, setSaving] = useState(false);

    const handleOk = async () => {
        if (!row) return;
        if (!fileUrl) {
            void message.warning('请先上传附件');
            return;
        }
        setSaving(true);
        try {
            await dyOrderAuxApi.saveExtendFile({
                dyOrderID: row.DyOrderID,
                extendFile: fileUrl,
                extendFileName: fileName,
            });
            void message.success('保存成功');
            onSaved();
        } catch (error) {
            void message.error(ErrorMessage(error, '保存失败'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={open}
            title="上传附件"
            width={520}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText="保存"
            cancelText="取消"
        >
            <div style={{marginBottom: 8}}>打样单附件</div>
            <Space direction="vertical">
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
                            const response = info.file.response as {code?: number; data?: string} | undefined;
                            if (response?.code === 0) setFileUrl(response.data ?? '');
                            else void message.error('上传失败');
                        }
                    }}
                >
                    <Button icon={<UploadOutlined/>}>点击上传</Button>
                </Upload>
                <span style={{color: '#4b5563', fontSize: 12}}>
                    {fileUrl ? `已上传：${fileName}` : '只能上传 xls / xlsx / docx'}
                </span>
                <span style={{color: '#6b7280', fontSize: 12}}>
                    支持上传打样单：{row?.StyleCode ?? ''} {row?.ProductName ?? ''} 对应附件内容
                </span>
            </Space>
        </Modal>
    );
};
