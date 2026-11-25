import dayjs from 'dayjs';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';
import type {AutoPlanRow} from '../types';

const STATUS_COLORS: Record<number, string> = {
    0: '#3cb371',
    1: '#a52a2a',
    2: '#ffa500',
    3: '#808080',
};

const STATUS_NAMES: Record<number, string> = {
    0: '正常',
    1: '超出计划结束',
    2: '警告',
    3: '占用',
};

function formatDateTime(value: unknown): string {
    const date = dayjs(value as string);
    return date.isValid() ? date.format('YYYY-MM-DD HH:mm:ss') : '';
}

/** 旧客户端 `PlanRowFlyout` 的悬停详情卡 */
export function PlanTooltip({record}: {record: Record<string, unknown>}): React.ReactElement | null {
    const plan = record as AutoPlanRow;
    if (toNumberOrZero(plan.IsAdd) === 1) return null;
    const status = toNumberOrZero(plan.Status);
    const background = STATUS_COLORS[status] ?? '#3cb371';
    const whiteText = status === 1 || status === 3;
    const start = dayjs(plan.StartDate as string);
    const showStore = !start.isValid() || start.diff(dayjs(), 'day') <= 3;

    return (
        <div style={{minWidth: 330}}>
            <div
                style={{
                    background,
                    color: whiteText ? '#fff' : '#1f1f1f',
                    padding: '10px 14px',
                    fontWeight: 700,
                    marginBottom: 10,
                }}
            >
                {toStringOrEmpty(plan.Description)}
            </div>
            <div style={{display: 'grid', gridTemplateColumns: '72px 1fr 72px 1fr', rowGap: 6}}>
                <span>项目号：</span>
                <span>{toStringOrEmpty(plan.ProjectCode)}</span>
                <span>剩余数量：</span>
                <span style={{color: '#ff4d4f', fontWeight: 600}}>{toNumberOrZero(plan.AllQty)}</span>

                <span>物料编码：</span>
                <span>{toStringOrEmpty(plan.ProductCode)}</span>
                <span/>
                <span/>

                <span>开始时间：</span>
                <span>{formatDateTime(plan.StartDate)}</span>
                <span/>
                <span/>

                <span>结束时间：</span>
                <span>{formatDateTime(plan.EndDate)}</span>
                <span/>
                <span/>

                <span>缝制结束：</span>
                <span>{formatDateTime(plan.PlanEndDate).slice(0, 10)}</span>
                <span>状态：</span>
                <span>{STATUS_NAMES[status] ?? ''}</span>

                <span>更新：</span>
                <span style={{gridColumn: '2 / span 3'}}>
                    {toStringOrEmpty(plan.UpdateUser)}
                    {plan.UpdateTime ? ` (${formatDateTime(plan.UpdateTime)})` : ''}
                </span>

                {showStore && toNumberOrZero(plan.HasStore) !== 1 ? (
                    <>
                        <span>库存数量：</span>
                        <span>{toNumberOrZero(plan.StoreQty)}</span>
                        <span/>
                        <span/>
                    </>
                ) : null}
            </div>
        </div>
    );
}
