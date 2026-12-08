import React from 'react';
import {Tag, Timeline} from 'antd';
import {CHECK_STATUS_LABELS} from '../../constants';
import {toDayText, toMinuteText} from './detailMappers';
import type {DyOrderCheckData, DyOrderErrData, DyOrderInfo} from "@/api/schemas/plm/dyOrder.ts";

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


type Props = {
    detail: DyOrderInfo;
    /**
     * 三类品质确认记录**按来源分开传**，不要拼成一个数组让这里按 `CheckType` 过滤：
     * 那个字段接口不返回，`Number(undefined)` 恒为 NaN，三个区块会全部显示「暂无记录」。
     */
    boardRecords: DyOrderCheckData[];
    tdRecords: DyOrderCheckData[];
    customerRecords: DyOrderCheckData[];
    /** 异常（核板问题）记录 */
    errorRecords: DyOrderErrData[];
};

/** 状态色：2=合格（绿）、1=不合格（红）、其它（未判定 / 问题类别）用灰 */
function toneOf(status: unknown): 'success' | 'error' | 'default' {
    const value = Number(status);
    if (value === 2) return 'success';
    if (value === 1) return 'error';
    return 'default';
}

type LogRowProps = {
    /** 左侧标签：品质状态或问题类别，按 `tone` 上色 */
    tag: string;
    tone?: 'success' | 'error' | 'default';
    /** 标签右侧的正文（如变更人），标签与它二选一或并存 */
    title?: string;
    time?: string;
    user?: string;
    /**
     * 时间显示到分钟。
     *
     * 品质确认 / 异常记录按天记就够了；客户要求变更可能一天改好几次，
     * 只显示日期会让两条记录看起来完全一样。
     */
    preciseTime?: boolean;
    /** 记录内容，单独一行 */
    text?: string;
};

/**
 * 一条记录。
 *
 * 版式是「标签 + 标题」「时间 · 人」靠右、内容另起一行 —— 以前三者挤在一行用全角空格分隔，
 * 一长就糊成一片，也看不出哪条合格哪条不合格。
 */
const LogRow: React.FC<LogRowProps> = ({tag, tone = 'default', title, time, user, preciseTime, text}) => {
    const timeText = preciseTime ? toMinuteText(time) : toDayText(time);
    const meta = [timeText, user].filter(Boolean).join(' · ');
    return (
        <div className="dy-log-row">
            <div className="dy-log-head">
                <Tag color={tone === 'default' ? undefined : tone} className="dy-log-tag">{tag}</Tag>
                {title ? <span className="dy-log-title">{title}</span> : null}
                {meta ? <span className="dy-log-meta">{meta}</span> : null}
            </div>
            {text ? <div className="dy-log-text">{text}</div> : null}
        </div>
    );
};

/**
 * 详情右侧：流程图与各类记录。
 *
 * 这些内容**不进打印**（旧系统也一样，打印件只有单据正文），
 * 所以整块在 `@media print` 下被 `.dy-detail-side` 隐藏。
 */
export const DyOrderInfoSide: React.FC<Props> = ({
                                                     detail,
                                                     boardRecords,
                                                     tdRecords,
                                                     customerRecords,
                                                     errorRecords,
                                                 }) => {
    const produceWork = detail.ProduceWork ?? [];
    const changeLogs = detail.CustomerMemoLogs ?? [];

    return (
        <div className="dy-detail-side">
            <div className="dy-side-block dy-side-flow">
                <div className="dy-side-title">{t("流程图")}</div>
                {produceWork.length === 0
                    ? <span className="dy-empty">{t("暂无节点")}</span>
                    : (
                        <Timeline
                            items={produceWork.map((node, index) => ({
                                key: index,
                                color: node.Employee ? 'blue' : 'gray',
                                /*
                                 * antd v6 起 `items.children` 已废弃（dev 会打 deprecation 警告），
                                 * 用 `content` 承载节点内容。
                                 */
                                content: (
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

            <div className="dy-side-records">
                {changeLogs.length > 1 && (
                    <div className="dy-side-block">
                        <div className="dy-side-title">
                            {t('客户要求变更记录（{count}）', {vars: {count: changeLogs.length}})}
                        </div>
                        {changeLogs.map((log, index) => (
                            <LogRow
                                key={index}
                                /*
                                 * 这一块的主体是**内容**，人 / 时间只是副信息：
                                 * 之前读的是 `log.Memo`，而接口字段叫 `CustomerMemo`（见
                                 * DyOrderCustomerMemoLogSchema），于是每条都只剩一个标签和时间 ——
                                 * 看起来像「只有人员和时间，没有内容」。
                                 */
                                tag={t('变更')}
                                time={log.CreateTime ?? undefined}
                                user={log.CreateUser ?? undefined}
                                preciseTime={true}
                                text={String(log.CustomerMemo ?? '').trim() || t('（本次变更没有填写内容）')}
                            />
                        ))}
                    </div>
                )}

                <div className="dy-side-block">
                    <div className="dy-side-title">{t("核板记录")}</div>
                    {boardRecords.length === 0
                        ? <span className="dy-empty">{t("暂无记录")}</span>
                        : boardRecords.map((item, index) => (
                            <LogRow
                                key={index}
                                tag={t(CHECK_STATUS_LABELS[String(item.CheckStatus)] ?? '未判定')}
                                tone={toneOf(item.CheckStatus)}
                                time={item.UpdateTime ?? undefined}
                                user={item.UpdateUser ?? undefined}
                                text={item.CheckMemo ?? undefined}
                            />
                        ))}
                </div>

                <div className="dy-side-block">
                    <div className="dy-side-title">{t("TD确认品质记录")}</div>
                    {tdRecords.length === 0
                        ? <span className="dy-empty">{t("暂无记录")}</span>
                        : tdRecords.map((item, index) => (
                            <LogRow
                                key={index}
                                tag={t(CHECK_STATUS_LABELS[String(item.CheckStatus)] ?? '未判定')}
                                tone={toneOf(item.CheckStatus)}
                                time={item.UpdateTime ?? undefined}
                                user={item.UpdateUser ?? undefined}
                                text={item.CheckMemo ?? undefined}
                            />
                        ))}
                </div>

                <div className="dy-side-block">
                    <div className="dy-side-title">{t("客户确认品质记录")}</div>
                    {customerRecords.length === 0
                        ? <span className="dy-empty">{t("暂无记录")}</span>
                        : customerRecords.map((item, index) => (
                            <LogRow
                                key={index}
                                tag={t(CHECK_STATUS_LABELS[String(item.CheckStatus)] ?? '未判定')}
                                tone={toneOf(item.CheckStatus)}
                                time={item.UpdateTime ?? undefined}
                                user={item.UpdateUser ?? undefined}
                                text={item.CheckMemo ?? undefined}
                            />
                        ))}
                </div>

                <div className="dy-side-block">
                    <div className="dy-side-title">{t("异常问题记录")}</div>
                    {errorRecords.length === 0
                        ? <span className="dy-empty">{t("暂无记录")}</span>
                        : errorRecords.map((item, index) => (
                            <LogRow
                                key={index}
                                /*
                                 * 异常记录的字段只有 Memo / CreateTime / CreateUser ——
                                 * 这里以前读的 TDType / TDPart / Pass / TDMemo 是品质确认的字段，
                                 * 这个接口不返回，读出来全是空。
                                 */
                                tag={t('异常')}
                                tone="error"
                                time={item.CreateTime ?? undefined}
                                user={item.CreateUser ?? undefined}
                                text={String(item.Memo ?? '')}
                            />
                        ))}
                </div>
            </div>
        </div>
    );
};
