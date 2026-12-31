import type {UserAccount} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import type {FilterTableApi} from '@/components/grid-table';
import type {UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import {createTableBridge, type UIBridgeHandler, type UIBridgeHost} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import {USER_COLUMN_HINTS, USER_COLUMNS, USER_KEY_FIELDS} from './columns';

/**
 * V0017_V0037（系统设置 > 用户）的界面桥声明。
 *
 * **这个文件存在本身就是「本页接入了界面桥」的标记**：工作台的导航清单靠它判定。
 * 页面只有一张用户表（FilterTable），所以表格的列目录 / 取数 / 选中 / 筛选全部交给
 * `createTableBridge`；这里只补命令条与选中行（命令的 disabled 读它）。
 * 四个弹窗（改用户 / 重置密码 / 分配角色 / 分配组织）各自注册弹窗桥，打开期间顶掉这一层。
 */

/** 页面交给桥的东西：只有状态与能力，没有桥的结构 */
export type UserBridgeContext = {
    view: string;
    /** 命令条上的命令项：动作表与页面按钮同源 */
    commands: CommandItem[];
    /** 当前激活行（命令 disabled 与快照的 active 都读它） */
    activeRow: UserAccount | null;
    /** 取表格实例（`() => tableRef.current`） */
    readTable: () => FilterTableApi | null;
    /**
     * 读「当前激活行」的最新值（页面用 ref 实现，不是读 ctx 里的 activeRow）。
     *
     * 命令 handler 在 `await` 中途要知道选中到底落地没有，那时它手上的 ctx 是启动时的闭包。
     */
    readActiveRow: () => UserAccount | null;
    /** 重新取用户列表（命令条「刷新」走的同一个入口） */
    reload: () => Promise<void>;
    /** 用户列表数据的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
    /** 列表是否正在加载（refresh 期间不让桥再自动刷一次） */
    loading: () => boolean;
};

const GUIDE: UIGuide = {
    summary: '用户管理：维护登录用户账户（用户账户 / 姓名 / 所属部门 / 禁止登入 / 登入后修改密码），可重置密码、分配角色、分配组织；仅超级管理员使用',
    steps: [
        '数据行不在快照里：用 data.page 按屏幕行号取行、data.row 取整行（rowId = UserID）',
        '改 / 删 / 重置密码 / 分配角色 / 分配组织都先 data.select 选中一行，命令作用于选中的那一行',
        '新增用户：执行 add 打开「用户新增」弹窗，填 UserNo / Username / Department（三项必填）与两个勾选位，再 form.submit',
        '编辑用户：选中一行后执行 edit，弹窗带出该用户资料，改完 form.submit',
        '重置密码：选中一行后执行 resetPassword，弹窗里用 NewPassword 写新密码（默认 Abc123）后 form.submit',
        '分配角色 / 分配组织：选中一行后执行 roleSet / orgSet，弹窗是左右两栏的穿梭列表，改动立即生效（没有保存按钮）',
        '删除：先选中一行再执行 delete，它只弹确认框，真实结果看 action.outcome 事件',
        '刷新：执行 refresh 重新取用户列表（本页没有查询条，筛选用表格的 data.filter）',
    ],
    terms: {
        用户账户: 'UserNo（登录账号）；工号 000000 是超级管理员，不能分配组织',
        用户姓名: 'Username',
        所属部门: 'Department（部门名称），配套 DepartmentID / DepartmentNo 是主键与编码',
        密码修改时间: 'PasswordChagneTime（后端字段名拼写就是 Chagne，不是 Change）',
        禁止登入: 'StopSign：true 表示该账户被禁止登录',
        登入后修改密码: 'AfterLoginChangePassword：true 表示下次登入会被要求改密码',
    },
    cautions: [
        '删除用户不可恢复',
        '工号 000000 的超级管理员不能分配组织：选中它时 orgSet 处于禁用状态',
        '用户列表整表取回，data.filter 只是表格的前端过滤；要拿最新数据用 refresh',
        '弹窗打开后快照会切到表单那一层（字段与操作顺序看弹窗自己的 guide）',
    ],
};

/**
 * 等页面把选中态落回 state。
 *
 * `data.select` 只把选中写进表格实例，页面的 `activeRow` 是表格回调驱动的 React state，
 * 要到下一次渲染才更新。命令 handler 手里的 ctx 是启动时的闭包，所以这里走 `readActiveRow()`。
 */
async function waitForActiveRow(
    readActiveRow: () => UserAccount | null,
    rowId: string,
    timeoutMs = 800,
): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (toStringOrEmpty(readActiveRow()?.UserID) === rowId) return true;
        await new Promise((resolve) => setTimeout(resolve, 16));
    }
    return false;
}

function commandDisabledReason(item: CommandItem, ctx: UserBridgeContext): string | undefined {
    if (!item.disabled) return undefined;
    if (item.key === 'orgSet') {
        return ctx.activeRow
            ? '超级管理员（工号 000000）不能分配组织，换一行再试'
            : '先用 data.select 选中要分配组织的用户';
    }
    if (item.key === 'edit' || item.key === 'delete' || item.key === 'resetPassword' || item.key === 'roleSet') {
        return '先用 data.select 选中要操作的用户';
    }
    return '当前状态下不可用';
}

export function createUserBridge(read: () => UserBridgeContext): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: USER_COLUMNS,
        rowKey: 'UserID',
        readTable: () => read().readTable(),
        keyFields: USER_KEY_FIELDS,
        columnHints: USER_COLUMN_HINTS,
        // 命令条的 disabled 读 activeRow（React state），选中后要等它落地再回执
        waitSelected: (rowId) => waitForActiveRow(() => read().readActiveRow(), rowId),
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().reload(),
        refreshBlockedReason: () => (read().loading() ? '用户列表正在加载，稍候再刷新' : null),
    });

    const handlers: Record<string, UIBridgeHandler> = {...tableBridge.handlers};

    /*
     * 命令条上的每个按钮直接用它自己的 onClick，不另写一份实现。
     * 命令项随选中行重新生成，闭包里存着的那份可能过期，执行时按 key 重新取。
     */
    read().commands.forEach((item) => {
        if (!item.onClick) return;
        handlers[item.key] = (params, execCtx) => {
            const latest = read().commands.find((command) => command.key === item.key) ?? item;
            return runCommandItem(latest, {...execCtx, params});
        };
    });

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            return {
                view: ctx.view,
                title: '系统设置 > 用户',
                mode: 'list',
                guide: GUIDE,
                actions: [
                    ...ctx.commands.map((item) => ({
                        id: item.key,
                        label: item.label,
                        group: 'toolbar' as const,
                        danger: item.danger,
                        waitConfirm: item.waitConfirm,
                        disabled: item.disabled,
                        disabledReason: commandDisabledReason(item, ctx),
                    })),
                    ...tableBridge.actions(),
                ],
                tables: [tableBridge.data({active: ctx.activeRow})],
            };
        },
        handlers,
        approval: (actionId, params) => approvalForCommand(read().commands, actionId, params),
        events: [
            {
                id: 'action.outcome',
                label: '需要确认的命令结果',
                delivery: 'immediate',
                waitConfirmFor: ['delete'],
                mergeBy: ['actionId'],
                payload: [
                    {name: 'actionId', type: 'text', required: true},
                    {name: 'outcome', type: 'text', required: true},
                ],
                hint: '只在 agent 发起 delete 后，用户最终确认或取消时立即上报',
            },
        ],
    };
}
