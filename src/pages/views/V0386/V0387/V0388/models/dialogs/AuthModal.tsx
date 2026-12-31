import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {LeftOutlined, RightOutlined, SafetyCertificateOutlined, SearchOutlined} from '@ant-design/icons';
import type {TransferProps} from 'antd';
import {App, Button, Input, Modal, Space, Spin, Transfer, Typography} from 'antd';
import {configApi, dyOrderFlowApi} from '@/api';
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
 * 打样单权限 = **某个员工在打样单里能访问哪些部门**，不挂在某一张单上。
 *
 * 1. 打开弹窗拉全公司部门树（`/department?isAll=1`），递归拍平到左侧「未分部门」；
 * 2. 输入员工号回车 → `/produce/dy/order/power/query` 查该员工已有权限的部门 ID，
 *    和部门树按 ID 对齐后放到右侧「已分部门」；
 * 3. 点确定 → 按差量逐条 POST `/produce/dy/order/power/save`（query：`departmentID` +
 *    `isUse` + `employeeNo`）：右侧多出来的部门 `isUse=1` 授权，被移走的 `isUse=0` 取消。
 */
export const AuthModal: React.FC<Props> = ({view, open, row: _row, onClose, onSaved}) => {
    const {message} = App.useApp();
    const {t} = usePageI18n();
    const [employeeNo, setEmployeeNo] = useState('');
    const [departments, setDepartments] = useState<DeptItem[]>([]);
    const [targetKeys, setTargetKeys] = useState<string[]>([]);
    /** 查询回来的原始已授权部门 ID（已与部门树对齐）：保存时按它和 targetKeys 算差量 */
    const [queriedKeys, setQueriedKeys] = useState<string[]>([]);
    /** 上次成功查询的工号：换过工号没重查时，不允许拿旧的查询结果保存 */
    const [queriedNo, setQueriedNo] = useState('');
    /** 首次打开要拉部门树，期间查询按钮不可用 */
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

    /** 改工号：之前查到的部门不再对应当前输入，清空右侧与保存基线 */
    const changeEmployeeNo = useCallback((value: string) => {
        setEmployeeNo(value);
        if (value.trim() !== queriedNo) {
            setTargetKeys([]);
            setQueriedKeys([]);
            setQueriedNo('');
        }
    }, [queriedNo]);

    /**
     * 员工号回车：查该员工在打样单里可访问的部门，回填到右侧。
     *
     * 接口返回的是**部门 ID 列表**，要和部门树按 ID 对齐（Transfer 只认 dataSource 里的 key）；
     * 空数组 = 该员工没有任何部门权限，null = 查询失败。
     */
    const queryAuth = useCallback(async (): Promise<string[] | null> => {
        const no = employeeNo.trim();
        if (!no) {
            message.warning(t("请输入员工号"));
            return null;
        }
        if (loading) {
            message.warning(t('部门列表还在加载，请稍候再查'));
            return null;
        }
        if (departments.length === 0) {
            message.warning(t('加载部门失败'));
            return null;
        }
        setQuerying(true);
        try {
            const res = await dyOrderFlowApi.powerQuery(no);
            const rows = (res.data ?? []) as Array<string | {ID?: string | null}>;
            // 接口只回部门 ID：拿部门树的 ID 集合过滤一遍，避免删掉的部门在右侧空挂
            const known = new Set(departments.map((item) => item.key));
            const keys = rows
                .map((item) => (typeof item === 'string' ? item : String(item.ID ?? '')))
                .map((id) => id.trim())
                .filter((id) => id !== '' && known.has(id));
            setTargetKeys(keys);
            setQueriedKeys(keys);
            setQueriedNo(no);
            return keys;
        } catch (error) {
            void message.error(ErrorMessage(error, t('查询权限失败')));
            return null;
        } finally {
            setQuerying(false);
        }
    }, [departments, employeeNo, loading, message, t]);

    const handleTransferChange: TransferProps<DeptItem>['onChange'] = (next) => {
        setTargetKeys(next as string[]);
    };

    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        const no = employeeNo.trim();
        if (!no) {
            message.warning(t("请输入员工号"));
            return {ok: false, message: '请输入员工号'};
        }
        if (queriedNo !== no) {
            message.warning(t('请先查询该员工的打样单权限'));
            return {ok: false, message: '请先按员工号查询该员工的打样单权限，再修改并保存'};
        }
        const known = new Set(departments.map((item) => item.key));
        const unknown = targetKeys.filter((id) => !known.has(id));
        if (unknown.length > 0) {
            return {
                ok: false,
                message: `这些部门 ID 不在部门列表里：${unknown.slice(0, 5).join('、')}；先 auth.departments 取名称与 ID 对照`,
            };
        }
        // 差量提交：右侧多出来的授权（isUse=1），被移走的取消（isUse=0）
        const added = targetKeys.filter((id) => !queriedKeys.includes(id));
        const removed = queriedKeys.filter((id) => !targetKeys.includes(id));
        if (added.length === 0 && removed.length === 0) {
            void message.info(t('权限没有变化'));
            onSaved();
            return {ok: true, message: '打样单权限没有变化，弹窗已关闭'};
        }
        setSaving(true);
        try {
            // 后端一次只处理一个部门（departmentID + isUse + employeeNo 都在 query 上）
            for (const departmentID of added) {
                await dyOrderFlowApi.powerSave(departmentID, 1, no);
            }
            for (const departmentID of removed) {
                await dyOrderFlowApi.powerSave(departmentID, 0, no);
            }
            void message.success(t("设置成功"));
            // 保存成功后基线跟上，弹窗再次打开时不会把刚才的改动再算成差量
            setQueriedKeys(targetKeys);
            onSaved();
            return {
                ok: true,
                message: `已保存员工 ${no} 的打样单权限：授权 ${added.length} 个部门，取消 ${removed.length} 个部门`,
            };
        } catch (error) {
            const text = ErrorMessage(error, t('设置失败'));
            void message.error(text);
            return {ok: false, message: text};
        } finally {
            setSaving(false);
        }
    }, [departments, employeeNo, message, onSaved, queriedKeys, queriedNo, t, targetKeys]);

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
                hint: '打样单可访问部门的 ID，多个用逗号分隔（写的是全量最终结果：多出来的授权、少掉的取消）。'
                    + (departments.length > 0
                    ? '全量「名称=ID」对照用 auth.departments 取；前 20 个：'
                    + departments.slice(0, 20).map((item) => `${item.title}=${item.key}`).join('、')
                    : '部门还在加载'),
            },
        ],
        values: () => ({employeeNo, targetKeys: targetKeys.join(',')}),
        write: (patch: Record<string, unknown>) => {
            if ('employeeNo' in patch) changeEmployeeNo(String(patch.employeeNo ?? ''));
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
                label: '按员工号查询打样单权限的部门',
                group: 'form' as const,
                effect: 'action' as const,
                disabled: querying || loading,
                disabledReason: querying ? '查询中' : loading ? '部门列表还在加载' : undefined,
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
                return `已查询员工 ${employeeNo.trim()} 的打样单权限：${keys.length} 个部门`;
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
            summary: '打样单权限：给员工配置可访问的部门',
            steps: [
                '先 form.setMany 写 employeeNo，再执行 auth.query 查该员工当前有权限的部门（返回部门 ID，已和部门树对齐）',
                '部门 ID 与名称的对照用 auth.departments 取；form.setMany 写 targetKeys（全量最终结果，逗号分隔），最后 form.submit',
            ],
            cautions: ['保存按差量提交：多出来的部门授权（isUse=1），少掉的取消（isUse=0）；只读分身不能修改'],
        },
    }), [changeEmployeeNo, departments, employeeNo, loading, onClose, queryAuth, querying, saving, submit, t, targetKeys]);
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
                        onChange={(event) => changeEmployeeNo(event.target.value)}
                        onPressEnter={() => void queryAuth()}
                        allowClear
                    />
                    <Button
                        type="primary"
                        icon={<SearchOutlined/>}
                        loading={querying}
                        disabled={loading}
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
