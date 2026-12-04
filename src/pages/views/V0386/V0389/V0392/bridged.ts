import type {SewProcessWork, SewProcessWorkQuery} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import {flattenCommands} from '@/components/commands/flatten';
import type {AppColumnDef, FilterTableApi} from '@/components/grid-table';
import type {UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeExecContext, UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {formatDate, stableStringify, toStringOrEmpty} from '@/utils';

export type SewProcessWorkBridgeContext = {
    view: string;
    query: SewProcessWorkQuery;
    columns: AppColumnDef[];
    commands: CommandItem[];
    activeRow: SewProcessWork | null;
    editRowID: string;
    readTable: () => FilterTableApi | null;
    applyQuery: (next: SewProcessWorkQuery) => Promise<void>;
    openDetail: (row: SewProcessWork, copy?: boolean) => void;
    waitSelected: (rowId: string) => Promise<boolean>;
    setInlineValues: (rowId: string, values: Partial<SewProcessWork>) => void;
};

const GUIDE: UIGuide = {
    summary: 'PLM缝制工序：查询缝制工序路线，行内修改工时工价，完成工序 / 工价，删除或打开工序详情',
    steps: [
        '查询用 query.set：日期格式 YYYY-MM-DD，款号 / 工序名称 / 工艺名称都是文本条件',
        '操作某一条先 data.select 选中；命令作用于最后点选的那一行',
        '行内改工时 / 工价：先执行 edit 进入编辑态，再用 inline.setMany 写 TotalGs / TotalGj，最后执行 saveEdit 保存',
        'completeCost 保存完成工价；completeCost.undo 是它的下拉反向操作；completeStep 标记工序完成',
        '复制会按当前行新开一个“工序（复制）”详情页签；detail.open 是普通详情',
        'delete 会走确认 / 分身审批，删除后不可恢复',
    ],
    terms: {
        TotalGs: '工时，数字',
        TotalGj: '工价，数字',
        WorkComplete: '是否工序完成',
        CostComplete: '是否完成工价',
        rowId: '缝制工序主键 SewProcessWorkID，不是屏幕行号',
    },
    cautions: [
        '已完成的工价不能重复完成；工序未完成时不能保存完成工价',
        '换行时上一行若有未保存改动，页面会先提交上一行',
        '复制编码只写系统剪贴板，不修改业务数据',
    ],
};

function queryFields(query: SewProcessWorkQuery): UIField[] {
    return [
        {
            id: 'CreateStartDate',
            label: '创建日期起',
            type: 'date',
            value: toStringOrEmpty(query.CreateStartDate),
            hint: '格式 YYYY-MM-DD；空串表示不限起始日期',
        },
        {
            id: 'CreateEndDate',
            label: '创建日期止',
            type: 'date',
            value: toStringOrEmpty(query.CreateEndDate),
            hint: '格式 YYYY-MM-DD；空串表示不限结束日期',
        },
        {id: 'StyleCode', label: '款号', type: 'text', value: toStringOrEmpty(query.StyleCode)},
        {id: 'WorkName', label: '工序名称', type: 'text', value: toStringOrEmpty(query.WorkName)},
        {
            id: 'SewProcessWorkName',
            label: '工艺名称',
            type: 'text',
            value: toStringOrEmpty(query.SewProcessWorkName),
        },
    ];
}

function disabledReasonOf(ctx: SewProcessWorkBridgeContext, item: CommandItem): string | undefined {
    if (!item.disabled) return undefined;
    if (ctx.activeRow) return '当前行的状态不满足这条命令的前置条件，执行时页面会给出具体原因';
    if (item.key === 'copy') return '需要先选中一行：用 data.select 传 rowId';
    if (item.key === 'edit') return '需要先选中一行：用 data.select 传 rowId';
    if (item.key === 'completeCost') return '需要先选中一行：用 data.select 传 rowId';
    if (item.key === 'completeStep') return '需要先选中一行：用 data.select 传 rowId';
    if (item.key === 'copyCode') return '需要先选中一行：用 data.select 传 rowId';
    if (item.key === 'delete') return '需要先选中一行：用 data.select 传 rowId';
    return '需要先满足界面上的前置条件';
}

function parseValues(input: unknown): Record<string, unknown> | null {
    let source = input;
    if (typeof source === 'string') {
        try {
            source = JSON.parse(source) as unknown;
        } catch {
            return null;
        }
    }
    if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
    return source as Record<string, unknown>;
}

async function runLeaf(
    commands: CommandItem[],
    actionId: string,
    params: Record<string, unknown>,
    execCtx?: UIBridgeExecContext,
): Promise<unknown> {
    const latest = flattenCommands(commands).find((item) => item.key === actionId);
    if (!latest) throw new Error(`命令「${actionId}」当前不存在`);
    if (latest.disabled) throw new Error(`「${latest.label}」当前不可用`);
    if (execCtx?.approved || latest.waitConfirm) {
        return runCommandItem(latest, {...execCtx, params});
    }
    if (latest.execute) {
        return await latest.execute(params) ?? `已执行：${latest.label}`;
    }
    latest.onClick?.();
    return `已执行：${latest.label}`;
}

export function createSewProcessWorkBridge(
    read: () => SewProcessWorkBridgeContext,
): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: read().columns,
        rowKey: 'SewProcessWorkID',
        readTable: () => read().readTable(),
        waitSelected: (rowId) => read().waitSelected(rowId),
        keyFields: [
            'CreateTime', 'OrderCode', 'StyleCode', 'WorkComplete', 'CostComplete',
            'TotalGs', 'TotalGj', 'ProductName', 'SewProcessWorkName',
            'SewProcessWorkID',
        ],
        columnHints: {
            WorkComplete: '是否工序完成',
            CostComplete: '是否完成工价',
            TotalGs: '工时，数字',
            TotalGj: '工价，数字',
            SewProcessWorkID: '缝制工序主键；data.page 的 rowId 就是它',
        },
    });

    const setQuery: UIBridgeHandler = async (params) => {
        const ctx = read();
        const next: SewProcessWorkQuery = {...ctx.query};
        const failures: string[] = [];

        (['CreateStartDate', 'CreateEndDate'] as const).forEach((key) => {
            if (params[key] === undefined) return;
            const raw = toStringOrEmpty(params[key]).trim();
            if (!raw) {
                next[key] = '';
                return;
            }
            const date = formatDate(raw);
            if (!date) {
                failures.push(`「${key}」= ${raw}：不是日期，格式要 YYYY-MM-DD`);
                return;
            }
            next[key] = date;
        });

        (['StyleCode', 'WorkName', 'SewProcessWorkName'] as const).forEach((key) => {
            if (params[key] !== undefined) next[key] = toStringOrEmpty(params[key]).trim();
        });

        if (next.CreateStartDate && next.CreateEndDate && next.CreateStartDate > next.CreateEndDate) {
            failures.push('创建日期起点晚于结束日期');
        }
        if (stableStringify(next) === stableStringify(ctx.query)) {
            return failures.length > 0
                ? `查询条件没有生效：${failures.join('；')}`
                : '查询条件没有变化';
        }

        await ctx.applyQuery(next);
        return failures.length > 0
            ? `已重新查询，未应用：${failures.join('；')}`
            : '已重新查询缝制工序';
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
        'query.set': setQuery,
        'detail.open': (params) => {
            const ctx = read();
            const rowId = toStringOrEmpty(params.rowId).trim();
            let row: SewProcessWork | undefined;
            if (rowId) {
                row = ctx.readTable()?.getRowByKey(rowId)?.record as SewProcessWork | undefined;
                if (!row) throw new Error(`表格里没有 rowId=${rowId} 的行，先 data.page 取一次 rowId`);
            } else {
                row = ctx.activeRow ?? undefined;
                if (!row) throw new Error('还没有选中行：先用 data.select 或直接传 rowId');
            }
            if (!row.SewProcessWorkID) throw new Error('这一行没有 SewProcessWorkID，打不开详情');
            ctx.openDetail(row);
            return `已打开缝制工序详情：${row.StyleCode || row.SewProcessWorkID}`;
        },
        'inline.setMany': (params) => {
            const ctx = read();
            if (!ctx.editRowID) throw new Error('先执行 edit 进入行内编辑态');
            const rowId = toStringOrEmpty(params.rowId).trim();
            if (!rowId) throw new Error('需要 rowId：取 data.page 的 rowId');
            if (rowId !== ctx.editRowID) {
                throw new Error(`当前正在编辑 rowId=${ctx.editRowID}；先 data.select 该行再 edit，或改传这一行的 rowId`);
            }
            const values = parseValues(params.values);
            if (!values) throw new Error('需要 values：{"TotalGs":1.2,"TotalGj":3.4}');
            const patch: Partial<SewProcessWork> = {};
            const unknown: string[] = [];
            Object.entries(values).forEach(([field, raw]) => {
                if (field !== 'TotalGs' && field !== 'TotalGj') {
                    unknown.push(field);
                    return;
                }
                const text = toStringOrEmpty(raw).trim();
                if (!text) {
                    patch[field] = null;
                    return;
                }
                const number = Number(text);
                if (!Number.isFinite(number)) throw new Error(`「${field}」不是数字：${text}`);
                patch[field] = number;
            });
            if (unknown.length > 0) {
                throw new Error(`行内编辑只能改 TotalGs / TotalGj；不认识：${unknown.join('、')}`);
            }
            if (Object.keys(patch).length === 0) throw new Error('values 是空的，没有要改的格子');
            ctx.setInlineValues(rowId, patch);
            return `已改 rowId=${rowId} 的 ${Object.keys(patch).join(' / ')}；执行 saveEdit 保存`;
        },
    };

    flattenCommands(read().commands).forEach((item) => {
        handlers[item.key] = (params, execCtx) => runLeaf(read().commands, item.key, params, execCtx);
    });

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            const query = queryFields(ctx.query);
            return {
                view: ctx.view,
                title: '生产管理 > 缝制工序',
                mode: 'list',
                guide: GUIDE,
                actions: [
                    ...flattenCommands(ctx.commands).map((item) => ({
                        id: item.key,
                        label: item.label,
                        group: 'toolbar' as const,
                        danger: item.danger,
                        waitConfirm: item.waitConfirm,
                        params: item.params,
                        disabled: item.disabled,
                        disabledReason: disabledReasonOf(ctx, item),
                    })),
                    {
                        id: 'inline.setMany',
                        label: '设置行内工时 / 工价',
                        group: 'form',
                        effect: 'state',
                        disabled: !ctx.editRowID,
                        disabledReason: ctx.editRowID
                            ? undefined
                            : '先 data.select 选中一行，再执行 edit 进入行内编辑态',
                        params: [
                            {name: 'rowId', type: 'text', required: true, hint: '正在编辑的行 rowId'},
                            {
                                name: 'values',
                                type: 'object',
                                required: true,
                                hint: '{"TotalGs":数字,"TotalGj":数字}；可只给一个',
                            },
                        ],
                    },
                    ...tableBridge.actions(),
                    {
                        id: 'detail.open',
                        label: '打开缝制工序详情（新页签）',
                        group: 'row',
                        params: [{
                            name: 'rowId',
                            type: 'text',
                            hint: 'SewProcessWorkID；不传则打开最后选中的一行',
                        }],
                    },
                    {
                        id: 'query.set',
                        label: '设置查询条件',
                        group: 'filter',
                        params: query.map((field) => ({
                            name: field.id,
                            type: field.type,
                            hint: field.hint ?? field.label,
                        })),
                    },
                ],
                query,
                tables: [tableBridge.data({active: ctx.activeRow})],
            };
        },
        handlers,
        approval: (actionId, params) => approvalForCommand(
            flattenCommands(read().commands),
            actionId,
            params,
        ),
    };
}
