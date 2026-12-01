import React, {useEffect, useState} from 'react';
import {App, DatePicker, Modal} from 'antd';
import type {Dayjs} from 'dayjs';
import {dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {toDateString} from '@/utils';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

import { createPageTranslator } from '@/i18n';

const t = createPageTranslator("V0386_V0387_V0388");


type Props = {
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
export const PlanDateModal: React.FC<Props> = ({open, row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const [date, setDate] = useState<Dayjs | null>(null);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        setDate(null);
    }, [open]);

    const handleOk = async () => {
        if (!row) return;
        if (!date) {
            void message.warning(t("选择日期"));
            return;
        }
        setSaving(true);
        try {
            await dyOrderFlowApi.setPlanDate(row.DyOrderID, toDateString(date));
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
