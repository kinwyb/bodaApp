import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Form, Input, Modal} from 'antd';
import {PART_TYPE_PART, partApi, type Part} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {
    createDialogFormBridge,
    type DialogFormBridgeContext,
    type DialogFormField,
    type DialogFormOutcome,
    useUIBridgeDialog,
} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {toFormValues, type PartFormMode, type PartFormValues} from '../types';

type Props = {
    /** 宿主页面 View，弹窗桥挂在这个 View 下（打开期间顶掉页面的表格快照） */
    view: string;
    open: boolean;
    mode: PartFormMode;
    /** 编辑时带进来的行；新增时为 null */
    record: Part | null;
    onClose: () => void;
    /** 保存成功后的回调：页面负责重查列表（接口会补 SortNo / 创建人这类字段） */
    onSaved: () => Promise<void>;
};

/**
 * 部位新增 / 编辑弹窗。
 *
 * 旧站 `#/bangjiePLM/partWarehouse` 的 el-dialog：两个输入框（部位编码、部位名称），
 * 取消 / 确定；确定时两个都不能为空。这里保持同样的字段与校验，差异只有：
 *
 * - 校验交给 Form 的 rules（失焦就提示），旧站是确定时静默 `return false`；
 * - 保存成功后由页面重查列表，而不是只把弹窗关掉（旧站也是重查，这里一致）。
 *
 * 保存的 payload 是「原记录 + 本次改的两个字段」：接口按 Code 新增或更新，
 * 其余字段（SortNo / 物料分类）不在本弹窗里编辑，但也不能在保存时丢掉。
 */
export const PartEditModal: React.FC<Props> = ({view, open, mode, record, onClose, onSaved}) => {
    const {t} = usePageI18n();
    const {message} = App.useApp();
    const [form] = Form.useForm<PartFormValues>();
    const [saving, setSaving] = useState(false);

    // 每次打开都重置成当前目标行的值：新增是空，编辑是那一行；顺手清掉上次留下的红色校验提示
    useEffect(() => {
        if (!open) return;
        form.setFieldsValue(toFormValues(record));
        form.setFields([
            {name: 'Code', errors: []},
            {name: 'Name', errors: []},
        ]);
    }, [form, open, record]);

    const submit = useCallback(async (): Promise<DialogFormOutcome> => {
        let values: PartFormValues;
        try {
            values = await form.validateFields();
        } catch {
            return {ok: false, message: t('部位编码与部位名称都不能为空')};
        }
        const code = toStringOrEmpty(values.Code).trim();
        const name = toStringOrEmpty(values.Name).trim();
        if (!code || !name) return {ok: false, message: t('部位编码与部位名称都不能为空')};
        setSaving(true);
        try {
            await partApi.save({
                ...(record ?? {}),
                Code: code,
                Name: name,
                // 本页只管部位；部件档案用同一个接口、PartType=1
                PartType: PART_TYPE_PART,
            });
            await onSaved();
            onClose();
            return {ok: true, message: t('保存成功')};
        } catch (error) {
            return {ok: false, message: ErrorMessage(error, t('保存失败'))};
        } finally {
            setSaving(false);
        }
    }, [form, onClose, onSaved, record, t]);

    /** 界面上点「确定」：成功才关弹窗，失败留在原地让用户改 */
    const confirm = () => {
        void submit().then((outcome) => {
            if (!outcome.ok) {
                void message.error(outcome.message);
                return;
            }
            void message.success(outcome.message);
        });
    };

    const bridgeContext = useMemo<DialogFormBridgeContext>(() => ({
        id: 'part-edit',
        title: mode === 'add' ? t('新增部位') : t('编辑部位'),
        mode,
        recordId: record?.Code ? toStringOrEmpty(record.Code) : null,
        fields: (): DialogFormField[] => [
            {
                id: 'Code',
                label: t('部位编码'),
                type: 'text',
                required: true,
                hint: '部位编码是主键：编辑一条已有部位时改这里，会按新编码落库',
            },
            {id: 'Name', label: t('部位名称'), type: 'text', required: true},
        ],
        values: () => ({
            Code: toStringOrEmpty(form.getFieldValue('Code')),
            Name: toStringOrEmpty(form.getFieldValue('Name')),
        }),
        write: (patch) => {
            const next: Partial<PartFormValues> = {};
            if ('Code' in patch) next.Code = toStringOrEmpty(patch.Code).trim();
            if ('Name' in patch) next.Name = toStringOrEmpty(patch.Name).trim();
            form.setFieldsValue(next);
        },
        lockReason: () => saving ? t('保存中，暂时不能改') : null,
        submit,
        close: onClose,
        guide: {
            summary: mode === 'add'
                ? '新增部位：填部位编码与部位名称，保存后列表按当前条件重查'
                : '编辑部位：改选中行的部位编码 / 名称，保存后列表按当前条件重查',
            steps: [
                '先用 form.set 写 Code 与 Name（两个都必填）',
                '再执行 form.submit 保存；提交成功后弹窗关闭、列表重查',
            ],
            cautions: ['编码是主键，改编码等于换一条记录，业务上一般只改名'],
        },
    }), [form, mode, onClose, record, saving, submit, t]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={mode === 'add' ? t('新增部位') : t('编辑部位')}
            onCancel={onClose}
            onOk={confirm}
            okText={t('确定')}
            cancelText={t('取消')}
            confirmLoading={saving}
            forceRender
            maskClosable={false}
            width={500}
        >
            <Form form={form} layout="horizontal" labelCol={{span: 5}} wrapperCol={{span: 18}}>
                <Form.Item
                    name="Code"
                    label={t('部位编码')}
                    rules={[{required: true, whitespace: true, message: t('请输入部位编码')}]}
                >
                    <Input autoComplete="off" maxLength={50}/>
                </Form.Item>
                <Form.Item
                    name="Name"
                    label={t('部位名称')}
                    rules={[{required: true, whitespace: true, message: t('请输入部位名称')}]}
                >
                    <Input autoComplete="off" maxLength={50}/>
                </Form.Item>
            </Form>
        </Modal>
    );
};
