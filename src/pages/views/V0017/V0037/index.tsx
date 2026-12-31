import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App} from 'antd';
import {powerApi} from '@/api';
import type {UserAccount} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {
    FilterTable,
    type FilterTableApi,
    type GridTableSelectedRowChangeInfo,
} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {toStringOrEmpty} from '@/utils';
import {createUserBridge, type UserBridgeContext} from './bridged';
import {USER_COLUMNS} from './columns';
import {useUserCommands, type UserCommandContext} from './command';
import {ChangePasswordModal} from './models/ChangePasswordModal';
import {UserAccountEditModal} from './models/UserAccountEditModal';
import {UserAccountOrgSetModal} from './models/UserAccountOrgSetModal';
import {UserAccountRoleSetModal} from './models/UserAccountRoleSetModal';
import {isSuperUserNo, type UserDialogKind, type UserFormMode} from './types';

/**
 * V0017_V0037 系统设置 > 用户（旧客户端 Caption「用户管理」）。
 *
 * 与旧客户端 `Views/V0017/V0037.cs` 逐项对应：
 * - 命令条：新增用户 / 编辑 / 删除 / 重置密码 / 分配组织 / 分配角色 / 刷新（bar1 的顺序，无分隔线）；
 * - 主表：`GridContrlExt` + `DataView`（一次取全量、可筛选、只读）→ `FilterTable`；
 * - 四个弹窗：用户新增/编辑、重置密码、分配角色（穿梭）、分配组织（穿梭）。
 *
 * 旧客户端 `CheckPower` 只放超管进来（`EmpID == 000000`）；新系统由菜单权限决定页面可见性，
 * 页面里不再判一遍。唯一保留的工号规则是：工号 000000 的账户不能分配组织。
 *
 * 界面桥声明在 `./bridged.ts`；四个弹窗各自注册自己的弹窗桥。
 */
const UserManagePage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {t} = usePageI18n(view);
    const {message, modal} = App.useApp();
    const tableRef = useRef<FilterTableApi | null>(null);
    const activeRowRef = useRef<UserAccount | null>(null);
    const loadedAtRef = useRef<number | undefined>(undefined);

    const [rows, setRows] = useState<UserAccount[]>([]);
    const [loading, setLoading] = useState(false);
    const [activeRow, setActiveRow] = useState<UserAccount | null>(null);

    // ---- 弹窗：改用户（新增/编辑）、重置密码、分配角色、分配组织 ----
    const [editTarget, setEditTarget] = useState<{mode: UserFormMode; record: UserAccount | null} | null>(null);
    const [passwordTarget, setPasswordTarget] = useState<UserAccount | null>(null);
    const [roleTarget, setRoleTarget] = useState<UserAccount | null>(null);
    const [orgTarget, setOrgTarget] = useState<UserAccount | null>(null);

    /** 旧客户端 `UserLoad`：整表取回用户列表（没有分页、没有查询条件） */
    const loadData = useCallback(async () => {
        setLoading(true);
        try {
            const res = await powerApi.userAccounts();
            setRows(res.data ?? []);
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            activeRowRef.current = null;
            setActiveRow(null);
            tableRef.current?.clearSelection();
        } catch (error) {
            setRows([]);
            activeRowRef.current = null;
            setActiveRow(null);
            void message.error(ErrorMessage(error, t('用户列表加载失败')));
        } finally {
            setLoading(false);
        }
    }, [message, t]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    /** 旧客户端 `dataView1_FocusedRowChanged`：记录当前行，命令的 disabled 读它 */
    const handleSelectedChange = useCallback((info: GridTableSelectedRowChangeInfo) => {
        const next = !info.record || info.isSummaryRow ? null : info.record as UserAccount;
        activeRowRef.current = next;
        setActiveRow(next);
    }, []);

    const openDialog = useCallback((kind: UserDialogKind, record: UserAccount | null) => {
        if (kind === 'edit') {
            setEditTarget({mode: record ? 'edit' : 'add', record});
            return;
        }
        if (!record) return;
        if (kind === 'changePassword') setPasswordTarget(record);
        else if (kind === 'roleSet') setRoleTarget(record);
        else setOrgTarget(record);
    }, []);

    const commandContext = useMemo<UserCommandContext>(() => ({
        message,
        modal,
        tableRef,
        activeRow,
        hasSelection: Boolean(activeRow),
        canOrgSet: Boolean(activeRow) && !isSuperUserNo(activeRow?.UserNo),
        reload: loadData,
        openDialog,
    }), [activeRow, loadData, message, modal, openDialog]);
    const commands = useUserCommands(commandContext);

    const bridgeContext = useMemo<UserBridgeContext>(() => ({
        view,
        commands,
        activeRow,
        readTable: () => tableRef.current,
        readActiveRow: () => activeRowRef.current,
        reload: loadData,
        loadedAt: () => loadedAtRef.current,
        loading: () => loading,
    }), [activeRow, commands, loadData, loading, view]);
    const bridge = useMemo(() => createUserBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
            <div style={{flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', marginTop: 10}}>
                <FilterTable
                    ref={tableRef}
                    columns={USER_COLUMNS}
                    records={rows}
                    rowKey="UserID"
                    multiSelect={false}
                    loading={loading}
                    exportName={t('用户管理')}
                    emptyTip={t('没有任何记录')}
                    onSelectedChange={handleSelectedChange}
                />
            </div>
            <UserAccountEditModal
                view={view}
                open={editTarget !== null}
                mode={editTarget?.mode ?? 'add'}
                record={editTarget?.record ?? null}
                onClose={() => setEditTarget(null)}
                onSaved={loadData}
            />
            <ChangePasswordModal
                view={view}
                open={passwordTarget !== null}
                record={passwordTarget}
                onClose={() => setPasswordTarget(null)}
            />
            <UserAccountRoleSetModal
                view={view}
                open={roleTarget !== null}
                userID={toStringOrEmpty(roleTarget?.UserID).trim()}
                userNo={toStringOrEmpty(roleTarget?.UserNo).trim()}
                onClose={() => setRoleTarget(null)}
            />
            <UserAccountOrgSetModal
                view={view}
                open={orgTarget !== null}
                userID={toStringOrEmpty(orgTarget?.UserID).trim()}
                userNo={toStringOrEmpty(orgTarget?.UserNo).trim()}
                onClose={() => setOrgTarget(null)}
            />
        </div>
    );
};

export default UserManagePage;
