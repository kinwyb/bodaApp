import type {CommandItem} from '@/components/CommandBar';
import {runCommandItem} from '@/components/commandItem';
import {flattenCommands} from '@/components/commands/flatten';
import type {FilterTableApi} from '@/components/grid-table';
import type {UIAction, UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeExecContext, UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {PlanOrderNodeBatchRow} from '@/services/planOrderNode';
import {toStringOrEmpty} from '@/utils';
import {COLUMNS} from './columns';

export type PlanOrderNodeBatchBridgeQuery = {
    orgId: string;
};

export type PlanOrderNodeBatchBridgeContext = {
    view: string;
    query: PlanOrderNodeBatchBridgeQuery;
    orgOptions: Array<{ value: string; label: string }>;
    /** 命令条上的命令项：动作表与页面按钮同源 */
    commands: CommandItem[];
    /** 当前激活行（快照的 selection 用它） */
    activeRow: PlanOrderNodeBatchRow | null;
    /** 是否处于编辑态（桥自动刷新在此状态下会让路） */
    editing: boolean;
    /** 是否正在加载 / 重新加载（加载期间表格读不到） */
    loading: boolean;
    /** 取表格实例（`() => tableRef.current`） */
    readTable: () => FilterTableApi | null;
    /** 修改组织并等新数据真正落到表格后 resolve */
    applyQuery: (next: Partial<PlanOrderNodeBatchBridgeQuery>) => Promise<void>;
    /** 按当前组织重新加载列表 */
    reload: () => Promise<void>;
    /** 列表数据的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

const GUIDE: UIGuide = {
    summary: '订单计划节点(分批)：按组织查看分批后的订单织造/染色/缝制节点计划生产日期与工时，维护织造 / 染色 / 缝制计划起止日期，双击项目号查看订单计划明细',
    steps: [
        '数据行不在快照里：用 data.page 取，rowId 就是 PlanOrderNodeBatchID',
        '改计划日期：先执行 edit 进入编辑态，再双击 6 个 Real* 日期列；单元格提交即自动保存，改完再次执行 edit 退出编辑态',
        '切换组织用 query.set 传 orgId；空串表示全部（只有当组织候选里出现「全部」时才可用）',
        '双击行内「项目号」单元格打开订单计划明细弹窗；弹窗打开期间页面动作会被顶掉',
        '「查看预排」是表格右键菜单（仅义乌组织）：ProjectType=2 打开预订单管理，否则打开已下单列表',
    ],
    terms: {
        订单状态: 'ProjectType=1 正式单，2 预排，其余 下单(无计划单)',
        订单周期: 'OrderDays = EndDate - StartDate + 1（天）',
        缝制总工时: 'colFZTotalHour = SewWt / SewRate * Qty / 3600（h）',
        可编辑日期: 'RealKnitStartDate / RealKnitEndDate / RealDyeStartDate / RealDyeEndDate / RealSewStartDate / RealSewEndDate 六列',
        查看预排: '右键菜单（仅义乌组织）：ProjectType=2 打开预订单管理 V0189_V0279_V0280，否则打开已下单列表 V0189_V0279_V0288',
    },
    cautions: [
        '只有编辑权限（MenuCode 1A8A186D-CF41-4D70-97D7-DA49B32DF5B8）才能看到编辑命令；编辑态下只有 6 个计划日期列可改，其余列只读',
        '计划日期单元格提交即保存，没有单独的保存按钮；保存失败时这 6 个日期会清空并提示失败原因',
        '底部有合计行（剩余数量 / 缝制总工时）；data.page 取到的是显示行，可能包含合计行',
        'ErrMsg 为「计划订单节点数据不存在」的行在加载时已过滤，不出现在表格里',
        '打开页面时如带 orderCode 参数会自动按订单号筛选，可在筛选面板清掉',
    ],
};

function orgCandidatesHint(ctx: PlanOrderNodeBatchBridgeContext): string {
    const candidates = ctx.orgOptions
        .map((option) => `${option.value || '（空）'}=${option.label}`)
        .join('、');
    return `组织 ID；候选：${candidates || '（尚未加载）'}；空串表示全部`;
}

function queryFieldsOf(ctx: PlanOrderNodeBatchBridgeContext): UIField[] {
    return [
        {
            id: 'orgId',
            label: '组织',
            type: 'select',
            value: ctx.query.orgId,
            options: ctx.orgOptions.map((option) => option.value),
            hint: orgCandidatesHint(ctx),
        },
    ];
}

function disabledReasonOf(_ctx: PlanOrderNodeBatchBridgeContext, item: CommandItem): string | undefined {
    if (!item.disabled) return undefined;
    return '当前状态不满足这条命令的前置条件';
}

async function runLeaf(
    read: () => PlanOrderNodeBatchBridgeContext,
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

export function createPlanOrderNodeBatchBridge(
    read: () => PlanOrderNodeBatchBridgeContext,
): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: COLUMNS,
        rowKey: 'PlanOrderNodeBatchID',
        readTable: () => (read().loading ? null : read().readTable()),
        unreadableReason: () => (
            read().loading ? '列表正在重新加载，稍等片刻再取数' : '列表还没有挂载'
        ),
        keyFields: [
            'ProjectCode',
            'OrderCode',
            'ProjectTypeName',
            'StyleCode',
            'ProductName',
            'SewGroup',
            'Qty',
            'EndDate',
            'RealKnitStartDate',
            'RealKnitEndDate',
            'RealDyeStartDate',
            'RealDyeEndDate',
            'RealSewStartDate',
            'RealSewEndDate',
            'ErrMsg',
        ],
        columnHints: {
            ProjectCode: '项目号；双击该列打开订单计划明细弹窗',
            ProjectTypeName: '订单状态：ProjectType=1 正式单，2 预排，其余 下单(无计划单)',
            SewGroup: '缝制产线分组',
            Qty: '剩余数量',
            EndDate: '结束日期',
            RealKnitStartDate: '织造计划开始（可编辑）',
            RealKnitEndDate: '织造计划结束（可编辑）',
            RealDyeStartDate: '染色计划开始（可编辑）',
            RealDyeEndDate: '染色计划结束（可编辑）',
            RealSewStartDate: '缝制计划开始（可编辑）',
            RealSewEndDate: '缝制计划结束（可编辑）',
            colFZTotalHour: '缝制总工时(含效率h) = SewWt / SewRate * Qty / 3600（派生列）',
            OrderDays: '订单周期 = EndDate - StartDate + 1（天，派生列）',
            ErrChecked: '是否异常（IsErr=1）',
            ErrMsg: '异常消息；「计划订单节点数据不存在」的行不会显示',
            UpdateTime: '更新时间',
        },
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().reload(),
        refreshBlockedReason: () => (
            read().editing ? '正在编辑单元格，先退出编辑再刷新' : null
        ),
    });

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
    };
    flattenCommands(read().commands).forEach((item) => {
        handlers[item.key] = (params, execCtx) => runLeaf(read, item.key, params, execCtx);
    });
    handlers['query.set'] = async (params) => {
        const ctx = read();
        if (params.orgId === undefined) {
            throw new Error('没有可设置的参数：只认 orgId');
        }
        const nextOrgId = toStringOrEmpty(params.orgId).trim();
        const isCandidate = ctx.orgOptions.some((option) => option.value === nextOrgId);
        if (nextOrgId !== ctx.query.orgId && !isCandidate) {
            throw new Error(`组织必须是候选之一：${orgCandidatesHint(ctx)}`);
        }
        await ctx.applyQuery({orgId: nextOrgId});
        return `已切换组织并重新加载订单计划节点(分批)`;
    };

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
                {
                    id: 'query.set',
                    label: '设置查询条件',
                    group: 'filter',
                    params: [
                        {
                            name: 'orgId',
                            type: 'text',
                            required: true,
                            options: ctx.orgOptions.map((option) => option.value),
                            hint: orgCandidatesHint(ctx),
                        },
                    ],
                },
            ];
            return {
                view: ctx.view,
                title: '订单计划节点(分批)',
                mode: 'list',
                guide: GUIDE,
                actions,
                query: queryFieldsOf(ctx),
                tables: [tableBridge.data({active: ctx.activeRow})],
            };
        },
        handlers,
    };
}
