import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Input, Modal, Select, Table} from 'antd';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {QA_QUESTION_TYPES} from '../../constants';
import type {DyOrderErrData, DyOrderList} from "@/api/schemas/plm/dyOrder.ts";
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

type DraftRow = {
    TDType: string;
    TDPart: string;
    Pass: string;
    TDMemo: string;
    Employee: string;
};

/**
 * TD 确认品质。
 *
 * 按旧系统的做法：**预置 5 个问题类别**（织造 / 染色 / 缝制 / 原料 / 辅料），
 * 每个类别填检验项、结论与描述，整表提交。
 *
 * 不预置行的话，用户会漏填某一类，而这 5 类是固定口径 —— 少一行等于默认「没问题」，
 * 那是无声的错误。所以这里固定 5 行，不允许增删。
 */
const COLUMNS: UIColumn[] = [
    {field: 'TDType', title: '问题类别'},
    {field: 'TDPart', title: '检验项'},
    {field: 'Pass', title: '检验结果', hint: '合格 / 不合格'},
    {field: 'TDMemo', title: '问题描述'},
];

export const TDQualityModal: React.FC<Props> = ({view, open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [rows, setRows] = useState<DraftRow[]>([]);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setRows(QA_QUESTION_TYPES.map((type) => ({
            TDType: type,
            TDPart: '',
            Pass: '',
            TDMemo: '',
            Employee: '',
        })));
    }, [open]);

    const update = (index: number, patch: Partial<DraftRow>) => {
        setRows((previous) => previous.map((item, i) => (i === index ? {...item, ...patch} : item)));
    };

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (!row) return {ok: false, message: '这张单的详情还没加载完'};
        const empty = rows.find((item) => !item.Pass);
        if (empty) {
            void message.warning(t('「{type}」还没有填结果', {vars: {type: t(empty.TDType)}}));
            return {ok: false, message: `「${t(empty.TDType)}」还没有填结果`};
        }
        setSaving(true);
        try {
            const payload: DyOrderErrData[] = rows.map((item) => ({
                DyOrderID: row.DyOrderID,
                TDType: item.TDType,
                TDPart: item.TDPart,
                Pass: item.Pass,
                TDMemo: item.TDMemo,
            }));
            await dyOrderFlowApi.saveTdReport(payload);
            void message.success(t("保存成功"));
            onSaved();
            return {ok: true, message: `已保存 ${rows.length} 个问题类别的品质确认`};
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
        id: 'dyOrderTdQuality',
        title: t('TD确认品质'),
        columns: COLUMNS,
        rowKey: 'TDType',
        getRows: () => rows as unknown as Array<Record<string, unknown>>,
        setRows: (next: Array<Record<string, unknown>>) => setRows(next as unknown as DraftRow[]),
        lockReason: () => saving ? '保存中，暂时不能改' : !row ? '单据还没加载完' : null,
        submit,
        close: onClose,
        ready: () => Boolean(row && rows.length > 0),
        guide: {
            summary: '按固定的五个问题类别填写 TD 品质确认',
            steps: ['items.get 读取五行；items.update 按 TDType 改 TDPart / Pass / TDMemo；form.submit 保存'],
            cautions: ['五个类别固定，不要增删行；Pass 只能是“合格”或“不合格”；只读分身不能修改'],
        },
    }), [onClose, row, rows, saving, submit]);
    const bridge = useMemo(() => createDialogRowsBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t("TD确认品质")}
            width={900}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText={t("保存")}
            cancelText={t("取消")}
        >
            <Table<DraftRow>
                size="small"
                bordered
                pagination={false}
                rowKey="TDType"
                dataSource={rows}
                columns={[
                    {
                        title: t("问题类别"),
                        dataIndex: 'TDType',
                        width: 110,
                        render: (value: string) => t(value),
                    },
                    {
                        title: t("检验项"),
                        dataIndex: 'TDPart',
                        width: 180,
                        render: (value, _row, index) => (
                            <Input
                                size="small"
                                value={value}
                                placeholder={t("检验项")}
                                onChange={(event) => update(index, {TDPart: event.target.value})}
                            />
                        ),
                    },
                    {
                        title: t("检验结果"),
                        dataIndex: 'Pass',
                        width: 110,
                        render: (value, _row, index) => (
                            <Select
                                size="small"
                                style={{width: '100%'}}
                                value={value || undefined}
                                placeholder={t("选结果")}
                                options={[
                                    {label: t("合格"), value: '合格'},
                                    {label: t("不合格"), value: '不合格'},
                                ]}
                                onChange={(next) => update(index, {Pass: next})}
                            />
                        ),
                    },
                    {
                        title: t("问题描述"),
                        dataIndex: 'TDMemo',
                        render: (value, _row, index) => (
                            <Input
                                size="small"
                                value={value}
                                placeholder={t("选不合格时需要描述问题")}
                                onChange={(event) => update(index, {TDMemo: event.target.value})}
                            />
                        ),
                    },
                ]}
            />
        </Modal>
    );
};
