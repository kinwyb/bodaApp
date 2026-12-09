import React, {useCallback, useMemo, useState} from 'react';
import {App, Modal, Select} from 'antd';
import {ErrorMessage} from '@/api/request';
import {createDialogFormBridge, useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {setSewBatchOut} from '@/services/planLoad';

type Props = {
    open: boolean;
    view: string;
    planOrderLoadIds: string[];
    currentOrgId: string;
    onSaved: () => void;
    onClose: () => void;
};

function factoryOptions(orgId: string): Array<{value: string; label: string}> {
    if (orgId === '0001E610000000KWHO9D') {
        return [
            {value: '义乌棒杰', label: '义乌棒杰'},
            {value: '山西棒杰', label: '山西棒杰'},
        ];
    }
    if (orgId === '0001E610000000KTWQDG') {
        return [
            {value: '义乌棒杰', label: '义乌棒杰'},
            {value: '越南棒杰', label: '越南棒杰'},
        ];
    }
    return [
        {value: '义乌棒杰', label: '义乌棒杰'},
        {value: '越南棒杰', label: '越南棒杰'},
        {value: '山西棒杰', label: '山西棒杰'},
    ];
}

export function PlanLoadSewFactoryModal({
    open,
    view,
    planOrderLoadIds,
    currentOrgId,
    onSaved,
    onClose,
}: Props): React.ReactElement {
    const {message} = App.useApp();
    const options = useMemo(() => factoryOptions(currentOrgId), [currentOrgId]);
    const [workPlace, setWorkPlace] = useState(options[0]?.value ?? '');
    const [saving, setSaving] = useState(false);

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (!workPlace) return {ok: false, message: '请设置产地'};
        setSaving(true);
        try {
            await setSewBatchOut(planOrderLoadIds, workPlace);
            void message.success('设置成功');
            onSaved();
            return {ok: true, message: `已设置 ${planOrderLoadIds.length} 行的产地为 ${workPlace}`};
        } catch (error) {
            const text = ErrorMessage(error, '保存失败');
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [workPlace, planOrderLoadIds, message, onSaved]);

    const bridge = useMemo(() => createDialogFormBridge(() => ({
        id: 'planLoadSewFactory',
        title: '标记子厂',
        fields: () => [{
            id: 'workPlace',
            label: '产地',
            type: 'select',
            value: workPlace,
            options: options.map((option) => option.value),
            required: true,
        }],
        values: () => ({workPlace}),
        write: (patch) => setWorkPlace(String(patch.workPlace ?? '')),
        submit,
        close: onClose,
        lockReason: () => saving ? '保存中' : null,
        guide: {
            summary: '标记子厂：给选中的缝制订单批量设置产地',
            cautions: ['保存后订单的 WorkPlace 会被覆盖'],
        },
    })), [workPlace, options, saving, submit, onClose]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title="标记子厂"
            onCancel={onClose}
            onOk={() => { void submit().then((outcome) => { if (outcome.ok) onClose(); }); }}
            okText="保存"
            cancelText="取消"
            confirmLoading={saving}
            destroyOnHidden
        >
            <Select
                style={{width: '100%'}}
                value={workPlace}
                options={options}
                onChange={setWorkPlace}
                placeholder="请选择产地"
            />
        </Modal>
    );
}
