import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {LeftOutlined, RightOutlined} from '@ant-design/icons';
import type {TransferProps} from 'antd';
import {App, Button, Modal, Spin, Transfer} from 'antd';
import {powerApi} from '@/api';
import type {Role} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';
import {
    applyAssignKeys,
    createAssignSetBridge,
    type AssignItem,
    type AssignSetBridgeContext,
} from './assignSetBridge';

type Props = {
    view: string;
    open: boolean;
    /** 被分配角色的用户 */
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

function toItem(role: Role): AssignItem {
    const key = String(toNumberOrZero(role.RoleID));
    return {key, name: toStringOrEmpty(role.RoleName).trim() || key};
}

/**
 * 分配角色弹窗（旧客户端 `Views/Dialog/V0037/UserAccountRoleSet.cs`）。
 *
 * 左侧未分配角色、右侧已分配角色：
 * 1. 打开时先取该用户已分配的角色（`userAccountRoles`），再取全部角色（`roleList`）做差集；
 * 2. 点右箭头 → `userRoleAdd`，点左箭头 → `userRoleDel`，**点一下立即生效**（没有保存按钮）；
 * 3. 没有保存 / 取消，关窗即可。
 *
 * 弹窗桥在 `./assignSetBridge.ts`（与分配组织共用同一套穿梭桥）。
 */
export const UserAccountRoleSetModal: React.FC<Props> = ({view, open, userID, userNo, onClose}) => {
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
                powerApi.userAccountRoles(userID),
                powerApi.userRoleList(),
            ]);
            const mine = (mineRes.data ?? []).map(toItem);
            const mineKeys = new Set(mine.map((item) => item.key));
            setAssigned(mine);
            setAvailable((allRes.data ?? []).map(toItem).filter((item) => !mineKeys.has(item.key)));
        } catch (error) {
            void message.error(ErrorMessage(error, t('用户角色加载失败')));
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

    /** 把已分配角色改成给定集合：只对差异部分逐条调接口；失败后以服务端为准重拉 */
    const applyKeys = useCallback(async (keys: string[]): Promise<{ok: boolean; message: string}> => {
        setBusy(true);
        try {
            const all = [...assigned, ...available];
            const outcome = await applyAssignKeys({
                all,
                current: assigned.map((item) => item.key),
                wanted: keys,
                add: (key) => powerApi.addUserRole(userID, toNumberOrZero(key)),
                remove: (key) => powerApi.deleteUserRole(userID, toNumberOrZero(key)),
                term: t('角色'),
                fallback: t('角色保存失败'),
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
        id: 'userRoleSet',
        title: `${userNo}${t('角色设置')}`,
        recordId: userID,
        assigned,
        available,
        loading,
        busy,
        fieldId: 'RoleIDs',
        fieldLabel: t('已分配角色'),
        availableFieldId: 'AvailableRoleIDs',
        availableFieldLabel: t('未分配角色'),
        term: t('角色'),
        applyKeys,
        close: onClose,
    }), [applyKeys, assigned, available, busy, loading, onClose, t, userID, userNo]);
    const bridge = useMemo(() => createAssignSetBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, bridge, open);

    const locale = useMemo<TransferProps<TransferItem>['locale']>(() => ({
        itemUnit: t('项'),
        itemsUnit: t('项'),
        searchPlaceholder: t('搜索角色'),
    }), [t]);

    return (
        <Modal
            open={open}
            title={`${userNo}${t('角色设置')}`}
            width={744}
            destroyOnHidden
            footer={null}
            onCancel={onClose}
            styles={{body: {paddingTop: 16}}}
        >
            <Spin spinning={loading || busy}>
                <Transfer<TransferItem>
                    dataSource={dataSource}
                    titles={[t('未分配角色'), t('已分配角色')]}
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
