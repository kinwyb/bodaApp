import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {LeftOutlined, RightOutlined} from '@ant-design/icons';
import type {TransferProps} from 'antd';
import {App, Button, Modal, Spin, Transfer} from 'antd';
import {configApi, loginApi, powerApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {
    applyAssignKeys,
    createAssignSetBridge,
    type AssignItem,
    type AssignSetBridgeContext,
} from './assignSetBridge';

type Props = {
    view: string;
    open: boolean;
    /** 被分配组织的用户（超级管理员 000000 不会走到这里：入口按钮是禁用的） */
    userID: string;
    userNo: string;
    onClose: () => void;
};

type TransferItem = {
    key: string;
    title: string;
    disabled: boolean;
};

/** 穿梭按钮：antd 默认 small(24px) 太小，这里换成 40px；Transfer 会 clone 并接管 disabled/onClick */
const TRANSFER_ACTIONS: React.ReactNode[] = [
    <Button key="right" type="primary" icon={<RightOutlined/>} style={{width: 40, height: 40, fontSize: 16}}/>,
    <Button key="left" type="primary" icon={<LeftOutlined/>} style={{width: 40, height: 40, fontSize: 16}}/>,
];

/**
 * 分配组织弹窗（旧客户端 `Views/Dialog/V0037/UserAccountOrgSet.cs`）。
 *
 * 左侧未分配组织、右侧已分配组织：
 * 1. 打开时取该用户已分配的组织（`LoginAPI.UserOrgs`），再取全部组织（`ConfigAPI.Orgs`）做差集；
 * 2. 点右箭头 → `userOrgAdd`，点左箭头 → `userOrgDel`，**点一下立即生效**（没有保存按钮）；
 * 3. 超级管理员工号 000000 的账户不允许分配组织（页面入口按钮已禁用，后端也会拦）。
 *
 * 弹窗桥在 `./assignSetBridge.ts`（与分配角色共用同一套穿梭桥）。
 */
export const UserAccountOrgSetModal: React.FC<Props> = ({view, open, userID, userNo, onClose}) => {
    const {t} = usePageI18n();
    const {message} = App.useApp();
    const [assigned, setAssigned] = useState<AssignItem[]>([]);
    const [available, setAvailable] = useState<AssignItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [mineRes, allRes] = await Promise.all([
                loginApi.userOrgs(userID),
                configApi.orgs(),
            ]);
            const mine = (mineRes.data ?? [])
                .map((org) => {
                    const key = toStringOrEmpty(org.OrgID).trim();
                    return {key, name: toStringOrEmpty(org.OrgName).trim() || key};
                })
                .filter((item) => item.key);
            const mineKeys = new Set(mine.map((item) => item.key));
            setAssigned(mine);
            setAvailable((allRes.data ?? [])
                .map((org) => {
                    const key = toStringOrEmpty(org.OrgID).trim();
                    return {key, name: toStringOrEmpty(org.OrgName).trim() || key};
                })
                .filter((item) => item.key && !mineKeys.has(item.key)));
        } catch (error) {
            void message.error(ErrorMessage(error, t('用户组织加载失败')));
        } finally {
            setLoading(false);
        }
    }, [message, t, userID]);

    useEffect(() => {
        if (!open) {
            // 关掉后回到「未加载」：下次打开的第一帧不能拿上一次的列表当已就绪
            setAssigned([]);
            setAvailable([]);
            setLoading(true);
            return;
        }
        void load();
    }, [load, open]);

    /** 把已分配组织改成给定集合：只对差异部分逐条调接口；失败后以服务端为准重拉 */
    const applyKeys = useCallback(async (keys: string[]): Promise<{ok: boolean; message: string}> => {
        setBusy(true);
        try {
            const all = [...assigned, ...available];
            const outcome = await applyAssignKeys({
                all,
                current: assigned.map((item) => item.key),
                wanted: keys,
                add: (key) => powerApi.addUserOrg(userID, key),
                remove: (key) => powerApi.deleteUserOrg(userID, key),
                term: t('组织'),
                fallback: t('组织保存失败'),
            });
            if (outcome.ok) {
                const wanted = new Set(outcome.wanted);
                setAssigned(all.filter((item) => wanted.has(item.key)));
                setAvailable(all.filter((item) => !wanted.has(item.key)));
            } else {
                await load();
            }
            return {ok: outcome.ok, message: outcome.message};
        } finally {
            setBusy(false);
        }
    }, [assigned, available, load, t, userID]);

    const dataSource = useMemo<TransferItem[]>(
        () => [...available, ...assigned].map((item) => ({key: item.key, title: item.name, disabled: false})),
        [assigned, available],
    );
    const targetKeys = useMemo(() => assigned.map((item) => item.key), [assigned]);

    const handleChange: TransferProps<TransferItem>['onChange'] = (nextKeys) => {
        void applyKeys(nextKeys.map(String)).then((outcome) => {
            if (!outcome.ok) void message.error(outcome.message);
        });
    };

    const bridgeContext = useMemo<AssignSetBridgeContext>(() => ({
        id: 'userOrgSet',
        title: `${userNo}${t('组织设置')}`,
        recordId: userID,
        assigned,
        available,
        loading,
        busy,
        fieldId: 'OrgIDs',
        fieldLabel: t('已分配组织'),
        availableFieldId: 'AvailableOrgIDs',
        availableFieldLabel: t('未分配组织'),
        term: t('组织'),
        applyKeys,
        close: onClose,
    }), [applyKeys, assigned, available, busy, loading, onClose, t, userID, userNo]);
    const bridge = useMemo(() => createAssignSetBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    const locale = useMemo<TransferProps<TransferItem>['locale']>(() => ({
        itemUnit: t('项'),
        itemsUnit: t('项'),
        searchPlaceholder: t('搜索组织'),
    }), [t]);

    return (
        <Modal
            open={open}
            title={`${userNo}${t('组织设置')}`}
            width={744}
            destroyOnHidden
            footer={null}
            onCancel={onClose}
            styles={{body: {paddingTop: 16}}}
        >
            <Spin spinning={loading || busy}>
                <Transfer<TransferItem>
                    dataSource={dataSource}
                    titles={[t('未分配组织'), t('已分配组织')]}
                    targetKeys={targetKeys}
                    onChange={handleChange}
                    render={(item) => item.title}
                    showSearch
                    locale={locale}
                    actions={TRANSFER_ACTIONS}
                    styles={{section: {width: 320, height: 420}}}
                    selectionsIcon={<span style={{display: 'none'}}/>}
                />
            </Spin>
        </Modal>
    );
};
