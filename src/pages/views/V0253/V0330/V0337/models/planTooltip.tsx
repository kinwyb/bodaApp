import dayjs from 'dayjs';
import {Col, Row} from 'antd';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';
import {usePageI18n} from '@/i18n/context';
import type {AutoPlanRow} from '../types';

const STATUS_COLORS: Record<number, string> = {
    0: '#3cb371',
    1: '#a52a2a',
    2: '#ffa500',
    3: '#808080',
};

function formatDateTime(value: unknown): string {
    const date = dayjs(value as string);
    return date.isValid() ? date.format('YYYY-MM-DD HH:mm:ss') : '';
}

function InfoItem({
                      label,
                      children,
                      valueColor,
                  }: {
    label: string;
    children: React.ReactNode;
    valueColor?: string;
}): React.ReactElement {
    return (
        <div style={{display: 'flex', gap: 6, minWidth: 0, whiteSpace: 'nowrap'}}>
            <span style={{flex: '0 0 auto'}}>{label}</span>
            <span
                style={{
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    color: valueColor,
                }}
            >
                {children}
            </span>
        </div>
    );
}

/** 旧客户端 `PlanRowFlyout` 的悬停详情卡 */
export function PlanTooltip({record}: { record: Record<string, unknown> }): React.ReactElement | null {
    const {t} = usePageI18n();
    const plan = record as AutoPlanRow;
    if (toNumberOrZero(plan.IsAdd) === 1) return null;
    const status = toNumberOrZero(plan.Status);
    const background = STATUS_COLORS[status] ?? '#3cb371';
    const whiteText = status === 1 || status === 3;
    const start = dayjs(plan.StartDate as string);
    const showStore = !start.isValid() || start.diff(dayjs(), 'day') <= 3;
    const statusName =
        status === 0
            ? t('正常')
            : status === 1
              ? t('超出计划结束')
              : status === 2
                ? t('警告')
                : status === 3
                  ? t('占用')
                  : '';

    return (
        <div style={{width: '100%', minWidth: 0}}>
            <div
                style={{
                    background,
                    color: whiteText ? '#fff' : '#1f1f1f',
                    padding: '10px 14px',
                    fontWeight: 700,
                    marginBottom: 10,
                    boxSizing: 'border-box',
                }}
            >
                {toStringOrEmpty(plan.Description)}
            </div>
            <Row gutter={[8, 6]}>
                <Col span={14}>
                    <InfoItem label={t('项目号：')}>{toStringOrEmpty(plan.ProjectCode)}</InfoItem>
                </Col>
                <Col span={10}>
                    <InfoItem label={t('剩余数量：')} valueColor="#ff4d4f">
                        {toNumberOrZero(plan.Qty)}
                    </InfoItem>
                </Col>
                <Col span={24}>
                    <InfoItem label={t('物料编码：')}>{toStringOrEmpty(plan.ProductCode)}</InfoItem>
                </Col>
                <Col span={24}>
                    <InfoItem label={t('开始时间：')}>{formatDateTime(plan.StartDate)}</InfoItem>
                </Col>
                <Col span={24}>
                    <InfoItem label={t('结束时间：')}>{formatDateTime(plan.EndDate)}</InfoItem>
                </Col>
                <Col span={24}>
                    <InfoItem label={t('缝制结束：')}>
                        {formatDateTime(plan.PlanEndDate).slice(0, 10)}
                    </InfoItem>
                </Col>
                <Col span={12}>
                    <InfoItem label={t('状态：')}>{statusName}</InfoItem>
                </Col>
                {showStore && toNumberOrZero(plan.HasStore) !== 1 ? (
                    <Col span={12}>
                        <InfoItem label={t('库存数量：')}>{toNumberOrZero(plan.StoreQty)}</InfoItem>
                    </Col>
                ) : null}
                <Col span={24}>
                    <InfoItem label={t('更新：')}>
                        {toStringOrEmpty(plan.UpdateUser)}
                        {plan.UpdateTime ? ` (${formatDateTime(plan.UpdateTime)})` : ''}
                    </InfoItem>
                </Col>
            </Row>
        </div>
    );
}
