import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Button, Input, Modal, Radio, Space} from 'antd';
import {dyOrderApi, dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderDyeCheckData, DyOrderList} from '@/api/schemas/plm/dyOrder.ts';
import {DYE_CHECK_QUESTIONS} from "@/pages/views/V0386/V0387/V0388/constants.ts";
import {createDialogRowsBridge, useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import type {UIColumn} from '@/pages/agent/protocol';

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


type Props = {
    view: string;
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
const COLUMNS: UIColumn[] = [
    {field: 'Question', title: '问题'},
    {field: 'IsSucc', title: '是否合格', type: 'number', hint: '1=是，0=否'},
    {field: 'LevelMemo', title: '等级评估'},
];

export const DyeCheckModal: React.FC<Props> = ({view, open, row, onClose, onSaved}) => {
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

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (!row) return {ok: false, message: '这张单的详情还没加载完'};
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
            return {ok: true, message: `已保存 ${rows.length} 条染色师傅意见`};
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [message, onSaved, row, rows]);

    const handleOk = () => {
        void submit();
    };

    const bridgeContext = useMemo(() => ({
        id: 'dyOrderDyeCheck',
        title: t('染色师傅意见'),
        columns: COLUMNS,
        rowKey: '_rowId',
        getRows: () => rows.map((item, index) => ({
            _rowId: String(index),
            Question: item.Question,
            IsSucc: item.IsSucc,
            LevelMemo: item.LevelMemo,
        })),
        setRows: (next: Array<Record<string, unknown>>) => setRows(next.map((item) => {
            const {_rowId: _ignored, ...rest} = item;
            return rest as unknown as DyOrderDyeCheckData;
        })),
        lockReason: () => saving ? '保存中，暂时不能改' : !row ? '单据还没加载完' : null,
        submit,
        close: onClose,
        ready: () => Boolean(row && rows.length > 0),
        guide: {
            summary: '填写染色师傅意见（是 / 否 + 等级评估）',
            steps: ['items.get 读取问题行；items.update 按 rowId 改 IsSucc / LevelMemo；form.submit 保存'],
            cautions: ['IsSucc 只能填 1（是）或 0（否）；选否时必须填 LevelMemo；只读分身不能修改'],
        },
    }), [onClose, row, rows, saving, submit]);
    const bridge = useMemo(() => createDialogRowsBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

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
