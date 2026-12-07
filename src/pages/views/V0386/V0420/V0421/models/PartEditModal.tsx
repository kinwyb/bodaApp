import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Form, Input, Modal} from 'antd';
import {PART_TYPE_COMPONENT, partApi, type Part} from '@/api';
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
import {
    findClassValue,
    toFormValues,
    type PartFormMode,
    type PartFormValues,
} from '../types';
import {MaterialClassSelect} from './MaterialClassSelect';
import {useMaterialClassTree} from './useMaterialClassTree';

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
 * 部件新增 / 编辑弹窗。
 *
 * 旧站 `#/bangjiePLM/componentWarehouse` 的 el-dialog：部件编码、部件名称两个必填输入框，
 * 外加白坯 / 毛坯物料分类两项。确定时**只有编码与名称必须非空**，两个分类可以为空。
 *
 * 与旧站的唯一差异：两个分类从「自由文本框」改成**从物料分类树里选**
 * （`/plm/base/materialclass/tree`）。旧站只让填名称，`BPMaterialClass` 编码永远存不进去；
 * 选择器一次给出编码 + 名称，两个字段都能落库。
 *
 * 保存的 payload 是「原记录 + 本次改的字段」：接口按 Code 新增或更新，
 * 其余字段（SortNo 等）不在弹窗里编辑，但也不能在保存时丢掉。
 */
