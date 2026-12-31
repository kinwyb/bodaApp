import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Checkbox, Form, Input, Modal, Select} from 'antd';
import {configApi, powerApi} from '@/api';
import type {UserAccount} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {
    createDialogFormBridge,
    type DialogFormBridgeContext,
    type DialogFormField,
    type DialogFormOutcome,
    useUIBridgeDialog,
} from '@/pages/agent/ui-bridge';
import {toFlag, toStringOrEmpty} from '@/utils';
import {
    DEFAULT_PASSWORD,
    findDepartmentOption,
    flattenDepartmentOptions,
    type DepartmentOption,
    type UserFormMode,
} from '../types';

type Props = {
    /** 宿主页面 View，弹窗桥挂在这个 View 下（打开期间顶掉页面的表格快照） */
    view: string;
    open: boolean;
    mode: UserFormMode;
    /** 编辑时带进来的行；新增时为 null */
    record: UserAccount | null;
    onClose: () => void;
    /** 保存成功后的回调：页面负责重查列表 */
    onSaved: () => Promise<void>;
};

type FormValues = {
    UserNo?: string;
    Username?: string;
    StopSign?: boolean;
    AfterLoginChangePassword?: boolean;
};

/**
 * 用户新增 / 编辑弹窗（旧客户端 `Views/Dialog/V0037/UserAccountEdit.cs`）。
 *
 * 字段一一对应：用户账户、用户姓名、所属部门（部门树摊平成下拉）、禁止登入、登入后修改密码。
 * 新增时密码固定给 `Abc123`（旧客户端构造函数里写死），编辑时不动密码。
 * 保存走 `userAccountSave`（新增 / 修改共用一个接口，按 `UserID` 是否为空区分）。
 */
