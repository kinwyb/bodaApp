import type {DesignCostList, QuotationMode, QuotationQuery} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand} from '@/components/commandItem';
import {flattenCommands, flattenCommandsHandler} from '@/components/commands/flatten';
import type {AppColumnDef, FilterTableApi} from '@/components/grid-table';
import type {UIAction, UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import {createTableBridge, type UIBridgeHandler, type UIBridgeHost} from '@/pages/agent/ui-bridge';
import {stableStringify, toStringOrEmpty} from '@/utils';

/**
 * 报价列表的界面桥（销售 / 财务共用，靠 `mode` 区分文案与能力）。
 *
 * 详情是独立页签，桥单独放 `detail/detailBridge.ts`，和 V0390 织造工艺同一套约定。
 */
export type QuotationListBridgeContext = {
    view: string;
    mode: QuotationMode;
    query: QuotationQuery;
    /** 正在重新查询：表格里还是上一批行，此时不能把行数当成新条件的结果 */
    loading: boolean;
    commands: CommandItem[];
    activeRow: DesignCostList | null;
    columns: AppColumnDef[];
    readTable: () => FilterTableApi | null;
    /** true = 新数据已落到表格；false = 超时或被新查询取代 */
    applyQuery: (next: QuotationQuery) => Promise<boolean>;
    openDetail: (row: DesignCostList) => void;
    openCreate: (kind: 'custom' | 'copy') => void;
    /** 报价列表的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

const LOADING_REASON = '报价列表正在重新查询，稍等片刻再取数';

function toBooleanFlag(value: unknown): boolean | null {
    if (typeof value === 'boolean') return value;
    const text = toStringOrEmpty(value).trim().toLowerCase();
    if (!text) return null;
    if (text === '1' || text === 'true' || text === '是') return true;
    if (text === '0' || text === 'false' || text === '否') return false;
    return null;
}

/** 选中是页面 state：等 activeRow 真正落地再回执，否则下一步 copy / detail.open 可能被拒 */
async function waitSelected(read: () => QuotationListBridgeContext, rowId: string): Promise<boolean> {
    const deadline = Date.now() + 800;
    for (;;) {
        if (String(read().activeRow?.CostID ?? '') === rowId) return true;
        if (Date.now() >= deadline) return false;
        await new Promise((resolve) => setTimeout(resolve, 16));
    }
}

/**
 * @param guide 本页的桥说明（由各页面的 `bridged.ts` 给：销售有自制/复制，财务没有）
 */
export function createQuotationListBridge(
    getContext: () => QuotationListBridgeContext,
    guide: UIGuide,
): UIBridgeHost {
    const read = getContext;

    const tableBridge = createTableBridge({
        columns: read().columns,
        rowKey: 'CostID',
        // 刷新期间旧的行还留在表格里，但已经不是当前条件的结果：读数和取行都先判为不可读
        readTable: () => (read().loading ? null : read().readTable()),
        unreadableReason: () => (read().loading ? LOADING_REASON : '报价列表还没有挂载'),
        keyFields: ['StyleCode', 'ProductName', 'OrderCode', 'CheckUser', 'DesignStyleID'],
        waitSelected: (rowId) => waitSelected(read, rowId),
        readLoadedAt: () => read().loadedAt(),
        refresh: async () => {
            const ok = await read().applyQuery(read().query);
            if (!ok) throw new Error('重新查询报价列表失败');
        },
        refreshBlockedReason: () => (read().loading ? LOADING_REASON : null),
    });

    const queryFields = (): UIField[] => {
        const query = read().query;
        const fields: UIField[] = [
            {id: 'CreateStartDate', label: '创建开始日期', type: 'text', value: toStringOrEmpty(query.CreateStartDate)},
            {id: 'CreateEndDate', label: '创建结束日期', type: 'text', value: toStringOrEmpty(query.CreateEndDate)},
            {id: 'StyleCode', label: '款号', type: 'text', value: toStringOrEmpty(query.StyleCode)},
            {id: 'OrderCode', label: '订单号', type: 'text', value: toStringOrEmpty(query.OrderCode)},
        ];
        if (read().mode === 'sale') {
            fields.push(
                {id: 'IsCheck', label: '提交', type: 'text', value: toStringOrEmpty(query.IsCheck), hint: 'true=已提交，false=未提交，空=全部'},
                {id: 'IsAudit', label: '审核', type: 'text', value: toStringOrEmpty(query.IsAudit), hint: 'true=已审核，false=未审核，空=全部'},
            );
        }
        return fields;
    };

    const setQuery: UIBridgeHandler = async (params) => {
        const ctx = read();
        const next: QuotationQuery = {...ctx.query};
        const failures: string[] = [];
        (['StyleCode', 'OrderCode', 'CreateStartDate', 'CreateEndDate'] as const).forEach((key) => {
            if (params[key] !== undefined) next[key] = toStringOrEmpty(params[key]).trim();
        });
        (['IsCheck', 'IsAudit'] as const).forEach((key) => {
            if (params[key] === undefined) return;
            if (ctx.mode !== 'sale') {
                failures.push(`财务报价没有「${key}」筛选`);
                return;
            }
            const flag = toBooleanFlag(params[key]);
            if (flag === null) failures.push(`「${key}」只能是 true / false`);
            else next[key] = flag ? 'true' : 'false';
        });
        if (stableStringify(next) === stableStringify(ctx.query)) {
            return failures.length > 0 ? `查询条件没有生效：${failures.join('；')}` : '查询条件没有变化';
        }
        const landed = await ctx.applyQuery(next);
        // 等查询落地后再从表格读行数：这时才是新条件的真实结果，而不是上一批缓存行
        const rowCount = ctx.readTable()?.getDisplayInfo().rowCount ?? 0;
        const receipt = landed
            ? `已重新查询，当前共 ${rowCount} 条`
            : '已发起重新查询，但数据还没落到表格（超时、请求失败或被下一次查询取代），稍后再取数';
        return failures.length > 0
            ? `${receipt}；未应用 ${failures.length} 项：${failures.join('；')}`
            : receipt;
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
        'query.set': setQuery,
        'detail.open': (params) => {
            const ctx = read();
            if (ctx.loading) throw new Error(LOADING_REASON);
            const rowId = toStringOrEmpty(params.rowId).trim();
            let row: DesignCostList | undefined;
            if (rowId) {
                row = ctx.readTable()?.getRowByKey(rowId)?.record as DesignCostList | undefined;
                if (!row) throw new Error(`表格里没有 rowId=${rowId} 的行，先 data.page 取一次`);
            } else {
                row = ctx.activeRow ?? undefined;
            }
            if (!row) throw new Error('还没有选中行：先 data.select，或直接传 rowId');
            if (!row.CostID) throw new Error('这一行没有报价单 ID，打不开详情');
            ctx.openDetail(row);
            return `已打开报价详情（新页签）：${row.StyleCode || row.CostID}`;
        },
        'create.open': (params) => {
            const ctx = read();
            if (ctx.mode !== 'sale') throw new Error('财务报价没有新建入口（由销售报价生成）');
            const kind = toStringOrEmpty(params.kind).trim();
            if (kind !== 'custom' && kind !== 'copy') throw new Error('kind 只能是 custom（自制）或 copy（复制）');
            if (kind === 'copy' && !ctx.activeRow) throw new Error('复制报价要先选中来源单');
            ctx.openCreate(kind);
            return kind === 'copy' ? '已打开复制报价弹窗，填完点保存' : '已打开自制报价弹窗，填完点保存';
        },
    };

    flattenCommandsHandler(read().commands, handlers);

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
                })),
                // 表格命令（data.page / data.row / data.select / data.filter*）必须出现在动作目录里，
                // 否则桥只注册了 handlers，模型调不到（执行前会先在 actions 里找命令）
                ...tableBridge.actions(),
                {
                    id: 'query.set',
                    label: '设置查询条件并重新查询',
                    group: 'filter',
                    params: queryFields().map((field) => ({
                        name: field.id,
                        type: field.type,
                        hint: field.hint ?? field.label,
                    })),
                },
                {
                    id: 'detail.open',
                    label: '打开报价详情（新页签）',
                    group: 'row',
                    effect: 'state',
                    params: [
                        {
                            name: 'rowId',
                            type: 'text',
                            hint: '行的 rowId（CostID）；不传就用当前选中行。行数据先用 data.page 取',
                        },
                    ],
                },
            ];
            if (ctx.mode === 'sale') {
                actions.push({
                    id: 'create.open',
                    label: '新建报价（自制 / 复制）',
                    group: 'toolbar',
                    params: [
                        {
                            name: 'kind',
                            type: 'select',
                            required: true,
                            options: ['custom', 'copy'],
                            hint: 'custom=自制空白单；copy=复制当前选中单（需先 data.select）',
                        },
                    ],
                });
            }
            return {
                view: ctx.view,
                title: ctx.mode === 'sale' ? '销售报价' : '财务报价',
                mode: 'list',
                guide,
                actions,
                query: queryFields(),
                tables: [tableBridge.data({
                    active: ctx.activeRow,
                    unreadableReason: ctx.loading ? LOADING_REASON : null,
                })],
            };
        },
        handlers,
        approval: (actionId, params) => approvalForCommand(flattenCommands(read().commands), actionId, params),
        ready: () => Boolean(read().readTable()),
    };
}
