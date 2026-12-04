import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, InputNumber, Modal, Space, Table} from 'antd';
import {dyOrderAuxApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {formatDateTime} from '@/utils';
import type {DyOrderList, DyOrderProduceWork} from "@/api/schemas/plm/dyOrder.ts";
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
 * 维护工价。
 *
 * 逐道工序填「工价 / 倍率 / 工时」，整表提交。工价与倍率的乘积怎么算在后端，
 * 这里只负责把用户填的值原样送上去 —— 前端不复算金额，避免两边口径不一。
 */
const COLUMNS: UIColumn[] = [
    {field: 'WorkSerial', title: '序号'},
    {field: 'WorkCode', title: '编码'},
    {field: 'WorkName', title: '工序名称'},
    {field: 'WorkMmy', title: '工价', type: 'number'},
    {field: 'Rate', title: '倍率', type: 'number'},
    {field: 'WorkTime', title: '工时(S)', type: 'number'},
    {field: 'UpdateUser', title: '更新人'},
    {field: 'UpdateTime', title: '更新时间'},
];

export const WorkPriceModal: React.FC<Props> = ({view, open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [rows, setRows] = useState<DyOrderProduceWork[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        if (!row) return;
        setLoading(true);
        try {
            const res = await dyOrderAuxApi.produceWork(row.DyOrderID);
            setRows(res.data ?? []);
        } catch (error) {
            void message.error(ErrorMessage(error, t('加载工序失败')));
        } finally {
            setLoading(false);
        }
    }, [row, message]);

    useEffect(() => {
        if (open) void load();
    }, [open, load]);

    const update = (index: number, patch: Partial<DyOrderProduceWork>) => {
        setRows((previous) => previous.map((item, i) => (i === index ? {...item, ...patch} : item)));
    };

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        setSaving(true);
        try {
            await dyOrderAuxApi.saveProduceWork(rows);
            void message.success(t("保存成功"));
            onSaved();
            return {ok: true, message: `已保存 ${rows.length} 道工序的工价信息`};
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [message, onSaved, rows]);

    const handleOk = () => {
        void submit();
    };

    const bridgeContext = useMemo(() => ({
        id: 'dyOrderWorkPrice',
        title: t('维护工价'),
        columns: COLUMNS,
        rowKey: '_rowId',
        getRows: () => rows.map((item, index) => ({_rowId: String(index), ...item})),
        setRows: (next: Array<Record<string, unknown>>) => setRows(next.map((item) => {
            const {_rowId: _ignored, ...rest} = item;
            return rest as unknown as DyOrderProduceWork;
        })),
        lockReason: () => saving ? '保存中，暂时不能改' : loading ? '工序还在加载' : !row ? '单据还没加载完' : null,
        submit,
        close: onClose,
        ready: () => !loading,
        guide: {
            summary: '逐道工序维护工价、倍率与工时，整表保存',
            steps: ['items.get 读取工序行；items.update 改 WorkMmy / Rate / WorkTime；form.submit 保存'],
            cautions: ['只读分身不能修改；工价与倍率由后端计算，这里只录入'],
        },
    }), [loading, onClose, row, rows, saving, submit]);
    const bridge = useMemo(() => createDialogRowsBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t("维护工价")}
            /*
             * 列宽合计 850（序号 60 / 编码 80 / 工序名称 130 / 三个输入 110 / 更新人 90 / 更新时间 160），
             * 820 的弹窗减去左右内边距只剩 772，最后一列会被横向滚动裁掉 ——
             * 这里给到 980，整表放得下，更新时间能完整显示到秒。
             */
            width={980}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText={t("保存")}
            cancelText={t("取消")}
        >
            <Table<DyOrderProduceWork>
                size="small"
                bordered
                loading={loading}
                pagination={false}
                rowKey={(_, index) => String(index)}
                dataSource={rows}
                scroll={{y: 420}}
                locale={{emptyText: t('这张单还没有工序')}}
                columns={[
                    {title: t("序号"), dataIndex: 'WorkSerial', width: 60},
                    {title: t("编码"), dataIndex: 'WorkCode', width: 80},
                    {title: t("工序名称"), dataIndex: 'WorkName', width: 130},
                    {
                        title: t("工价"),
                        dataIndex: 'WorkMmy',
                        width: 110,
                        render: (value, _row, index) => (
                            <InputNumber
                                size="small"
                                min={0}
                                style={{width: '100%'}}
                                value={value === null || value === undefined ? undefined : Number(value)}
                                onChange={(next) => update(index, {WorkMmy: next})}
                            />
                        ),
                    },
                    {
                        title: t("倍率"),
                        dataIndex: 'Rate',
                        width: 110,
                        render: (value, _row, index) => (
                            <InputNumber
                                size="small"
                                min={0}
                                style={{width: '100%'}}
                                value={value === null || value === undefined ? undefined : Number(value)}
                                onChange={(next) => update(index, {Rate: next})}
                            />
                        ),
                    },
                    {
                        title: t("工时(S)"),
                        dataIndex: 'WorkTime',
                        width: 110,
                        render: (value, _row, index) => (
                            <InputNumber
                                size="small"
                                min={0}
                                style={{width: '100%'}}
                                value={value === null || value === undefined ? undefined : Number(value)}
                                onChange={(next) => update(index, {WorkTime: next})}
                            />
                        ),
                    },
                    {title: t("更新人"), dataIndex: 'UpdateUser', width: 90},
                    {
                        title: t("更新时间"),
                        dataIndex: 'UpdateTime',
                        width: 160,
                        // 统一成 `YYYY-MM-DD HH:mm:ss`：后端可能给 ISO（带 T），直接 String 会露出来
                        render: (value) => <span style={{fontSize: 12}}>{formatDateTime(value)}</span>,
                    },
                ]}
            />
            <Space style={{marginTop: 8, color: '#9ca3af', fontSize: 12}}>
                {t("工价与倍率由后端计算，这里只负责录入")}</Space>
        </Modal>
    );
};
