import React from 'react';
import {buildColorSizeMatrix, toDayText, totalQty} from './detailMappers';
import {YP_LEVEL_LABELS} from "@/pages/views/V0386/V0387/V0388/constants.ts";
import type {DyOrderInfo} from "@/api/schemas/plm/dyOrder.ts";
import {toStringOrEmpty} from "@/utils";

type Props = {
    detail: DyOrderInfo;
};

/** 一行「标签：值」 */
const Field: React.FC<{ label: string; value?: React.ReactNode }> = ({label, value}) => (
    <div className="dy-field">
        <span className="dy-field-label">{label}：</span>
        {value ?? ''}
    </div>
);

/**
 * 详情正文（**打印区**）。
 *
 * 这块的 DOM 就是 `#dy-print-root` 的内容，所以：
 * - 只用普通 div / table，不用 antd Table（表头与分页会被打进纸里）；
 * - 顺序与旧系统逐段对齐，改顺序等于改打印件的版式。
 */
export const DyOrderInfoMain: React.FC<Props> = ({detail}) => {
    const matrix = buildColorSizeMatrix(detail.ColorSize);
    const sewItems = detail.SewItems ?? [];
    const dyeChecks = detail.DyeCheckData ?? [];

    return (
        <div id="dy-print-root" className="dy-detail-main">
            <div className="dy-head">
                <div className="dy-head-fields">
                    <Field label="打样单号" value={detail.StyleCode}/>
                    <Field label="款式名称" value={detail.ProductName}/>
                    <Field label="开单日期" value={toDayText(detail.SubmitTime ?? detail.CreateTime)}/>
                    <Field label="样品类别" value={detail.SimpleTypeName}/>
                    <Field label="样品等级"
                           value={YP_LEVEL_LABELS[toStringOrEmpty(detail.YPLevel)] ?? ''}/>
                    <Field label="生产基地" value={detail.WorkPlace}/>
                    <Field label="产品类型" value={detail.ProductType}/>
                    <Field label="客户代号" value={detail.Customer}/>
                    <Field label="订单号" value={detail.OrderCode}/>
                    <Field label="业务员" value={detail.Ywy}/>
                    <Field label="打样师傅" value={detail.DyUser}/>
                    <Field label="难度系数" value={detail.DiffcultyName}/>
                    <Field label="样品交期" value={toDayText(detail.EndDate)}/>
                    <Field label="研发计划交期" value={toDayText(detail.PlanEndDate)}/>
                    <Field label="数量合计" value={totalQty(detail.ColorSize) || ''}/>
                </div>
                <div className="dy-head-image">
                    {detail.Image
                        ? <img src={detail.Image} alt={String(detail.ProductName ?? '样品图')}/>
                        : '暂无图片'}
                </div>
            </div>

            <div className="dy-block">
                <div className="dy-block-title">客户要求</div>
                <div className="dy-block-body">{detail.CustomerMemo || '—'}</div>
            </div>

            <div className="dy-block">
                <div className="dy-block-title">染色要求</div>
                <div className="dy-block-body">{detail.DyeMemo || '—'}</div>
            </div>

            <div className="dy-block">
                <div className="dy-block-title">染色师傅意见</div>
                <div className="dy-block-body">
                    {dyeChecks.length === 0
                        ? <span className="dy-empty">未填写</span>
                        : dyeChecks.map((row, index) => (
                            <div key={row.DyOrderDyeCheckDataID ?? index}>
                                {`${index + 1}、${row.Question ?? ''}：${row.IsSucc === 0 ? '否' : row.IsSucc === 1 ? '是' : '未答'}`}
                                {row.IsSucc === 0 && row.LevelMemo
                                    ? <span>{`　等级评估：${row.LevelMemo}`}</span>
                                    : null}
                            </div>
                        ))}
                </div>
            </div>

            <div className="dy-block">
                <div className="dy-block-title">样衣颜色、尺码、数量</div>
                {matrix.colors.length === 0
                    ? <span className="dy-empty">没有颜色尺码数据</span>
                    : (
                        <table className="dy-matrix">
                            <thead>
                            <tr>
                                <th>颜色</th>
                                {matrix.sizes.map((size) => <th key={size}>{size}</th>)}
                                <th>小计</th>
                            </tr>
                            </thead>
                            <tbody>
                            {matrix.colors.map((color) => {
                                const rowTotal = matrix.sizes.reduce(
                                    (sum, size) => sum + (matrix.qtyOf(color, size) ?? 0),
                                    0,
                                );
                                return (
                                    <tr key={color}>
                                        <td className="dy-color-cell">{color}</td>
                                        {matrix.sizes.map((size) => (
                                            <td key={size}>{matrix.qtyOf(color, size) ?? ''}</td>
                                        ))}
                                        <td>{rowTotal}</td>
                                    </tr>
                                );
                            })}
                            <tr>
                                <td className="dy-color-cell">合计</td>
                                {matrix.sizes.map((size) => (
                                    <td key={size}>
                                        {matrix.colors.reduce(
                                            (sum, color) => sum + (matrix.qtyOf(color, size) ?? 0),
                                            0,
                                        )}
                                    </td>
                                ))}
                                <td>{totalQty(detail.ColorSize)}</td>
                            </tr>
                            </tbody>
                        </table>
                    )}
            </div>

            <div className="dy-block">
                <div className="dy-block-title">打样备注<span
                    className="dy-empty">（备注是重要内容信息，研发部必须重视）</span></div>
                <div className="dy-block-body">
                    {detail.Memo || '—'}
                </div>
            </div>

            <div className="dy-block">
                <div className="dy-block-title">缝制辅料</div>
                {sewItems.length === 0
                    ? <span className="dy-empty">没有辅料</span>
                    : (
                        <div>
                            <div className="dy-sew-head">
                                <div className="dy-sew-cell dy-sew-c1">辅料类别</div>
                                <div className="dy-sew-cell dy-sew-c2">辅料颜色</div>
                                <div className="dy-sew-cell dy-sew-c3">指定供应商</div>
                                <div className="dy-sew-cell dy-sew-c4">备注</div>
                            </div>
                            {sewItems.map((item, index) => (
                                <div className="dy-sew-row" key={index}>
                                    <div className="dy-sew-cell dy-sew-c1">{item.ItemType ?? ''}</div>
                                    <div className="dy-sew-cell dy-sew-c2">{item.ItemColor ?? ''}</div>
                                    <div className="dy-sew-cell dy-sew-c3">{item.ItemVendor ?? ''}</div>
                                    <div className="dy-sew-cell dy-sew-c4">{item.ExtendVal1 ?? ''}</div>
                                </div>
                            ))}
                        </div>
                    )}
            </div>

            <div className="dy-block">
                <div className="dy-block-title">缝制工艺</div>
                <div className="dy-block-body">{detail.SewMemo || '—'}</div>
            </div>

            <div className="dy-footer">
                <span>业务员：{detail.Ywy ?? ''}</span>
                <span>开单日期：{toDayText(detail.SubmitTime ?? detail.CreateTime)}</span>
                <span>业务经理：{detail.AuditUser ?? ''}</span>
                <span>审核日期：{toDayText(detail.AuditTime)}</span>
                <span>研发经理：{detail.SignUser ?? ''}</span>
                <span>签字日期：{toDayText(detail.SignTime)}</span>
            </div>
        </div>
    );
};
