import React, {useEffect, useState} from 'react';
import {App, Button, Modal, Space, Table, Tag} from 'antd';
import {dyOrderApi, dyOrderAuxApi, notifyApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderList, DyOrderSewItem} from '@/api/schemas/plm/dyOrder.ts';
import {SewItemsTable} from '../form/SewItemsTable';
import {SEWITEM_NOTIFY_EMPLOYEES} from "@/pages/views/V0386/V0387/V0388/constants.ts";

type Props = {
    open: boolean;
    row: DyOrderList | null;
    onClose: () => void;
    onSaved: () => void;
};

export const UpdateSewItemsModal: React.FC<Props> = ({open, row, onClose, onSaved}) => {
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

    const handleOk = async () => {
        if (!row) return;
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
                    msg: `消息标题：辅料更新消息通知\n款号：${row.StyleCode ?? ''}\n`
                        + `样品类别：${row.SimpleTypeName ?? ''}\n`
                        + `请您前往PLM系统，查看最新的辅料信息(业务员：${row.Ywy ?? ''})`,
                    employeeNo: SEWITEM_NOTIFY_EMPLOYEES,
                });
            } catch {
                // 通知是附带动作，保存成功即可
            }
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
            title="更新辅料"
            width={880}
            destroyOnHidden
            onCancel={onClose}
            footer={(
                <Space>
                    <Button onClick={onClose}>取消</Button>
                    <Button type="primary" loading={saving} onClick={() => void handleOk()}>保存</Button>
                </Space>
            )}
        >
            <SewItemsTable value={items} onChange={setItems}/>
            <div style={{marginTop: 16, fontWeight: 600}}>更新记录</div>
            <Table<Record<string, unknown>>
                size="small"
                style={{marginTop: 8}}
                pagination={false}
                rowKey={(_, index) => String(index ?? 0)}
                dataSource={logs}
                scroll={{y: 220}}
                locale={{emptyText: '暂无更新记录'}}
                columns={[
                    {
                        title: '提交人',
                        dataIndex: 'CreateUser',
                        width: 110,
                        render: (value) => value || '-',
                    },
                    {
                        title: '提交时间',
                        dataIndex: 'CreateTime',
                        width: 170,
                        render: (value) => value || '-',
                    },
                    {
                        title: '变更内容',
                        dataIndex: 'Memo',
                        render: (value) => value || <Tag>无描述</Tag>,
                    },
                ]}
            />
        </Modal>
    );
};
