import React, {useEffect, useState} from 'react';
import {App, Button, Input, Modal, Select, Space} from 'antd';
import {knitProcessApi} from '@/api';
import type {KnitProcess} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';

type Props = {
    open: boolean;
    /** 弹窗打开时带进来的款号（当前详情的款号） */
    styleCode: string;
    /** 当前工艺 ID，不允许复制自己 */
    currentID: string;
    onClose: () => void;
    /** 确认后把选中的工艺 ID 交给页面，由页面调表单的 copyFrom */
    onCopy: (processID: string) => void;
};

/**
 * 复制工艺弹窗（旧站 85ca 的复制工艺）。
 *
 * 命令条上的「复制工艺」命令只负责打开它；查询候选、选中校验留在这里，
 * 真正把来源工艺的字段灌进当前表单由页面转调 `formRef.current.copyFrom`。
 */
export const CopyProcessModal: React.FC<Props> = ({open, styleCode, currentID, onClose, onCopy}) => {
    const {t} = usePageI18n();
    const {message} = App.useApp();
    const [code, setCode] = useState(styleCode);
    const [candidates, setCandidates] = useState<KnitProcess[]>([]);
    const [selectedID, setSelectedID] = useState('');
    const [querying, setQuerying] = useState(false);

    // destroyOnHidden 保证每次打开都是新挂载，初值即当前款号；这里只负责拉候选
    useEffect(() => {
        if (!open || !styleCode.trim()) return;
        void (async () => {
            setQuerying(true);
            try {
                const res = await knitProcessApi.list({StyleCode: styleCode.trim()}, {page: 1, pageSize: 100});
                setCandidates(res.data ?? []);
            } catch (error) {
                void message.error(ErrorMessage(error, t('查询工艺失败')));
            } finally {
                setQuerying(false);
            }
        })();
    }, [open, styleCode, message, t]);

    const search = () => {
        void (async () => {
            if (!code.trim()) return;
            setQuerying(true);
            try {
                const res = await knitProcessApi.list({StyleCode: code.trim()}, {page: 1, pageSize: 100});
                setCandidates(res.data ?? []);
            } catch (error) {
                void message.error(ErrorMessage(error, t('查询工艺失败')));
            } finally {
                setQuerying(false);
            }
        })();
    };

    const confirm = () => {
        if (!selectedID) {
            void message.warning(t('请选择要复制的工艺'));
            return;
        }
        if (selectedID === currentID) {
            void message.error(t('相同工艺不可复制'));
            return;
        }
        onCopy(selectedID);
    };

    return (
        <Modal
            open={open}
            title={t('复制工艺')}
            onCancel={onClose}
            onOk={confirm}
            okText={t('确定复制')}
            cancelText={t('取消')}
            destroyOnHidden
            maskClosable={false}
        >
            <Space direction="vertical" style={{width: '100%'}}>
                <Space.Compact style={{width: '100%'}}>
                    <Input
                        placeholder={t('输入款号查找工艺')}
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        onPressEnter={search}
                    />
                    <Button loading={querying} onClick={search}>{t('查询')}</Button>
                </Space.Compact>
                <Select
                    placeholder={t('选择复制的工艺名称')}
                    value={selectedID || undefined}
                    onChange={setSelectedID}
                    loading={querying}
                    style={{width: '100%'}}
                    options={candidates.map((row) => ({
                        label: row.KnitProcessName ?? String(row.KnitProcessID),
                        value: String(row.KnitProcessID),
                    }))}
                />
            </Space>
        </Modal>
    );
};