export const UserAccountEditModal: React.FC<Props> = ({view, open, mode, record, onClose, onSaved}) => {
    const {t} = usePageI18n();
    const {message} = App.useApp();
    const [form] = Form.useForm<FormValues>();
    const [departments, setDepartments] = useState<DepartmentOption[]>([]);
    const [departmentsSettled, setDepartmentsSettled] = useState(false);
    const [departmentID, setDepartmentID] = useState('');
    const [saving, setSaving] = useState(false);

    // 每次打开都重新取部门（旧客户端 UserAccountEdit_Load 也是每次弹窗都取）
    useEffect(() => {
        if (!open) {
            // 关掉后回到「未就绪」：下次打开的第一帧不能拿上一次的部门列表当已加载
            setDepartmentsSettled(false);
            return;
        }
        let cancelled = false;
        setDepartmentsSettled(false);
        (async () => {
            try {
                const res = await configApi.departments(0);
                if (cancelled) return;
                const list = flattenDepartmentOptions(res.data);
                setDepartments(list);
                // 老数据可能只带部门名称、不带 DepartmentID：按名称兜一次底
                setDepartmentID((prev) => {
                    if (prev) return prev;
                    const hit = findDepartmentOption(list, toStringOrEmpty(record?.DepartmentID))
                        ?? findDepartmentOption(list, toStringOrEmpty(record?.Department));
                    return hit?.ID ?? '';
                });
            } catch (error) {
                if (!cancelled) void message.error(ErrorMessage(error, t('部门信息加载失败')));
            } finally {
                if (!cancelled) setDepartmentsSettled(true);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [open, message, record, t]);

    // 每次打开按当前目标行重置表单（新增是全空）；顺手清掉上次留下的红色校验提示
    useEffect(() => {
        if (!open) return;
        form.setFieldsValue({
            UserNo: toStringOrEmpty(record?.UserNo),
            Username: toStringOrEmpty(record?.Username),
            StopSign: record?.StopSign === true,
            AfterLoginChangePassword: record?.AfterLoginChangePassword === true,
        });
        form.setFields([
            {name: 'UserNo', errors: []},
            {name: 'Username', errors: []},
        ]);
        setDepartmentID(toStringOrEmpty(record?.DepartmentID).trim());
    }, [form, open, record]);

    const selectedDepartment = useMemo(
        () => departments.find((item) => item.ID === departmentID) ?? null,
        [departmentID, departments],
    );

    const submit = useCallback(async (): Promise<DialogFormOutcome> => {
        // 旧客户端的校验顺序：先部门、再账户、再姓名
        if (!departmentID) return {ok: false, message: t('请选择所属部门')};
        let values: FormValues;
        try {
            values = await form.validateFields();
        } catch {
            return {ok: false, message: t('用户账户与用户姓名都不能为空')};
        }
        const userNo = toStringOrEmpty(values.UserNo).trim();
        const username = toStringOrEmpty(values.Username).trim();
        if (!userNo) return {ok: false, message: t('用户账户不能为空')};
        if (!username) return {ok: false, message: t('用户姓名不能为空')};

        setSaving(true);
        try {
            const department = selectedDepartment;
            const base: UserAccount = mode === 'edit' && record
                ? {...record}
                : {Password: DEFAULT_PASSWORD};
            await powerApi.saveUserAccount({
                ...base,
                UserNo: userNo,
                Username: username,
                DepartmentID: department?.ID ?? departmentID,
                DepartmentNo: department?.No ?? toStringOrEmpty(record?.DepartmentNo),
                Department: department?.Name ?? toStringOrEmpty(record?.Department),
                StopSign: values.StopSign === true,
                AfterLoginChangePassword: values.AfterLoginChangePassword === true,
            });
            await onSaved();
            onClose();
            return {ok: true, message: t('保存成功')};
        } catch (error) {
            return {ok: false, message: ErrorMessage(error, t('用户保存失败'))};
        } finally {
            setSaving(false);
        }
    }, [departmentID, form, mode, onClose, onSaved, record, selectedDepartment, t]);

    /** 界面上点「保存」：成功才关弹窗，失败留在原地让用户改 */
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
        id: 'userAccountEdit',
        title: mode === 'add' ? t('用户新增') : t('用户编辑'),
        mode: mode === 'add' ? 'add' : 'edit',
        recordId: record?.UserID ?? null,
        fields: (): DialogFormField[] => [
            {id: 'UserNo', label: t('用户账户'), type: 'text', required: true, hint: '登录账号，不能为空'},
            {id: 'Username', label: t('用户姓名'), type: 'text', required: true},
            {
                id: 'Department',
                label: t('所属部门'),
                type: 'select',
                required: true,
                options: departments.map((item) => item.Name).filter(Boolean),
                hint: '从现有部门里选（写部门名称，也接受部门编码或 ID）',
            },
            {id: 'StopSign', label: t('禁止登入'), type: 'switch'},
            {id: 'AfterLoginChangePassword', label: t('登入后修改密码'), type: 'switch'},
        ],
        values: () => ({
            UserNo: toStringOrEmpty(form.getFieldValue('UserNo')),
            Username: toStringOrEmpty(form.getFieldValue('Username')),
            Department: selectedDepartment?.Name ?? '',
            StopSign: form.getFieldValue('StopSign') === true,
            AfterLoginChangePassword: form.getFieldValue('AfterLoginChangePassword') === true,
        }),
        write: (patch) => {
            const next: Partial<FormValues> = {};
            if ('UserNo' in patch) next.UserNo = toStringOrEmpty(patch.UserNo).trim();
            if ('Username' in patch) next.Username = toStringOrEmpty(patch.Username).trim();
            if ('StopSign' in patch) next.StopSign = toFlag(patch.StopSign);
            if ('AfterLoginChangePassword' in patch) {
                next.AfterLoginChangePassword = toFlag(patch.AfterLoginChangePassword);
            }
            if (Object.keys(next).length > 0) form.setFieldsValue(next);
            if ('Department' in patch) {
                const hit = findDepartmentOption(departments, toStringOrEmpty(patch.Department));
                setDepartmentID(hit?.ID ?? '');
            }
        },
        // 部门还没落地时放开写入，选中的部门会被静默丢掉 —— 所以加载期间锁住全部字段
        lockReason: () => {
            if (saving) return t('保存中，暂时不能改');
            if (!departmentsSettled) return t('部门列表还在加载，稍候');
            return null;
        },
        submit,
        close: onClose,
        ready: () => departmentsSettled,
        guide: {
            summary: mode === 'add'
                ? '新增用户：填用户账户、用户姓名、所属部门（三项必填）与两个勾选位，保存后列表重查'
                : '编辑用户：改选中行的用户账户 / 用户姓名 / 所属部门 / 两个勾选位，保存后列表重查',
            steps: [
                '用 form.setMany 一次写 UserNo / Username / Department / StopSign / AfterLoginChangePassword',
                'Department 写部门名称（候选见该字段的 options），也可以写部门编码或 ID',
                '再执行 form.submit 保存；成功后弹窗关闭、列表重查',
            ],
            cautions: [
                '用户账户与用户姓名不能为空，所属部门必须从现有部门里选',
                '新增用户的初始密码固定是 Abc123；改密码请回页面用「重置密码」',
                '密码修改时间 / 最后登入时间等字段不在本弹窗里改，保存时原样带回',
            ],
        },
    }), [departments, departmentsSettled, form, mode, onClose, record, saving, selectedDepartment, submit, t]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={mode === 'add' ? t('用户新增') : t('用户编辑')}
            onCancel={onClose}
            onOk={confirm}
            okText={t('保存')}
            cancelText={t('取消')}
            confirmLoading={saving}
            forceRender
            mask={{closable: false}}
            width={420}
        >
            <Form form={form} layout="horizontal" labelCol={{span: 7}} wrapperCol={{span: 16}}>
                <Form.Item
                    name="UserNo"
                    label={t('用户账户')}
                    rules={[{required: true, whitespace: true, message: t('用户账户不能为空')}]}
                >
                    <Input autoComplete="off" maxLength={50}/>
                </Form.Item>
                <Form.Item
                    name="Username"
                    label={t('用户姓名')}
                    rules={[{required: true, whitespace: true, message: t('用户姓名不能为空')}]}
                >
                    <Input autoComplete="off" maxLength={50}/>
                </Form.Item>
                <Form.Item label={t('所属部门')} required>
                    <Select
                        value={departmentID || undefined}
                        showSearch={{optionFilterProp: 'label'}}
                        placeholder={t('请选择所属部门')}
                        loading={!departmentsSettled}
                        allowClear
                        options={departments.map((item) => ({value: item.ID, label: item.Name}))}
                        onChange={(value: string) => setDepartmentID(value ?? '')}
                    />
                </Form.Item>
                <Form.Item name="StopSign" valuePropName="checked">
                    <Checkbox>{t('禁止登入')}</Checkbox>
                </Form.Item>
                <Form.Item name="AfterLoginChangePassword" valuePropName="checked">
                    <Checkbox>{t('登入后修改密码')}</Checkbox>
                </Form.Item>
            </Form>
        </Modal>
    );
};
