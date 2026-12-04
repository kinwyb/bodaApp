import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Alert, App, Button, Modal, Space, Table, Tag} from 'antd';
import type {ColumnsType} from 'antd/es/table';
import type {DyQuotationTask} from '@/api';
import {dyOrderApi, dyQuotationApi, notifyApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderColorSize, DyOrderList} from '@/api/schemas/plm/dyOrder.ts';
import {findEmployeeNoByName} from '@/services/employee';
import {EXTRA_NOTIFY_EMPLOYEES} from "@/pages/views/V0386/V0387/V0388/constants.ts";
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import type {UIDialogHost} from '@/pages/agent/ui-bridge';


type Props = {
    view: string;
    open: boolean;
    row: DyOrderList | null;
    onClose: () => void;
    onSaved: () => void;
};

const yesNo = (value: unknown, t: (source: string) => string) => (
    value ? <Tag color="success">{t("完成")}</Tag> : <Tag>{t("未完成")}</Tag>
);

/**
 * 发起报价（详情页按钮）。
 *
 * 旧系统的入口是一个 popover：先按 IsSign 判断"有没有产生任务"，
 * 再调 `createFormDyOrder/check` 拿织造/缝制完成情况，最后在颜色尺码表里
 * 逐行「创建报价单」或「通知」。这里把它做成 Modal，行为逐条对齐。
 *
 * 两个必须注意的点：
 * 1. 创建报价的 `dyOrder` 传 **DyBillCode**（单据编号），不是 StyleCode（款号）——
 *    旧代码写的是 `this.dyDetail.DyBillCode`，之前简化版传错成 StyleCode 了。
 * 2. 创建失败（缺工艺信息）时不是报错了事，而是问用户"是否通知相关人员"，
 *    确认后发消息给打样师 + 那 6 个固定工号，让他们去 PLM 补工艺。
 */
