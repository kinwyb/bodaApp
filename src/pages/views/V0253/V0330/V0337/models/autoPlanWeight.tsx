import {useEffect, useMemo, useState} from 'react';
import {Alert, App, Checkbox, Col, InputNumber, Modal, Row, Select, Space, Typography} from 'antd';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {usePageI18n} from '@/i18n/context';
import type {AutoPlanWeightDraft, MachineMode} from '../types';
import {
    createAutoPlanWeightBridge,
    type AutoPlanWeightBridgeContext,
    WEIGHT_ITEMS,
} from './autoPlanWeightBridge';

export type AutoPlanWeightModalProps = {
    open: boolean;
    view: string;
    initial: AutoPlanWeightDraft;
    onApply: (draft: AutoPlanWeightDraft) => void;
    onClose: () => void;
};

function cloneDraft(draft: AutoPlanWeightDraft): AutoPlanWeightDraft {
    const scores: Record<number, number[]> = {};
    Object.entries(draft.ScoresWeight).forEach(([key, value]) => {
        scores[Number(key)] = value.slice();
    });
    return {...draft, ScoresWeight: scores};
}

export function AutoPlanWeightModal({
    open,
    view,
    initial,
    onApply,
    onClose,
}: AutoPlanWeightModalProps): React.ReactElement {
    const [draft, setDraft] = useState<AutoPlanWeightDraft>(() => cloneDraft(initial));
    const [error, setError] = useState<string>();
    const {message} = App.useApp();
    const {t} = usePageI18n(view);

    useEffect(() => {
        if (!open) return;
        setDraft(cloneDraft(initial));
        setError(undefined);
    }, [open, initial]);

    const applyPatch = (patch: Partial<AutoPlanWeightDraft>) => {
        setDraft((current) => ({
            ...current,
            ...patch,
            ScoresWeight: patch.ScoresWeight ? cloneDraft({...current, ...patch}).ScoresWeight : current.ScoresWeight,
        }));
    };

    const submit = async () => {
        if (draft.OrderMaxOutDay < 0 || draft.MaxMachineCount < 0) {
            throw new Error(t('超期天数与机台数不能为负数'));
        }
        onApply(cloneDraft(draft));
        void message.success(t('计划权重已保存'));
        onClose();
    };

    const bridgeContext = useMemo<AutoPlanWeightBridgeContext>(() => ({
        draft,
        error,
        applyPatch,
        submit,
        close: onClose,
    }), [draft, error, onClose]);
    const bridge = useMemo(() => createAutoPlanWeightBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t('计划权重')}
            width={560}
            okText={t('确认')}
            cancelText={t('取消')}
            onOk={() => {
                void submit().catch((saveError: unknown) => {
                    setError(saveError instanceof Error ? saveError.message : t('权重保存失败'));
                });
            }}
            onCancel={onClose}
            destroyOnHidden
        >
            <div style={{paddingTop: 8}}>
                {error ? <Alert type="error" showIcon message={error} style={{marginBottom: 12}}/> : null}
                <Row gutter={16} style={{marginBottom: 12}}>
                    <Col span={12}>
                        <Typography.Text>{t('允许超期的最大天数')}</Typography.Text>
                        <InputNumber
                            min={0}
                            precision={0}
                            value={draft.OrderMaxOutDay}
                            onChange={(value) => applyPatch({OrderMaxOutDay: Number(value ?? 0)})}
                            style={{width: '100%', marginTop: 4}}
                        />
                    </Col>
                    <Col span={12}>
                        <Typography.Text>{t('同任务允许最多机台数')}</Typography.Text>
                        <InputNumber
                            min={0}
                            precision={0}
                            value={draft.MaxMachineCount}
                            onChange={(value) => applyPatch({MaxMachineCount: Number(value ?? 0)})}
                            style={{width: '100%', marginTop: 4}}
                        />
                    </Col>
                </Row>

                <div style={{display: 'grid', gridTemplateColumns: '48px minmax(0, 1fr) 84px 84px 84px', gap: '8px 10px', alignItems: 'center'}}>
                    <span/>
                    <span/>
                    {(['高', '中', '低'] as const).map((label) => (
                        <Typography.Text key={label} type="secondary" style={{textAlign: 'center'}}>
                            {t(label)}
                        </Typography.Text>
                    ))}
                    {WEIGHT_ITEMS.map((item, index) => (
                        <WeightRow
                            key={item.title}
                            title={t(item.title)}
                            kind={item.kind}
                            kindColor={item.kindColor}
                            values={draft.ScoresWeight[index] ?? [0, 0, 0]}
                            onChange={(levelIndex, value) => {
                                const nextScores = {
                                    ...draft.ScoresWeight,
                                    [index]: draft.ScoresWeight[index].slice(),
                                };
                                nextScores[index][levelIndex] = value;
                                applyPatch({ScoresWeight: nextScores});
                            }}
                        />
                    ))}
                </div>

                <Space style={{marginTop: 16}} align="center" size={16} wrap>
                    <Typography.Text>{t('机器模式')}</Typography.Text>
                    <Select<MachineMode>
                        value={draft.UseMaxMachines}
                        style={{width: 120}}
                        options={[
                            {value: 0, label: t('不限')},
                            {value: -1, label: t('尽量少')},
                            {value: 1, label: t('尽量多')},
                        ]}
                        onChange={(value) => applyPatch({UseMaxMachines: value})}
                    />
                    <Checkbox
                        checked={draft.SkipSunday}
                        onChange={(event) => applyPatch({SkipSunday: event.target.checked})}
                    >
                        {t('跳过星期天')}
                    </Checkbox>
                </Space>
            </div>
        </Modal>
    );
}

function WeightRow({
    title,
    kind,
    kindColor,
    values,
    onChange,
}: {
    title: string;
    kind: string;
    kindColor: string;
    values: number[];
    onChange: (levelIndex: number, value: number) => void;
}): React.ReactElement {
    const {t} = usePageI18n();
    return (
        <>
            <Typography.Text style={{color: kindColor}}>{t(kind)}</Typography.Text>
            <Typography.Text>{title}</Typography.Text>
            {[0, 1, 2].map((levelIndex) => (
                <InputNumber
                    key={levelIndex}
                    precision={0}
                    value={values[levelIndex] ?? 0}
                    onChange={(value) => onChange(levelIndex, Number(value ?? 0))}
                    style={{width: 76}}
                    aria-label={`${title}-${t(levelIndex === 0 ? '高' : levelIndex === 1 ? '中' : '低')}`}
                />
            ))}
        </>
    );
}
