import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, DatePicker, Modal} from 'antd';
import type {Dayjs} from 'dayjs';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {toDateString} from '@/utils';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {toDayjs} from '@/utils';
import {createDialogFormBridge} from '@/pages/agent/ui-bridge';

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
 * 研发计划交期。
 *
 * 旧界面是个 popover 里塞日期选择，这里换成小弹窗（同一个字段，弹窗更好点）。
 *
 * ⚠️ 旧系统保存后还会给业务员发一条站内消息（「打样单研发计划交期消息通知」），
 * 但那个消息接口（旧 bundle 里的 `Q`）静态分析拿不到路径，属于待联调项。
 * 这里只保存交期，不假发通知 —— 少发消息比发错消息轻。
 */
export const PlanDateModal: React.FC<Props> = ({view, open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [date, setDate] = useState<Dayjs | null>(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setDate(null);
    }, [open]);

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        if (!row) return {ok: false, message: '这张单的详情还没加载完'};
        if (!date) {
            void message.warning(t("选择日期"));
            return {ok: false, message: '请选择计划交期'};
        }
        setSaving(true);
        try {
            await dyOrderFlowApi.setPlanDate(row.DyOrderID, toDateString(date));
            void message.success(t("保存成功"));
            onSaved();
            return {ok: true, message: `已保存研发计划交期 ${toDateString(date)}`};
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [date, message, onSaved, row]);

    const handleOk = () => {
        void submit();
    };

    const bridgeContext = useMemo(() => ({
        id: 'dyOrderPlanDate',
        title: t('研发计划交期'),
        mode: 'edit' as const,
        fields: () => [{id: 'date', label: t('计划交期'), type: 'date' as const, required: true}],
        values: () => ({date: date ? toDateString(date) : ''}),
        write: (patch: Record<string, unknown>) => {
            if ('date' in patch) setDate(toDayjs(patch.date) ?? null);
        },
        lockReason: () => saving ? '保存中，暂时不能改' : !row ? '单据还没加载完' : null,
        submit,
        close: onClose,
        ready: () => Boolean(row),
        guide: {
            summary: '填写研发计划交期并保存',
            steps: ['form.setMany 传 {date: "YYYY-MM-DD"}，再 form.submit'],
            cautions: ['只读分身不能修改；取消用 form.cancel'],
        },
    }), [date, onClose, row, saving, submit]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t("研发计划交期")}
            width={420}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText={t("保存")}
            cancelText={t("取消")}
        >
            <DatePicker
                style={{width: '100%'}}
                value={date}
                placeholder={t("选择计划交期")}
                onChange={(next) => setDate(next)}
            />
        </Modal>
    );
};
