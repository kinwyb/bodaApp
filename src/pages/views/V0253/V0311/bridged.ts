import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import {flattenCommands} from '@/components/commands/flatten';
import type {FilterTableApi} from '@/components/grid-table';
import type {UIAction, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeExecContext, UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {type PlanOrderNodeRow, SEW_GROUPS} from '@/services/planOrderNode';
import {toStringOrEmpty} from '@/utils';
import {COLUMNS} from './columns';

/**
 * 订单计划节点（V0253_V0311）的界面桥。
 *
 * 本文件存在即代表「本页已接桥」；修改日志弹窗有自己的桥
 * （`models/planOrderNodeChangeLogBridge.ts`），打开期间顶掉页面的 actions / tables。
 */
export type PlanOrderNodeBridgeContext = {
    view: string;
    /** 命令条上的命令项：动作表与页面按钮同源 */
    commands: CommandItem[];
    /** 当前激活行（命令 disabled 与快照 selection 都读它） */
    activeRow: PlanOrderNodeRow | null;
    /** 是否处于编辑态（编辑单元格前先执行 edit） */
    editing: boolean;
    /** 是否正在加载 / 重新加载（加载期间表格读不到） */
    loading: boolean;
    /** 取表格实例（`() => tableRef.current`） */
    readTable: () => FilterTableApi | null;
    /** 重放当前条件重新加载列表（等数据落地再 resolve） */
    reload: () => Promise<void>;
    /** 列表数据的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

const GUIDE: UIGuide = {
    summary: '订单计划节点：查看各订单的织造 / 染色 / 缝制节点计划生产日期、周期与工时，编辑节点日期与缝制分组，锁定 / 解锁日期，重新计算节点并查看修改日志',
    steps: [
        '数据行不在快照里：用 data.page 取，rowId 就是 PlanOrderNodeID；要操作某条先 data.select 选中它',
        '改单元格：先执行 edit 进入编辑态，再双击可编辑的单元格改值；单元格提交即自动调保存接口，改完执行 cancelEdit 退出编辑态',
        '删除 / 锁定日期 / 解锁日期 / 重新计算节点 / 修改日志 都作用于最后选中的那一行',
        '锁定日期后 EndDate、KnitStartDate、KnitEndDate、DyeStartDate、DyeEndDate、SewStartDate、SewEndDate 这 7 列不能再改，其他列不受影响',
        '重新计算节点只重算这一单，不会自动刷新列表 —— 要拿新数据再执行 refresh',
    ],
    terms: {
        订单状态: 'OrderStatus=2 显示「下单」，其余显示「预排」',
        日期锁定: 'DaysLock=1 即已锁定（IsLockDate=true）',
        织造总工时: 'colZZZTime = KnitWt × Qty / 3600（h）',
        染色总重量: 'colRSZWeight = DyeWg × Qty / 1000（KG）',
        缝制总工时: 'colFZZTime = SewWt × Qty / 3600（h）',
        辅料到仓期: 'colFLDCDate = SewStartDate - 3 天',
        包装入库期: 'colBZRKDate = EndDate - 1 天',
        节点周期: 'NodeDays = min(KnitDays,7) + min(DyeDays,10) + SewDays',
        订单周期: 'OrderDays = EndDate - StartDate（天）',
        查看预排: '表格右键菜单（仅义乌组织）：OrderStatus=1 打开预订单管理，否则打开已下单列表，并带订单号筛过去',
    },
    cautions: [
        '编辑权限分两种：「编辑」只能改计划结束日期（EndDate），「编辑缝制分组」能改其余可编辑列；两个都没有时没有编辑 / 取消编辑命令',
        '日期锁定后仍可改缝制产线分组、工时、效率、周期等非日期列，只有 7 个日期列被锁',
        '单元格提交即保存，没有单独的保存按钮；保存失败时表格里保留用户刚改的值',
        '删除只弹确认框（分身模式走审批框），未真正执行前不要当成已完成',
        '底部有合计行（数量 / 总工时 / 总重量）；data.page 取到的是显示行，最后一行是合计而不是业务记录',
        '「订单计划节点」页面跳转时可能带 orderCode 参数：进入后会自动按订单号筛选（可在筛选面板清掉）',
    ],
};

async function waitForActiveRow(
    read: () => PlanOrderNodeBridgeContext,
    rowId: string,
): Promise<boolean> {
    const deadline = Date.now() + 800;
    for (; ;) {
        if (toStringOrEmpty(read().activeRow?.PlanOrderNodeID) === rowId) return true;
        if (Date.now() >= deadline) return false;
        await new Promise((resolve) => setTimeout(resolve, 16));
    }
}

function disabledReasonOf(ctx: PlanOrderNodeBridgeContext, item: CommandItem): string | undefined {
    if (!item.disabled) return undefined;
    if (item.key === 'edit') return '已经在编辑态：改完单元格执行 cancelEdit 退出编辑';
    if (item.key === 'cancelEdit') return '当前不在编辑态：先执行 edit 进入编辑';
    if (!ctx.activeRow) return '需要先选中一行：用 data.select 传 rowId（PlanOrderNodeID）';
    if (item.key === 'lockDate') return '当前行已经锁定日期：如需改日期先执行 unlockDate';
    if (item.key === 'unlockDate') return '当前行还没有锁定日期';
    return '当前状态不满足这条命令的前置条件';
}

async function runLeaf(
    read: () => PlanOrderNodeBridgeContext,
    actionId: string,
    params: Record<string, unknown>,
    execCtx?: UIBridgeExecContext,
): Promise<unknown> {
    const ctx = read();
    const latest = flattenCommands(ctx.commands).find((item) => item.key === actionId);
    if (!latest) throw new Error(`命令「${actionId}」当前不存在`);
    if (latest.disabled) {
        throw new Error(
            `「${latest.label}」当前不可用：${disabledReasonOf(ctx, latest) ?? '界面上的前置条件不满足'}`,
        );
    }
    if (execCtx?.approved || latest.waitConfirm) {
        return runCommandItem(latest, {...execCtx, params});
    }
    if (latest.execute) {
        return (await latest.execute(params)) ?? `已执行：${latest.label}`;
    }
    latest.onClick?.();
    return `已执行：${latest.label}`;
}

export function createPlanOrderNodeBridge(read: () => PlanOrderNodeBridgeContext): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: COLUMNS,
        rowKey: 'PlanOrderNodeID',
        readTable: () => (read().loading ? null : read().readTable()),
        unreadableReason: () => (
            read().loading ? '列表正在重新加载，稍等片刻再取数' : '列表还没有挂载'
        ),
        keyFields: [
            'OrderCode',
            'OrderStatusName',
            'StyleCode',
            'ProductName',
            'Qty',
            'StartDate',
            'EndDate',
            'SewGroup',
            'ErrMsg',
            'IsLockDate',
        ],
        columnHints: {
            IsLockDate: '是否已锁定日期（DaysLock=1）；锁定后 7 个日期列不可编辑',
            OrderStatusName: '订单状态：OrderStatus=2 显示「下单」，其余「预排」',
            Qty: '数量',
            SewGroup: `缝制产线分组；可选：${SEW_GROUPS.join(' / ')}`,
            KnitWt: '织造工时（单件，秒）',
            DyeWg: '染色克重（单件，克）',
            SewWt: '缝制工时（单件，秒）',
            colZZZTime: '织造总工时(h) = KnitWt × Qty / 3600（派生列）',
            colRSZWeight: '染色总重量(KG) = DyeWg × Qty / 1000（派生列）',
            colFZZTime: '缝制总工时(h) = SewWt × Qty / 3600（派生列）',
            colFLDCDate: '辅料到仓期 = SewStartDate - 3 天（派生列）',
            colBZRKDate: '包装入库期 = EndDate - 1 天（派生列）',
            OrderDays: '订单周期 = EndDate - StartDate（天，派生列）',
            NodeDays: '节点周期 = min(KnitDays,7) + min(DyeDays,10) + SewDays（派生列）',
            ErrChecked: '是否异常（IsErr=1）',
            ErrMsg: '异常消息',
        },
        waitSelected: (rowId) => waitForActiveRow(read, rowId),
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().reload(),
        refreshBlockedReason: () => (
            read().editing ? '正在编辑单元格，先取消编辑再刷新' : null
        ),
    });

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
    };
    flattenCommands(read().commands).forEach((item) => {
        handlers[item.key] = (params, execCtx) => runLeaf(read, item.key, params, execCtx);
    });

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            const actions: UIAction[] = [
                ...flattenCommands(ctx.commands).map((item) => ({
                    id: item.key,
                    label: item.label,
                    group: 'toolbar' as const,
                    danger: item.danger,
                    waitConfirm: item.waitConfirm,
                    disabled: item.disabled ?? false,
                    disabledReason: disabledReasonOf(ctx, item),
                })),
                ...tableBridge.actions(),
            ];
            return {
                view: ctx.view,
                title: '订单计划节点',
                mode: 'list',
                guide: GUIDE,
                actions,
                tables: [tableBridge.data({active: ctx.activeRow})],
            };
        },
        handlers,
        approval: (actionId, params) => approvalForCommand(
            flattenCommands(read().commands),
            actionId,
            params,
        ),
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