export const QuotationModal: React.FC<Props> = ({view, open, row, onClose, onSaved}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n();
    const [colorSize, setColorSize] = useState<DyOrderColorSize[]>([]);
    const [tasks, setTasks] = useState<DyQuotationTask[]>([]);
    /** 弹窗 destroyOnHidden，挂载即加载中——不用在 effect 里再 setLoading(true) */
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!open || !row) return;
        (async () => {
            try {
                if (!row.IsSign) {
                    void message.error(t("未产生任务"));
                    return;
                }
                const [detail, checked] = await Promise.all([
                    dyOrderApi.info(row.DyOrderID),
                    dyQuotationApi.check({dyOrder: row.DyBillCode ?? ''}),
                ]);
                setColorSize(detail.data?.ColorSize ?? []);
                setTasks(Array.isArray(checked.data) ? checked.data : []);
            } catch (error) {
                void message.error(ErrorMessage(error, t('查询报价任务失败')));
            } finally {
                setLoading(false);
            }
        })();
    }, [open, row, message, t]);

    /**
     * 通知收件人：打样师（按姓名查工号）+ 固定名单。查不到就只发固定名单。
     * 每次点通知时现查——员工表是会话缓存，不会有额外请求。
     */
    const notifyEmployeeNos = useCallback(async () => {
        const dyNo = row?.DyUser ? await findEmployeeNoByName(row.DyUser) : null;
        return [dyNo, ...EXTRA_NOTIFY_EMPLOYEES].filter((no): no is string => Boolean(no)).join(',');
    }, [row]);

    const sendNotice = useCallback(async (target: DyOrderColorSize) => {
        if (!row) return;
        const employeeNos = await notifyEmployeeNos();
        const msg = [
            t('消息标题：业务报价消息通知'),
            t('报价款号：{value}', {vars: {value: row.StyleCode ?? ''}}),
            t('样品类别：{value}', {vars: {value: row.SimpleTypeName ?? ''}}),
            t('报价颜色：{value}', {vars: {value: target.Color ?? ''}}),
            t('报价尺码：{value}', {vars: {value: target.Size ?? ''}}),
            t('请您前往PLM系统，完善对应工艺信息内容后点击完成任务！(业务员：{value})', {
                vars: {value: row.Ywy ?? ''},
            }),
        ].join('\n');
        await notifyApi.send({msg, employeeNo: employeeNos});
        void message.success(t("通知成功"));
    }, [message, notifyEmployeeNos, row, t]);

    const handleCreate = async (target: DyOrderColorSize) => {
        if (!row) return;
        if (!row.IsSign) {
            void message.error(t("未产生任务"));
            return;
        }
        try {
            await dyQuotationApi.create({
                dyOrder: row.DyBillCode ?? '',
                color: target.Color ?? '',
                size: target.Size ?? '',
            });
            void message.success(t("创建成功"));
            onSaved();
        } catch {
            // 旧系统：创建失败说明缺工艺信息，问是否通知相关人员补
            modal.confirm({
                title: t("提示"),
                content: t("因缺失报价所需工艺信息创建失败, 是否通知相关人员?"),
                okText: t("通知"),
                cancelText: t("取消"),
                onOk: async () => {
                    try {
                        await sendNotice(target);
                    } catch (error) {
                        void message.error(ErrorMessage(error, t('通知失败')));
                    }
                },
            });
        }
    };

    const canNotify = tasks.length > 0 && tasks[0].SewComplete === false;

    const targetOf = useCallback((params: Record<string, unknown>) => {
        const color = String(params.color ?? '').trim();
        const size = String(params.size ?? '').trim();
        const target = colorSize.find((item) => (item.Color ?? '') === color && (item.Size ?? '') === size);
        if (!target) throw new Error(`没有颜色=${color}、尺码=${size} 的报价行：先 quotation.colorSize.get 取现有行`);
        return target;
    }, [colorSize]);

    const bridge = useMemo<UIDialogHost>(() => ({
        snapshot: () => ({
            id: 'dyOrderQuotation',
            title: t('发起报价'),
            mode: 'view',
            recordId: null,
            fields: [],
            errors: row?.IsSign ? [] : ['未产生报价任务：请先完成签字'],
        }),
        actions: () => [
            {id: 'quotation.tasks.get', label: '读取报价任务', group: 'form', returns: 'result', effect: 'read'},
            {id: 'quotation.colorSize.get', label: '读取颜色尺码行', group: 'form', returns: 'result', effect: 'read'},
            {
                id: 'quotation.create',
                label: '创建报价单',
                group: 'form',
                effect: 'action',
                disabled: loading || tasks.length === 0,
                disabledReason: loading ? '报价任务还在加载' : tasks.length === 0 ? '没有可创建的报价任务' : undefined,
                params: [
                    {name: 'color', type: 'text', required: true, hint: '颜色，取 quotation.colorSize.get 的行'},
                    {name: 'size', type: 'text', required: true, hint: '尺码，取 quotation.colorSize.get 的行'},
                ],
            },
            {
                id: 'quotation.notify',
                label: '通知相关人员补工艺',
                group: 'form',
                effect: 'action',
                disabled: loading || !canNotify,
                disabledReason: loading ? '报价任务还在加载' : !canNotify ? '当前不需要通知（缝制任务已完成或没有任务）' : undefined,
                params: [
                    {name: 'color', type: 'text', required: true, hint: '颜色'},
                    {name: 'size', type: 'text', required: true, hint: '尺码'},
                ],
            },
            {id: 'form.cancel', label: '关闭', group: 'form', effect: 'action'},
        ],
        handlers: {
            'quotation.tasks.get': () => ({total: tasks.length, rows: tasks}),
            'quotation.colorSize.get': () => ({
                total: colorSize.length,
                rows: colorSize.map((item) => ({
                    Color: item.Color,
                    Size: item.Size,
                    Qty: item.Qty,
                })),
            }),
            'quotation.create': async (params) => {
                if (!row) throw new Error('单据还没加载完');
                const target = targetOf(params);
                try {
                    await dyQuotationApi.create({
                        dyOrder: row.DyBillCode ?? '',
                        color: target.Color ?? '',
                        size: target.Size ?? '',
                    });
                    void message.success(t("创建成功"));
                    onSaved();
                    return `已创建报价单：${target.Color ?? ''}/${target.Size ?? ''}`;
                } catch {
                    throw new Error('创建报价失败：缺工艺信息。请让用户在界面上确认是否通知相关人员补工艺');
                }
            },
            'quotation.notify': async (params) => {
                const target = targetOf(params);
                try {
                    await sendNotice(target);
                    return `已通知相关人员补齐 ${target.Color ?? ''}/${target.Size ?? ''} 的工艺信息`;
                } catch (error) {
                    throw new Error(ErrorMessage(error, t('通知失败')));
                }
            },
            'form.cancel': () => {
                onClose();
                return '已关闭报价弹窗';
            },
        },
        ready: () => !loading,
        guide: {
            summary: '查看报价任务完成情况，并按颜色 / 尺码创建报价单或通知补工艺',
            steps: [
                'quotation.tasks.get 看织造 / 缝制任务是否完成',
                'quotation.colorSize.get 取颜色尺码行',
                'quotation.create 传 color / size 创建报价单；不满足条件时用 quotation.notify 通知相关人员',
            ],
            cautions: ['只读分身不能创建或通知；创建失败通常表示缺少工艺信息'],
        },
    }), [canNotify, colorSize, loading, message, onClose, onSaved, row, sendNotice, t, targetOf, tasks]);
    useUIBridgeDialog(view, bridge, open);

    const taskColumns: ColumnsType<DyQuotationTask> = [
        {title: t("织造任务完成"), width: 110, align: 'center', render: (_, item) => yesNo(item.KnitComplete, t)},
        {title: t("缝制任务完成"), width: 110, align: 'center', render: (_, item) => yesNo(item.SewComplete, t)},
        {title: t("织造师傅"), width: 100, dataIndex: 'KnitMaster', render: (v) => v || '-'},
        {title: t("织造任务完成时间"), dataIndex: 'KnitCompleteTime', render: (v) => v || '-'},
        {title: t("工艺师傅"), width: 100, dataIndex: 'SewMaster', render: (v) => v || '-'},
        {title: t("缝制任务完成时间"), dataIndex: 'SewCompleteTime', render: (v) => v || '-'},
    ];

    const colorColumns: ColumnsType<DyOrderColorSize> = [
        {title: t("颜色"), width: 180, dataIndex: 'Color'},
        {title: t("尺码"), width: 90, align: 'center', dataIndex: 'Size'},
        {
            title: t("操作"),
            align: 'center',
            render: (_, item) => (
                <Space>
                    {tasks.length > 0
                        ?
                        <Button type="primary" size="small" onClick={() => void handleCreate(item)}>{t("创建报价单")}</Button>
                        : null}
                    {canNotify
                        ? (
                            <Button
                                danger
                                size="small"
                                onClick={() => void sendNotice(item).catch(
                                    (error) => void message.error(ErrorMessage(error, t('通知失败'))),
                                )}
                            >
                                {t("通知")}</Button>
                        )
                        : null}
                </Space>
            ),
        },
    ];

    return (
        <Modal
            open={open}
            title={t("发起报价")}
            width={900}
            destroyOnHidden
            onCancel={onClose}
            footer={<Button onClick={onClose}>{t("关闭")}</Button>}
        >
            <Alert
                type="info"
                showIcon
                style={{marginBottom: 12}}
                message={t("报价申请按「颜色 + 尺码」逐行发起。缝制任务未完成时，可直接通知相关人员补工艺信息。")}
            />
            <div style={{fontWeight: 600, marginBottom: 6}}>{t("任务完成情况")}</div>
            <Table<DyQuotationTask>
                size="small"
                rowKey={(_, index) => String(index ?? 0)}
                pagination={false}
                loading={loading}
                dataSource={tasks}
                columns={taskColumns}
                scroll={{x: 720}}
                locale={{emptyText: t('暂无任务信息')}}
            />
            <div style={{fontWeight: 600, margin: '16px 0 6px'}}>{t("颜色尺码")}</div>
            <Table<DyOrderColorSize>
                size="small"
                rowKey={(item) => `${item.Color ?? ''}-${item.Size ?? ''}`}
                pagination={false}
                loading={loading}
                dataSource={colorSize}
                columns={colorColumns}
                scroll={{y: 320}}
                locale={{emptyText: t('没有颜色尺码数据')}}
            />
        </Modal>
    );
};
