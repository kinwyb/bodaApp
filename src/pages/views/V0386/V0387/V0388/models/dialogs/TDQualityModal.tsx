import React, {useEffect, useState} from 'react';
import {App, Input, Modal, Select, Table} from 'antd';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {QA_QUESTION_TYPES} from '../../constants';
import type {DyOrderErrData, DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

type Props = {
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
export const TDQualityModal: React.FC<Props> = ({open, row, onClose, onSaved}) => {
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

    const handleOk = async () => {
        if (!row) return;
        const empty = rows.find((item) => !item.Pass);
        if (empty) {
            void message.warning(`「${empty.TDType}」还没有填结果`);
            return;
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
            void message.success('保存成功');
            onSaved();
        } catch (error) {
            void message.error(ErrorMessage(error, '保存失败'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={open}
            title="TD确认品质"
            width={900}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText="保存"
            cancelText="取消"
        >
            <Table<DraftRow>
                size="small"
                bordered
                pagination={false}
                rowKey="TDType"
                dataSource={rows}
                columns={[
                    {title: '问题类别', dataIndex: 'TDType', width: 110},
                    {
                        title: '检验项',
                        dataIndex: 'TDPart',
                        width: 180,
                        render: (value, _row, index) => (
                            <Input
                                size="small"
                                value={value}
                                placeholder="检验项"
                                onChange={(event) => update(index, {TDPart: event.target.value})}
                            />
                        ),
                    },
                    {
                        title: '检验结果',
                        dataIndex: 'Pass',
                        width: 110,
                        render: (value, _row, index) => (
                            <Select
                                size="small"
                                style={{width: '100%'}}
                                value={value || undefined}
                                placeholder="选结果"
                                options={[
                                    {label: '合格', value: '合格'},
                                    {label: '不合格', value: '不合格'},
                                ]}
                                onChange={(next) => update(index, {Pass: next})}
                            />
                        ),
                    },
                    {
                        title: '问题描述',
                        dataIndex: 'TDMemo',
                        render: (value, _row, index) => (
                            <Input
                                size="small"
                                value={value}
                                placeholder="选不合格时需要描述问题"
                                onChange={(event) => update(index, {TDMemo: event.target.value})}
                            />
                        ),
                    },
                ]}
            />
        </Modal>
    );
};
