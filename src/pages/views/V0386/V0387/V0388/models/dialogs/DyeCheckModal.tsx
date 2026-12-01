import React, {useEffect, useState} from 'react';
import {App, Button, Input, Modal, Radio, Space} from 'antd';
import {dyOrderApi, dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderDyeCheckData, DyOrderList} from '@/api/schemas/plm/dyOrder.ts';
import {DYE_CHECK_QUESTIONS} from "@/pages/views/V0386/V0387/V0388/constants.ts";

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


type Props = {
    open: boolean;
    row: DyOrderList | null;
    onClose: () => void;
    onSaved: () => void;
};

/**
 * 染色师傅意见（详情页「染色师傅意见」按钮）。
 *
 * 打开时：有 DyeCheckData 就用它，没有就按两个固定问题生成空白行。
 * 保存时整表 POST `/produce/dy/order/dyeCheck`（旧系统同样传数组，不发单条）。
 * 选「否」才显示等级评估输入框——与旧界面一致。
 */
export const DyeCheckModal: React.FC<Props> = ({open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [rows, setRows] = useState<DyOrderDyeCheckData[]>([]);
    const [saving, setSaving] = useState(false);

    /** 打开时自己拉详情拿现成意见——列表页与详情页都能用，不依赖父组件传什么 */
    useEffect(() => {
        if (!open || !row) return;
        void dyOrderApi.info(row.DyOrderID)
            .then((res) => {
                const existing = res.data?.DyeCheckData;
                setRows(existing && existing.length > 0
                    ? existing.map((item) => ({...item}))
                    : DYE_CHECK_QUESTIONS.map((question) => ({
                        DyOrderDyeCheckDataID: '',
                        DyOrderID: row.DyOrderID,
                        IsSucc: -1,
                        LevelMemo: '',
                        Question: question,
                    })));
            })
            .catch(() => {
                setRows(DYE_CHECK_QUESTIONS.map((question) => ({
                    DyOrderDyeCheckDataID: '',
                    DyOrderID: row.DyOrderID,
                    IsSucc: -1,
                    LevelMemo: '',
                    Question: question,
                })));
            });
    }, [open, row]);

    const patch = (index: number, next: Partial<DyOrderDyeCheckData>) => {
        setRows((prev) => prev.map((item, i) => (i === index ? {...item, ...next} : item)));
    };

    const handleOk = async () => {
        if (!row) return;
        setSaving(true);
        try {
            await dyOrderFlowApi.saveDyeCheck(rows.map((item) => ({
                ...item,
                DyOrderID: row.DyOrderID,
                IsSucc: item.IsSucc ?? -1,
                LevelMemo: item.LevelMemo ?? '',
            })));
            void message.success(t("保存成功"));
            onSaved();
        } catch (error) {
            void message.error(ErrorMessage(error, t('保存失败')));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={open}
            title={t("染色师傅意见")}
            width={700}
            destroyOnHidden
            onCancel={onClose}
            footer={(
                <Space>
                    <Button onClick={onClose}>{t("取消")}</Button>
                    <Button type="primary" loading={saving} onClick={() => void handleOk()}>{t("保存")}</Button>
                </Space>
            )}
        >
            <Space direction="vertical" style={{width: '100%'}} size={16}>
                {rows.map((item, index) => (
                    <div key={`${item.DyOrderDyeCheckDataID ?? ''}-${index}`}>
                        <div style={{marginBottom: 6}}>
                            {t('{index}、{question}', {
                                vars: {index: index + 1, question: t(item.Question ?? '')},
                            })}
                        </div>
                        <Radio.Group
                            value={item.IsSucc}
                            onChange={(e) => patch(index, {IsSucc: e.target.value})}
                        >
                            <Radio value={1}>{t("是")}</Radio>
                            <Radio value={0}>{t("否")}</Radio>
                        </Radio.Group>
                        {item.IsSucc === 0
                            ? (
                                <Input
                                    style={{marginTop: 8, maxWidth: 420}}
                                    placeholder={t("请输入评估大概会在几级")}
                                    value={item.LevelMemo ?? ''}
                                    onChange={(e) => patch(index, {LevelMemo: e.target.value})}
                                />
                            )
                            : null}
                    </div>
                ))}
            </Space>
        </Modal>
    );
};
