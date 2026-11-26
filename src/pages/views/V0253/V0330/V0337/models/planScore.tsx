import {useMemo} from 'react';
import {Input, Modal, Typography} from 'antd';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {usePageI18n} from '@/i18n/context';
import {createPlanScoreBridge, type PlanScoreBridgeContext} from './planScoreBridge';

export type PlanScoreModalProps = {
    open: boolean;
    view: string;
    score: string;
    analysis: string;
    onClose: () => void;
};

export function PlanScoreModal({
    open,
    view,
    score,
    analysis,
    onClose,
}: PlanScoreModalProps): React.ReactElement {
    const {t} = usePageI18n(view);
    const bridgeContext = useMemo<PlanScoreBridgeContext>(() => ({
        score,
        analysis,
        close: onClose,
    }), [score, analysis, onClose]);
    const bridge = useMemo(() => createPlanScoreBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t('计划得分')}
            width={620}
            footer={null}
            destroyOnHidden
            onCancel={onClose}
        >
            <div style={{marginTop: 12}}>
                <Typography.Text strong>{t('评分：')}</Typography.Text>
                <Typography.Text>{score}</Typography.Text>
            </div>
            <Typography.Text strong style={{display: 'block', marginTop: 12}}>{t('分析内容：')}</Typography.Text>
            <Input.TextArea
                value={analysis}
                readOnly
                autoSize={{minRows: 12, maxRows: 20}}
                style={{marginTop: 6}}
            />
        </Modal>
    );
}
