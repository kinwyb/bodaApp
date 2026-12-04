import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Button, Input, Modal, Select, Space} from 'antd';
import type {SewProcess} from '@/api';
import {sewProcessApi} from '@/api';
import {ErrorMessage} from '@/api/request';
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
    /** 弹窗打开时带进来的款号（当前详情的款号） */
    styleCode: string;
    /** 当前工艺 ID，不允许复制自己 */
    currentID: string;
    onClose: () => void;
    /** 确认后把选中的工艺 ID 交给页面，由页面调表单的 copyMaterialsFrom */
    onCopy: (processID: string) => Promise<void>;
};

/**
 * 复制工艺弹窗（旧站 c0ba 的复制工艺）。
 *
 * 命令条上的「复制工艺」命令只负责打开它；查询候选、选中校验留在这里，
 * 真正把来源工艺的 BOM 灌进当前表单由页面转调 `formRef.current.copyMaterialsFrom`。
 */
export const CopyProcessModal: React.FC<Props> = ({view, open, styleCode, currentID, onClose, onCopy}) => {
    const {t} = usePageI18n();
    const {message} = App.useApp();
    const [code, setCode] = useState(styleCode);
    const [candidates, setCandidates] = useState<SewProcess[]>([]);
    const [selectedID, setSelectedID] = useState('');
    const [querying, setQuerying] = useState(false);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async (keyword: string): Promise<SewProcess[]> => {
        if (!keyword.trim()) return [];
        setQuerying(true);
        try {
            const res = await sewProcessApi.list({StyleCode: keyword.trim()}, {page: 1, pageSize: 100});
            const rows = res.data ?? [];
            setCandidates(rows);
            return rows;
        } catch (error) {
            void message.error(ErrorMessage(error, t('查询工艺失败')));
            return [];
        } finally {
            setQuerying(false);
        }
    }, [message, t]);

    // destroyOnHidden 保证每次打开都是新挂载，初值即当前款号；这里只负责拉候选
    useEffect(() => {
        if (!open || !styleCode.trim()) return;
        void load(styleCode);
    }, [open, styleCode, load]);

    const submit = useCallback(async (): Promise<DialogFormOutcome> => {
        if (!selectedID) return {ok: false, message: t('请选择要复制的工艺')};
        if (selectedID === currentID) return {ok: false, message: t('相同工艺不可复制')};
        setSaving(true);
        try {
            await onCopy(selectedID);
            return {ok: true, message: '已把来源工艺的 BOM 复制到当前表单；执行 edit 保存后才入库'};
        } catch (error) {
            return {ok: false, message: ErrorMessage(error, t('复制失败'))};
        } finally {
            setSaving(false);
        }
    }, [currentID, onCopy, selectedID, t]);

    const confirm = () => {
        void submit().then((outcome) => {
            if (!outcome.ok) void message.error(outcome.message);
        });
    };

    const bridgeContext = useMemo<DialogFormBridgeContext>(() => ({
        id: 'sewProcessCopy',
        title: t('复制工艺'),
        mode: 'copy',
        fields: () => [
            {id: 'StyleCode', label: '款号', type: 'text'},
            {
                id: 'SewProcessID',
                label: '来源工艺',
                type: 'select',
                options: candidates.map((row) => String(row.SewProcessID ?? '')).filter(Boolean),
                hint: candidates.length > 0
                    ? candidates
                        .slice(0, 20)
                        .map((row) => `${String(row.SewProcessName ?? '')}=${String(row.SewProcessID ?? '')}`)
                        .join(' / ')
                    : '先执行 candidates.query 按款号查询候选工艺',
            },
        ],
        values: () => ({StyleCode: code, SewProcessID: selectedID}),
        write: (patch) => {
            if ('StyleCode' in patch) setCode(String(patch.StyleCode ?? ''));
            if ('SewProcessID' in patch) setSelectedID(String(patch.SewProcessID ?? ''));
        },
        lockReason: () => saving ? '保存中，暂时不能改' : null,
        submit,
        close: onClose,
        extraActions: () => [{
            id: 'candidates.query',
            label: '按款号查询候选工艺',
            group: 'form',
            effect: 'action',
            params: [{
                name: 'StyleCode',
                type: 'text',
                hint: '要查询的款号；不传则用当前表单里的款号',
            }],
        }],
        extraHandlers: {
            'candidates.query': async (params) => {
                const keyword = params.StyleCode !== undefined
                    ? String(params.StyleCode ?? '').trim()
                    : code.trim();
                if (!keyword) throw new Error('需要款号：先 form.set StyleCode，或给 candidates.query 传 StyleCode');
                if (keyword !== code) setCode(keyword);
                const rows = await load(keyword);
                return {
                    total: rows.length,
                    candidates: rows.map((row) => ({
                        SewProcessID: String(row.SewProcessID ?? ''),
                        SewProcessName: String(row.SewProcessName ?? ''),
                        StyleCode: String(row.StyleCode ?? ''),
                    })),
                    note: '选中来源工艺后执行 form.submit；复制只改当前页面 BOM，还要 edit 保存',
                };
            },
        },
        guide: {
            summary: '按款号查询同款缝制工艺，并把来源工艺的 BOM 复制到当前详情',
            steps: [
                '可先用 form.set 设置 StyleCode，再执行 candidates.query',
                '从 candidates.query 的候选里选 SewProcessID，用 form.set 或 form.setMany 写入',
                '执行 form.submit 复制 BOM；弹窗关闭后还要在详情执行 edit 保存',
            ],
            cautions: ['来源工艺不能是当前工艺', '复制只包含 BOM，不复制工序明细'],
        },
    }), [candidates, code, load, onClose, saving, selectedID, submit, t]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t('复制工艺')}
            onCancel={onClose}
            onOk={confirm}
            okText={t('确定复制')}
            cancelText={t('取消')}
            confirmLoading={saving}
            destroyOnHidden
            maskClosable={false}
        >
            <Space direction="vertical" style={{width: '100%'}}>
                <Space.Compact style={{width: '100%'}}>
                    <Input
                        placeholder={t('输入款号查找工艺')}
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        onPressEnter={() => void load(code)}
                    />
                    <Button loading={querying} onClick={() => void load(code)}>{t('查询')}</Button>
                </Space.Compact>
                <Select
                    placeholder={t('选择复制的工艺名称')}
                    value={selectedID || undefined}
                    onChange={setSelectedID}
                    loading={querying}
                    style={{width: '100%'}}
                    options={candidates.map((row) => ({
                        label: row.SewProcessName ?? String(row.SewProcessID),
                        value: String(row.SewProcessID),
                    }))}
                />
            </Space>
        </Modal>
    );
};