export const PartEditModal: React.FC<Props> = ({view, open, mode, record, onClose, onSaved}) => {
    const {t} = usePageI18n();
    const {message} = App.useApp();
    const [form] = Form.useForm<PartFormValues>();
    const [saving, setSaving] = useState(false);
    /** 分类树跟着弹窗打开才取（页面加载时不白跑一次请求） */
    const {
        tree,
        loading: treeLoading,
        settled: treeSettled,
        error: treeError,
    } = useMaterialClassTree(open);

    // 取数失败要说一声，否则用户看到的是「一个空下拉」，会以为分类没维护
    useEffect(() => {
        if (treeError) void message.error(treeError);
    }, [message, treeError]);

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
            return {ok: false, message: t('部件编码与部件名称都不能为空')};
        }
        const code = toStringOrEmpty(values.Code).trim();
        const name = toStringOrEmpty(values.Name).trim();
        if (!code || !name) return {ok: false, message: t('部件编码与部件名称都不能为空')};
        setSaving(true);
        try {
            await partApi.save({
                ...(record ?? {}),
                Code: code,
                Name: name,
                // 分类成对写：编码给 *MaterialClass，名称给 *MaterialClassName
                BPMaterialClass: values.BPClass?.value ?? '',
                BPMaterialClassName: values.BPClass?.label ?? '',
                MPMaterialClass: values.MPClass?.value ?? '',
                MPMaterialClassName: values.MPClass?.label ?? '',
                // 本页只管部件（1）；部位档案用同一个接口、PartType=2
                PartType: PART_TYPE_COMPONENT,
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
        title: mode === 'add' ? t('新增部件') : t('编辑部件'),
        mode,
        recordId: record?.Code ? toStringOrEmpty(record.Code) : null,
        fields: (): DialogFormField[] => [
            {
                id: 'Code',
                label: t('部件编码'),
                type: 'text',
                required: true,
                hint: '部件编码是主键：编辑一条已有部件时改这里，会按新编码落库',
            },
            {id: 'Name', label: t('部件名称'), type: 'text', required: true},
            {
                id: 'BPMaterialClassName',
                label: t('白坯物料分类'),
                type: 'text',
                hint: '填分类名称或编码，会在物料分类树里匹配成 {编码, 名称}；匹配不上就只存名称',
            },
            {
                id: 'MPMaterialClassName',
                label: t('毛坯物料分类'),
                type: 'text',
                hint: '同上：分类名称或编码；可留空',
            },
        ],
        values: () => ({
            Code: toStringOrEmpty(form.getFieldValue('Code')),
            Name: toStringOrEmpty(form.getFieldValue('Name')),
            BPMaterialClass: toStringOrEmpty(form.getFieldValue('BPClass')?.value),
            BPMaterialClassName: toStringOrEmpty(form.getFieldValue('BPClass')?.label),
            MPMaterialClass: toStringOrEmpty(form.getFieldValue('MPClass')?.value),
            MPMaterialClassName: toStringOrEmpty(form.getFieldValue('MPClass')?.label),
        }),
        write: (patch) => {
            const next: Partial<PartFormValues> = {};
            if ('Code' in patch) next.Code = toStringOrEmpty(patch.Code).trim();
            if ('Name' in patch) next.Name = toStringOrEmpty(patch.Name).trim();
            // 分类既接受名字也接受编码：先编码、再名称，都按树匹配
            if ('BPMaterialClass' in patch || 'BPMaterialClassName' in patch) {
                const raw = toStringOrEmpty(patch.BPMaterialClass).trim()
                    ? toStringOrEmpty(patch.BPMaterialClass)
                    : toStringOrEmpty(patch.BPMaterialClassName);
                next.BPClass = findClassValue(tree, raw);
            }
            if ('MPMaterialClass' in patch || 'MPMaterialClassName' in patch) {
                const raw = toStringOrEmpty(patch.MPMaterialClass).trim()
                    ? toStringOrEmpty(patch.MPMaterialClass)
                    : toStringOrEmpty(patch.MPMaterialClassName);
                next.MPClass = findClassValue(tree, raw);
            }
            form.setFieldsValue(next);
        },
        // 分类写入要用树把名称解析成编码；树没落地前放开会静默退化成“只存名称”。
        lockReason: () => !treeSettled
            ? t('物料分类还在加载，请稍候')
            : saving ? t('保存中，暂时不能改') : null,
        submit,
        close: onClose,
        ready: () => treeSettled,
        guide: {
            summary: mode === 'add'
                ? '新增部件：填部件编码与部件名称（必填），白坯 / 毛坯物料分类从分类树里选（可空）；保存后列表按当前条件重查'
                : '编辑部件：改选中行的编码 / 名称 / 两个物料分类，保存后列表按当前条件重查',
            steps: [
                '先用 form.set 写 Code 与 Name（两个都必填）',
                '需要分类时写 BPMaterialClassName / MPMaterialClassName（名称或编码都行），会匹配成对应的分类编码 + 名称',
                '再执行 form.submit 保存；提交成功后弹窗关闭、列表重查',
            ],
            cautions: [
                '编码是主键，改编码等于换一条记录，业务上一般只改名',
                '分类名称在树里匹配不到时只存名称、分类编码留空（列表照样显示名称）',
            ],
        },
    }), [form, mode, onClose, record, saving, submit, t, tree, treeSettled]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={mode === 'add' ? t('新增部件') : t('编辑部件')}
            onCancel={onClose}
            onOk={confirm}
            okText={t('确定')}
            cancelText={t('取消')}
            confirmLoading={saving}
            forceRender
            maskClosable={false}
            width={500}
        >
            <Form form={form} layout="horizontal" labelCol={{span: 6}} wrapperCol={{span: 17}}>
                <Form.Item
                    name="Code"
                    label={t('部件编码')}
                    rules={[{required: true, whitespace: true, message: t('请输入部件编码')}]}
                >
                    <Input autoComplete="off" maxLength={50}/>
                </Form.Item>
                <Form.Item
                    name="Name"
                    label={t('部件名称')}
                    rules={[{required: true, whitespace: true, message: t('请输入部件名称')}]}
                >
                    <Input autoComplete="off" maxLength={50}/>
                </Form.Item>
                {/* 分类从物料分类树里选：选中即有编码 + 名称，两个字段都能存进 Part */}
                <Form.Item name="BPClass" label={t('白坯物料分类')}>
                    <MaterialClassSelect tree={tree} loading={treeLoading} placeholder={t('选择白坯物料分类')}/>
                </Form.Item>
                <Form.Item name="MPClass" label={t('毛坯物料分类')}>
                    <MaterialClassSelect tree={tree} loading={treeLoading} placeholder={t('选择毛坯物料分类')}/>
                </Form.Item>
            </Form>
        </Modal>
    );
};
