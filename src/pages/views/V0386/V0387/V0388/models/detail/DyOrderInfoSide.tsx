import React from 'react';
import {Timeline} from 'antd';
import {CHECK_STATUS_LABELS} from '../../constants';
import {toDayText} from './detailMappers';
import type {DyOrderCheckData, DyOrderErrData, DyOrderInfo} from "@/api/schemas/plm/dyOrder.ts";

type Props = {
    detail: DyOrderInfo;
    /** 打样核板 / TD 确认 / 客户确认三张记录 */
    checkRecords: DyOrderCheckData[];
    /** 异常（核板问题）记录 */
    errorRecords: DyOrderErrData[];
};

/** 一条记录：标题 + 时间 + 内容 */
const LogRow: React.FC<{ title: string; time?: string; user?: string; text?: string }> = ({
                                                                                              title,
                                                                                              time,
                                                                                              user,
                                                                                              text,
                                                                                          }) => (
    <div className="dy-log-row">
        <div>{title}{time ? `　${toDayText(time)}` : ''}{user ? `　${user}` : ''}</div>
        {text ? <div style={{color: '#6b7280'}}>{text}</div> : null}
    </div>
);

/**
 * 详情右侧：流程图与各类记录。
 *
 * 这些内容**不进打印**（旧系统也一样，打印件只有单据正文），
 * 所以整块在 `@media print` 下被 `.dy-detail-side` 隐藏。
 */
export const DyOrderInfoSide: React.FC<Props> = ({detail, checkRecords, errorRecords}) => {
    const produceWork = detail.ProduceWork ?? [];
    const changeLogs = detail.CustomerMemoLogs ?? [];
    const boardRecords = checkRecords.filter((item) => Number(item.CheckType) === 1);
    const tdRecords = checkRecords.filter((item) => Number(item.CheckType) === 2);
    const customerRecords = checkRecords.filter((item) => Number(item.CheckType) === 3);

    return (
        <div className="dy-detail-side">
            <div className="dy-side-block">
                <div className="dy-side-title">流程图</div>
                {produceWork.length === 0
                    ? <span className="dy-empty">暂无节点</span>
                    : (
                        <Timeline
                            items={produceWork.map((node, index) => ({
                                key: index,
                                color: node.Employee ? 'blue' : 'gray',
                                children: (
                                    <span style={{fontSize: 12}}>
                                        {`${node.WorkName ?? ''}-${node.Employee ?? ''}`}
                                        <br/>
                                        <span style={{color: '#9ca3af'}}>{toDayText(node.ScanTime)}</span>
                                    </span>
                                ),
                            }))}
                        />
                    )}
            </div>

            {changeLogs.length > 1 && (
                <div className="dy-side-block">
                    <div className="dy-side-title">{`客户要求变更记录（${changeLogs.length}）`}</div>
                    {changeLogs.map((log, index) => (
                        <LogRow
                            key={index}
                            title={String(log.CreateUser ?? '')}
                            time={log.CreateTime ?? undefined}
                            text={String(log.Memo ?? '')}
                        />
                    ))}
                </div>
            )}

            <div className="dy-side-block">
                <div className="dy-side-title">核板记录</div>
                {boardRecords.length === 0
                    ? <span className="dy-empty">暂无记录</span>
                    : boardRecords.map((item, index) => (
                        <LogRow
                            key={index}
                            title={CHECK_STATUS_LABELS[String(item.CheckStatus)] ?? '未判定'}
                            time={item.UpdateTime ?? undefined}
                            user={item.UpdateUser ?? undefined}
                            text={item.CheckMemo ?? undefined}
                        />
                    ))}
            </div>

            <div className="dy-side-block">
                <div className="dy-side-title">TD确认品质记录</div>
                {tdRecords.length === 0
                    ? <span className="dy-empty">暂无记录</span>
                    : tdRecords.map((item, index) => (
                        <LogRow
                            key={index}
                            title={CHECK_STATUS_LABELS[String(item.CheckStatus)] ?? '未判定'}
                            time={item.UpdateTime ?? undefined}
                            user={item.UpdateUser ?? undefined}
                            text={item.CheckMemo ?? undefined}
                        />
                    ))}
            </div>

            <div className="dy-side-block">
                <div className="dy-side-title">客户确认品质记录</div>
                {customerRecords.length === 0
                    ? <span className="dy-empty">暂无记录</span>
                    : customerRecords.map((item, index) => (
                        <LogRow
                            key={index}
                            title={CHECK_STATUS_LABELS[String(item.CheckStatus)] ?? '未判定'}
                            time={item.UpdateTime ?? undefined}
                            user={item.UpdateUser ?? undefined}
                            text={item.CheckMemo ?? undefined}
                        />
                    ))}
            </div>

            <div className="dy-side-block">
                <div className="dy-side-title">异常问题记录</div>
                {errorRecords.length === 0
                    ? <span className="dy-empty">暂无记录</span>
                    : errorRecords.map((item, index) => (
                        <LogRow
                            key={index}
                            title={String(item.TDType ?? '')}
                            time={item.CreateTime ?? undefined}
                            user={item.CreateUser ?? undefined}
                            text={[item.TDPart, item.Pass, item.TDMemo].filter(Boolean).join(' / ')}
                        />
                    ))}
            </div>
        </div>
    );
};
