import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Button, Modal, Space, Table, Tag} from 'antd';
import {dyOrderApi, dyOrderAuxApi, notifyApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderList, DyOrderSewItem} from '@/api/schemas/plm/dyOrder.ts';
import {SewItemsTable} from '../form/SewItemsTable';
import {SEWITEM_NOTIFY_EMPLOYEES} from "@/pages/views/V0386/V0387/V0388/constants.ts";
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

const COLUMNS: UIColumn[] = [
    {field: 'ItemType', title: '辅料类别'},
    {field: 'ItemColor', title: '辅料颜色'},
    {field: 'ItemVendor', title: '指定供应商'},
    {field: 'ExtendVal1', title: '备注'},
];

export const UpdateSewItemsModal: React.FC<Props> = ({view, open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [items, setItems] = useState<DyOrderSewItem[]>([]);
    const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
    const [saving, setSaving] = useState(false);

    /**
     * 打开时自己拉详情拿现成辅料——列表页与详情页都能用。
     * `destroyOnHidden` 保证 `SewItemsTable` 每次重新挂载都会读到最新值。
     */
    useEffect(() => {
        if (!open || !row) return;
        void dyOrderApi.info(row.DyOrderID)
            .then((res) => setItems((res.data?.SewItems ?? []).map((item) => ({...item}))))
            .catch(() => setItems([]));
        void dyOrderAuxApi.sewItemChangeList(row.DyOrderID)
            .then((res) => setLogs(Array.isArray(res.data) ? res.data : []))
            .catch(() => setLogs([]));
    }, [open, row]);

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (!row) return {ok: false, message: '这张单的详情还没加载完'};
        const clean = items.filter((item) =>
            [item.ItemType, item.ItemColor, item.ItemVendor, item.ExtendVal1]
                .some((value) => String(value ?? '').trim()),
        );
        setSaving(true);
        try {
            await dyOrderAuxApi.saveSewItems(row.DyOrderID, clean);
            // 通知失败不影响保存结果——旧系统也是两个独立的 notify
            try {
                await notifyApi.send({
                    msg: [
                        t('消息标题：辅料更新消息通知'),
                        t('款号：{value}', {vars: {value: row.StyleCode ?? ''}}),
                        t('样品类别：{value}', {vars: {value: row.SimpleTypeName ?? ''}}),
                        t('请您前往PLM系统，查看最新的辅料信息(业务员：{value})', {
                            vars: {value: row.Ywy ?? ''},
                        }),
                    ].join('\n'),
                    employeeNo: SEWITEM_NOTIFY_EMPLOYEES,
                });
            } catch {
                // 通知是附带动作，保存成功即可
            }
            void message.success(t("保存成功"));
            onSaved();
            return {ok: true, message: `已保存 ${clean.length} 条缝制辅料`};
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [items, message, onSaved, row]);

    const handleOk = () => {
        void submit();
    };

    const bridgeContext = useMemo(() => ({
        id: 'dyOrderUpdateSewItems',
        title: t('更新辅料'),
        columns: COLUMNS,
        rowKey: '_rowId',
        getRows: () => items.map((item, index) => ({_rowId: String(index), ...item})),
        setRows: (next: Array<Record<string, unknown>>) => setItems(next.map((item) => {
            const {_rowId: _ignored, ...rest} = item;
            return rest as unknown as DyOrderSewItem;
        })),
        lockReason: () => saving ? '保存中，暂时不能改' : !row ? '单据还没加载完' : null,
        submit,
        close: onClose,
        ready: () => Boolean(row),
        extraActions: () => [{
            id: 'logs.get',
            label: '读取辅料更新记录',
            group: 'form' as const,
            returns: 'result' as const,
            effect: 'read' as const,
        }],
        extraHandlers: {
            'logs.get': () => ({total: logs.length, rows: logs}),
        },
        guide: {
            summary: '更新缝制辅料并查看历次更新记录',
            steps: ['items.get 读辅料；items.update / items.set 改；logs.get 看更新记录；form.submit 保存'],
            cautions: ['保存时会给固定人员发通知；只读分身不能修改'],
        },
    }), [items, logs, onClose, row, saving, submit]);
    const bridge = useMemo(() => createDialogRowsBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t("更新辅料")}
            width={880}
            destroyOnHidden
            onCancel={onClose}
            footer={(
                <Space>
                    <Button onClick={onClose}>{t("取消")}</Button>
                    <Button type="primary" loading={saving} onClick={() => void handleOk()}>{t("保存")}</Button>
                </Space>
            )}
        >
            <SewItemsTable value={items} onChange={setItems}/>
            <div style={{marginTop: 16, fontWeight: 600}}>{t("更新记录")}</div>
            <Table<Record<string, unknown>>
                size="small"
                style={{marginTop: 8}}
                pagination={false}
                rowKey={(_, index) => String(index ?? 0)}
                dataSource={logs}
                scroll={{y: 220}}
                locale={{emptyText: t('暂无更新记录')}}
                columns={[
                    {
                        title: t("提交人"),
                        dataIndex: 'CreateUser',
                        width: 110,
                        render: (value) => value || '-',
                    },
                    {
                        title: t("提交时间"),
                        dataIndex: 'CreateTime',
                        width: 170,
                        render: (value) => value || '-',
                    },
                    {
                        title: t("变更内容"),
                        dataIndex: 'Memo',
                        render: (value) => value || <Tag>{t("无描述")}</Tag>,
                    },
                ]}
            />
        </Modal>
    );
};
