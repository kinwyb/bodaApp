import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {LeftOutlined, RightOutlined, SafetyCertificateOutlined, SearchOutlined} from '@ant-design/icons';
import type {TransferProps} from 'antd';
import {App, Button, Input, Modal, Space, Spin, Transfer, Typography} from 'antd';
import type {EmployeeDepartment} from '@/api';
import {configApi, employeeApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import type {DyOrderList} from "@/api/schemas/plm/dyOrder.ts";
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {createDialogFormBridge} from '@/pages/agent/ui-bridge';


type Props = {
    view: string;
    open: boolean;
    /** 权限设置与具体单据无关，这里只用来占住弹窗宿主的参数位 */
    row: DyOrderList | null;
    onClose: () => void;
    onSaved: () => void;
};

type DepartmentNode = {
    ID?: string | null;
    Name?: string | null;
    Children?: DepartmentNode[] | null;
};

type DeptItem = { key: string; title: string; disabled: boolean };

/** 穿梭按钮：antd 默认 small(24px) 太小，这里换成 40px；Transfer 会 clone 并接管 disabled/onClick */
const TRANSFER_ACTIONS: React.ReactNode[] = [
    <Button key="right" type="primary" icon={<RightOutlined/>} style={{width: 40, height: 40, fontSize: 16}}/>,
    <Button key="left" type="primary" icon={<LeftOutlined/>} style={{width: 40, height: 40, fontSize: 16}}/>,
];

/** 部门树拍平：Transfer 只认一层，旧站也是递归摊平后塞进 el-transfer 的 */
function flattenDepartments(nodes: DepartmentNode[] | null | undefined): DeptItem[] {
    const result: DeptItem[] = [];
    const walk = (list: DepartmentNode[]) => {
        list.forEach((node) => {
            const key = String(node.ID ?? '');
            if (!key) return;
            result.push({key, title: String(node.Name ?? ''), disabled: false});
            if (node.Children?.length) walk(node.Children);
        });
    };
    walk(nodes ?? []);
    return result;
}

/**
 * 分配权限（旧站「权限设置」，只有超管能打开）。
 *
 * ⚠️ 这里的权限不是「谁能看这张单」，而是**给某个员工分配可访问的部门** ——
 * 旧站入口虽然挂在打样单页上，但它操作的是全局的员工-部门授权，与当前单据无关。
 *
 * 旧站行为 1:1：
 * 1. 打开弹窗拉全公司部门树（`/department?isAll=1`），递归拍平到左侧「未分部门」；
 * 2. 输入员工号回车 → 查该员工已分部门（`/applyEmployee/departs`），放到右侧「已分部门」；
 * 3. 点确定 → 对右侧每个部门逐条 POST `/employee/departmentChange`（isUse=1），
 *    全部成功后提示并关窗。**旧站只增不删**（移出的部门不会发 isUse=0）。
 */
export const AuthModal: React.FC<Props> = ({view, open, row: _row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const {t} = usePageI18n();
    const [employeeNo, setEmployeeNo] = useState('');
    const [departments, setDepartments] = useState<DeptItem[]>([]);
    const [targetKeys, setTargetKeys] = useState<string[]>([]);
    /** 弹窗 destroyOnHidden，每次打开都是全新挂载，首帧就是加载中 */
    const [loading, setLoading] = useState(true);
    const [querying, setQuerying] = useState(false);
    const [saving, setSaving] = useState(false);

    // 打开时只拉部门树；员工号与已选部门都是会话内的输入，不预填
    useEffect(() => {
        if (!open) return;
        (async () => {
            try {
                const res = await configApi.departments(1);
                setDepartments(flattenDepartments(res.data as unknown as DepartmentNode[]));
            } catch (error) {
                void message.error(ErrorMessage(error, t('加载部门失败')));
            } finally {
                setLoading(false);
            }
        })();
    }, [open, message, t]);

    /** 员工号回车：查已分部门，回填到右侧；返回查到的部门 ID（空数组 = 该员工没有部门，null = 查询失败） */
    const queryAuth = useCallback(async (): Promise<string[] | null> => {
        const no = employeeNo.trim();
        if (!no) {
            message.warning(t("请输入员工号"));
            return null;
        }
        setQuerying(true);
        try {
            const res = await employeeApi.departs(no);
            const rows = (res.data ?? []) as EmployeeDepartment[];
            // 旧站直接把返回的 data 塞进 transfer 的 v-model，形状是部门对象数组；
            // 这里统一取 ID，兼容后端偶尔只回字符串数组的情况。
            const keys = rows.map((item) => (
                typeof item === 'string' ? item : String(item.ID ?? '')
            )).filter(Boolean);
            setTargetKeys(keys);
            return keys;
        } catch (error) {
            void message.error(ErrorMessage(error, t('查询权限失败')));
            return null;
        } finally {
            setQuerying(false);
        }
    }, [employeeNo, message, t]);

    const handleTransferChange: TransferProps<DeptItem>['onChange'] = (next) => {
        setTargetKeys(next as string[]);
    };

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        const no = employeeNo.trim();
        if (!no) {
            message.warning(t("请输入员工号"));
            return {ok: false, message: '请输入员工号'};
        }
        if (targetKeys.length === 0) {
            message.warning(t("请至少选择一个部门"));
            return {ok: false, message: '请至少选择一个部门'};
        }
        setSaving(true);
        try {
            // 旧站逐条提交，最后一条成功才提示并关窗
            for (const departmentID of targetKeys) {
                await employeeApi.changeDepartment(departmentID, 1, no);
            }
            message.success(t("设置成功"));
            onSaved();
            return {ok: true, message: `已为员工 ${no} 设置 ${targetKeys.length} 个部门`};
        } catch (error) {
            const text = ErrorMessage(error, t('设置失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [employeeNo, message, onSaved, t, targetKeys]);

    const handleOk = () => {
        void submit();
    };

    const bridgeContext = useMemo(() => ({
        id: 'dyOrderAuth',
        title: t('分配权限'),
        mode: 'edit' as const,
        fields: () => [
            {id: 'employeeNo', label: t('员工号'), type: 'text' as const, required: true},
            {
                id: 'targetKeys',
                label: t('已分部门'),
                type: 'text' as const,
                required: true,
                hint: '部门 ID，多个用逗号分隔。' + (departments.length > 0
                    ? '全量「名称=ID」对照用 auth.departments 取；前 20 个：'
                    + departments.slice(0, 20).map((item) => `${item.title}=${item.key}`).join('、')
                    : '部门还在加载'),
            },
        ],
        values: () => ({employeeNo, targetKeys: targetKeys.join(',')}),
        write: (patch: Record<string, unknown>) => {
            if ('employeeNo' in patch) setEmployeeNo(String(patch.employeeNo ?? ''));
            if ('targetKeys' in patch) {
                setTargetKeys(String(patch.targetKeys ?? '')
                    .split(/[,，;；\s]+/)
                    .map((item) => item.trim())
                    .filter(Boolean));
            }
        },
        lockReason: () => saving ? '保存中，暂时不能改' : null,
        submit,
        close: onClose,
        ready: () => !loading,
        extraActions: () => [
            {
                id: 'auth.query',
                label: '按员工号查询已分部门',
                group: 'form' as const,
                effect: 'action' as const,
                disabled: querying,
                disabledReason: querying ? '查询中' : undefined,
            },
            {
                id: 'auth.departments',
                label: '列出全部部门（名称与 ID 对照）',
                group: 'form' as const,
                effect: 'read' as const,
                returns: 'result' as const,
            },
        ],
        extraHandlers: {
            'auth.query': async () => {
                const keys = await queryAuth();
                if (keys === null) throw new Error('查询失败：请确认员工号，或稍后重试');
                return `已查询员工 ${employeeNo.trim()} 的 ${keys.length} 个已分部门`;
            },
            'auth.departments': () => {
                if (loading) throw new Error('部门还在加载，稍后再试');
                return {
                    total: departments.length,
                    rows: departments.map((item) => ({ID: item.key, Name: item.title})),
                };
            },
        },
        guide: {
            summary: '给员工分配可访问部门（只增不删）',
            steps: [
                '先 form.setMany 写 employeeNo，再执行 auth.query 查该员工现有部门',
                '部门 ID 与名称的对照用 auth.departments 取；form.setMany 写 targetKeys（部门 ID，逗号分隔），最后 form.submit',
            ],
            cautions: ['只增不删；只读分身不能修改'],
        },
    }), [departments, employeeNo, loading, onClose, queryAuth, querying, saving, submit, t, targetKeys]);
    const bridge = useMemo(() => createDialogFormBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    const locale = useMemo<TransferProps<DeptItem>['locale']>(() => ({
        itemUnit: t('项'),
        itemsUnit: t('项'),
        searchPlaceholder: t('搜索部门'),
    }), [t]);

    return (
        <Modal
            open={open}
            title={<Space size={8}><SafetyCertificateOutlined/>{t("分配权限")}</Space>}
            width={744}
            destroyOnHidden
            confirmLoading={saving}
            onOk={() => void handleOk()}
            onCancel={onClose}
            okText={t("确 定")}
            cancelText={t("取 消")}
            styles={{body: {paddingTop: 16}}}
        >
            <Space orientation="vertical" size={12} style={{width: '100%'}}>
                <Space.Compact style={{width: '100%'}}>
                    <Input
                        addonBefore={t('员工号')}
                        placeholder={t("输入员工号查询已分部门")}
                        value={employeeNo}
                        onChange={(event) => setEmployeeNo(event.target.value)}
                        onPressEnter={() => void queryAuth()}
                        allowClear
                    />
                    <Button
                        type="primary"
                        icon={<SearchOutlined/>}
                        loading={querying}
                        onClick={() => void queryAuth()}
                    >
                        {t("查 询")}</Button>
                </Space.Compact>
                <Typography.Text type="secondary">
                    {t("查询后勾选左侧部门，通过中间箭头移入右侧；列表表头的复选框可全选或取消全选。")}</Typography.Text>
                {/* 表头复选框已经能全选/取消全选，selectionsIcon 传空节点去掉多余的下拉箭头 */}
                <Spin spinning={loading}>
                    <Transfer<DeptItem>
                        dataSource={departments}
                        titles={[t('未分部门'), t('已分部门')]}
                        targetKeys={targetKeys}
                        onChange={handleTransferChange}
                        render={(item) => item.title}
                        showSearch
                        locale={locale}
                        actions={TRANSFER_ACTIONS}
                        listStyle={{width: 320, height: 420}}
                        selectionsIcon={<span style={{display: 'none'}}/>}
                    />
                </Spin>
            </Space>
        </Modal>
    );
};
