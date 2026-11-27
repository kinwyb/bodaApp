import React, {useEffect, useMemo, useState} from 'react';
import {Alert, App, Button, Modal, Select, Space, Table} from 'antd';
import {dyOrderApi} from '@/api';
import {dyQuotationApi} from '@/api/modules/produce/dyOrderFlow';
import {ErrorMessage} from '@/api/request';
import type {DyOrderColorSize, DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

type Props = {
    open: boolean;
    row: DyOrderList | null;
    onClose: () => void;
    onSaved: () => void;
};

/**
 * 报价申请。
 *
 * ⚠️ 旧系统的「查看报价申请」是**纯前端假数据**（循环造 10 条记录，没有任何接口），
 * 所以「已有哪些报价申请」这块这里没法真做 —— 用提示说明，不编数据。
 * 「发起报价」倒是有真接口（`/plm/cost/sale/createFormDyOrder`），照常实现。
 */
export const QuotationModal: React.FC<Props> = ({open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [colorSize, setColorSize] = useState<DyOrderColorSize[]>([]);
    const [picked, setPicked] = useState<string>('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!open || !row) return;
        setPicked('');
        setLoading(true);
        (async () => {
            try {
                const res = await dyOrderApi.info(row.DyOrderID);
                setColorSize(res.data?.ColorSize ?? []);
            } catch {
                setColorSize([]);
            } finally {
                setLoading(false);
            }
        })();
    }, [open, row]);

    /** 颜色 + 尺码的组合：报价是按「某个颜色的某个尺码」发起的 */
    const options = useMemo(
        () => colorSize.map((item) => ({
            label: `${item.Color ?? ''} / ${item.Size ?? ''} / ${item.Qty ?? 0}`,
            value: `${item.Color ?? ''}|${item.Size ?? ''}`,
        })),
        [colorSize],
    );

    const handleCreate = async () => {
        if (!row) return;
        if (!picked) {
            void message.warning('请选择颜色和尺码');
            return;
        }
        const [color, size] = picked.split('|');
        try {
            await dyQuotationApi.create({dyOrder: row.StyleCode ?? '', color, size});
            void message.success('创建报价单成功');
            onSaved();
        } catch (error) {
            // 后端在缺工艺信息时会返回「因缺失报价所需工艺信息创建失败」
            void message.error(ErrorMessage(error, '创建报价单失败'));
        }
    };

    return (
        <Modal
            open={open}
            title="查看报价申请"
            width={720}
            destroyOnHidden
            onCancel={onClose}
            footer={(
                <Space>
                    <Button onClick={onClose}>取消</Button>
                    <Button type="primary" onClick={() => void handleCreate()}>发起报价</Button>
                </Space>
            )}
        >
            <Alert
                type="warning"
                showIcon
                style={{marginBottom: 12}}
                title="报价申请记录暂不可查"
                description="旧系统这块是前端假数据，没有对应接口。发起报价仍然可用；记录列表等后端提供接口后再补。"
            />
            <Select
                style={{width: '100%'}}
                loading={loading}
                placeholder="选择颜色 / 尺码"
                value={picked || undefined}
                options={options}
                onChange={(next) => setPicked(next)}
            />
            <Table<DyOrderColorSize>
                size="small"
                style={{marginTop: 12}}
                pagination={false}
                rowKey={(item) => `${item.Color}-${item.Size}`}
                dataSource={colorSize}
                columns={[
                    {title: '颜色', dataIndex: 'Color'},
                    {title: '尺码', dataIndex: 'Size'},
                    {title: '数量', dataIndex: 'Qty', width: 100},
                ]}
            />
        </Modal>
    );
};
