import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Input, Modal} from 'antd';
import {powerApi} from '@/api';
import type {UserAccount} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {
    createDialogFormBridge,
    type DialogFormBridgeContext,
    type DialogFormOutcome,
    useUIBridgeDialog,
} from '@/pages/agent/ui-bridge';
import {isBlank, toStringOrEmpty} from '@/utils';
import {DEFAULT_PASSWORD} from '../types';

type Props = {
    view: string;
    open: boolean;
    /** 要重置密码的用户（用户ID 与工号都取它） */
    record: UserAccount | null;
    onClose: () => void;
};

/**
 * 重置密码弹窗（旧客户端 `Views/Dialog/V0037/ChangePassword.cs`）。
 *
 * 标题是「{工号}密码重置」，只有一个「新密码」输入框，打开时默认填 `Abc123`。
 * 保存走 `userAccountChangePassword`（userID 与 newPassword 都走 query）。
 */
export const ChangePasswordModal: React.FC<Props> = ({view, open, record, onClose}) => {
    const {t} = usePageI18n();
    const {message} = App.useApp();
    const [newPassword, setNewPassword] = useState(DEFAULT_PASSWORD);
    const [saving, setSaving] = useState(false);

    // 每次打开都回到默认密码 Abc123（旧客户端构造函数里 textEdit1.Text = "Abc123"）
    useEffect(() => {
        if (!open) return;
        setNewPassword(DEFAULT_PASSWORD);
    }, [open]);

    const userID = toStringOrEmpty(record?.UserID).trim();
    const userNo = toStringOrEmpty(record?.UserNo).trim();
    const title = `${userNo}${t('密码重置')}`;

    const submit = useCallback(async (): Promise<DialogFormOutcome> => {
        if (isBlank(userID)) {
            onClose();
            return {ok: false, message: t('用户信息为空，请关闭后重新选择用户')};
        }
        const password = newPassword.trim();
        if (!password) return {ok: false, message: t('新密码不能为空')};

        setSaving(true);
        try {
            await powerApi.changeUserAccountPassword(userID, password);
            onClose();
            return {ok: true, message: t('密码修改成功')};
        } catch (error) {
            return {ok: false, message: ErrorMessage(error, t('密码修改失败'))};
        } finally {
            setSaving(false);
        }
    }, [newPassword, onClose, t, userID]);

    const confirm = () => {
        void submit().then((outcome) => {
            if (!outcome.ok) {
                void message.error(outcome.message);
                return;
            }
            void message.success(outcome.message);
        });
    };

    const bridgeContext = useMemo<DialogFormBridgeContext>(() => ({
        id: 'userChangePassword',
        title,
        mode: 'edit',
        recordId: userID || null,
        fields: () => [
            {id: 'NewPassword', label: t('新密码'), type: 'text', required: true, hint: '默认 Abc123，明文提交给后端'},
        ],
        values: () => ({NewPassword: newPassword}),
        write: (patch) => {
            if ('NewPassword' in patch) setNewPassword(toStringOrEmpty(patch.NewPassword));
        },
        lockReason: () => (saving ? t('保存中，暂时不能改') : null),
        submit,
        close: onClose,
        guide: {
            summary: `重置用户 ${userNo || '（未选中）'} 的登录密码`,
            steps: [
                '用 form.setMany 写 NewPassword（新密码，空串不行）',
                '再执行 form.submit 保存；成功后弹窗关闭',
            ],
            cautions: ['默认填的是 Abc123；这是管理员重置，不需要旧密码'],
        },
    }), [newPassword, onClose, saving, submit, t, title, userID, userNo]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={title}
            width={380}
            forceRender
            mask={{closable: false}}
            confirmLoading={saving}
            onOk={confirm}
            onCancel={onClose}
            okText={t('保存')}
            cancelText={t('取消')}
        >
            <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
                <span style={{whiteSpace: 'nowrap'}}>{t('新密码')}</span>
                <Input
                    autoComplete="off"
                    maxLength={50}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    onPressEnter={confirm}
                />
            </div>
        </Modal>
    );
};
