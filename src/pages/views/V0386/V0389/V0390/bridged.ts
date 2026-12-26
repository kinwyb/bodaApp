import type {KnitProcess, KnitProcessQuery} from '@/api';
import {type CommandItem} from '@/components/CommandBar';
import type {AppColumnDef, FilterTableApi} from '@/components/grid-table';
import type {UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {stableStringify, toStringOrEmpty} from '@/utils';
import {flattenCommands, flattenCommandsHandler} from "@/components/commands/flatten.ts";

/**
 * 织造工艺列表的界面桥（`bridged.ts` 同时也是本目录已接桥的标记）。
 *
 * 详情是独立页签、桥单独放 `models/detail/detailBridge.ts`，和打样单同一套约定。
 */
export type KnitProcessBridgeContext = {
    view: string;
    query: KnitProcessQuery;
    /** 正在重新查询：表格里还是上一批行，此时不能把行数当成新条件的结果 */
    loading: boolean;
    commands: CommandItem[];
    activeRow: KnitProcess | null;
    columns: AppColumnDef[];
    readTable: () => FilterTableApi | null;
    /** true = 新数据已落到表格；false = 超时、失败或被新查询取代 */
    applyQuery: (next: KnitProcessQuery) => Promise<boolean>;
    /** 打样师候选（界面下拉的 label 与 value 都是姓名） */
    dyUsers: string[];
    openDetail: (row: KnitProcess) => void;
    waitSelected: (rowId: string) => Promise<boolean>;
    /** 织造工艺列表的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

const LOADING_REASON = '织造工艺列表正在重新查询，稍等片刻再取数';

const GUIDE: UIGuide = {
    summary: 'PLM织造工艺：按款号、程序名、物料名称、打样师查询工艺，并同步、启停、删除或打开详情',
    steps: [
        '查询用 query.set：款号 / 程序名 / 物料名称 / 打样师都是文本，打样师必须是界面下拉里有的姓名',
        '「停用」是勾选框：勾上 = 查含停用的工艺（Enable=-1），不勾只看在用',
        '要操作某一条先 data.select 选中，命令作用于**最后点选的那一行**；同步与删除按勾选批量',
        '双击行或 detail.open 会新开一个详情页签，那里能改基本信息、尺寸规格、BOM 并保存',
    ],
    cautions: [
        '删除不可恢复；同步工艺会把工艺推到生产任务',
        '停用不会删除工艺，只是让默认查询不再显示它',
    ],
};

function toBooleanFlag(value: unknown): boolean | null {
    if (typeof value === 'boolean') return value;
    const text = toStringOrEmpty(value).trim().toLowerCase();
    if (!text || text === '0' || text === 'false' || text === '否') return false;
    if (text === '1' || text === 'true' || text === '是') return true;
    return null;
}

export function createKnitProcessBridge(getContext: () => KnitProcessBridgeContext): UIBridgeHost {
    const read = getContext;

    const tableBridge = createTableBridge({
        columns: read().columns,
        rowKey: 'KnitProcessID',
        // 刷新期间旧的行还留在表格里，但已经不是当前条件的结果：读数和取行都先判为不可读
        readTable: () => (read().loading ? null : read().readTable()),
        unreadableReason: () => (read().loading ? LOADING_REASON : '织造工艺列表还没有挂载'),
        keyFields: ['StyleCode', 'ProductName', 'ProgramName', 'KnitProcessName', 'Enable'],
        readLoadedAt: () => read().loadedAt(),
        refresh: async () => {
            const ok = await read().applyQuery(read().query);
            if (!ok) throw new Error('重新查询失败');
        },
        refreshBlockedReason: () => (read().loading ? LOADING_REASON : null),
    });

    const queryFields = (): UIField[] => {
        const query = read().query;
        return [
            {id: 'StyleCode', label: '款号', type: 'text', value: toStringOrEmpty(query.StyleCode)},
            {id: 'ProgramName', label: '程序名', type: 'text', value: toStringOrEmpty(query.ProgramName)},
            {id: 'ProductName', label: '物料名称', type: 'text', value: toStringOrEmpty(query.ProductName)},
            {
                id: 'CreateUser',
                label: '打样师',
                type: 'select',
                value: toStringOrEmpty(query.CreateUser),
                options: read().dyUsers,
            },
            {
                id: 'disabled',
                label: '停用',
                type: 'switch',
                value: query.Enable === -1,
                hint: '勾上 = 查含停用的工艺',
            },
        ];
    };

    const setQuery: UIBridgeHandler = async (params) => {
        const ctx = read();
        const next: KnitProcessQuery = {...ctx.query};
        const failures: string[] = [];
        (['StyleCode', 'ProgramName', 'ProductName'] as const).forEach((key) => {
            if (params[key] === undefined) return;
            next[key] = toStringOrEmpty(params[key]).trim();
        });
        if (params.CreateUser !== undefined) {
            const raw = toStringOrEmpty(params.CreateUser).trim();
            if (raw && !ctx.dyUsers.includes(raw)) {
                failures.push(`「打样师」= ${raw} 不在候选里，可选：${ctx.dyUsers.join('、')}`);
            } else {
                next.CreateUser = raw;
            }
        }
        if (params.disabled !== undefined) {
            const flag = toBooleanFlag(params.disabled);
            if (flag === null) failures.push('「停用」只能是 true / false');
            else next.Enable = flag ? -1 : 1;
        }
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
            let row: KnitProcess | undefined;
            if (rowId) {
                row = ctx.readTable()?.getRowByKey(rowId)?.record as KnitProcess | undefined;
                if (!row) throw new Error(`表格里没有 rowId=${rowId} 的行，先 data.page 取一次`);
            } else {
                row = ctx.activeRow ?? undefined;
            }
            if (!row) throw new Error('还没有选中行：先 data.select，或直接传 rowId');
            if (!row.KnitProcessID) throw new Error('这一行没有 KnitProcessID，打不开详情');
            ctx.openDetail(row);
            return `已打开织造工艺详情（新页签）：${row.StyleCode || row.KnitProcessID}`;
        },
    };

    flattenCommandsHandler(read().commands, handlers);

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            const query = queryFields();
            return {
                view: ctx.view,
                title: '织造工艺',
                mode: 'list',
                guide: GUIDE,
                actions: [
                    ...flattenCommands(ctx.commands).map((item) => ({
                        id: item.key,
                        label: item.label,
                        group: 'toolbar' as const,
                        danger: item.danger,
                        waitConfirm: item.waitConfirm,
                        disabled: item.disabled ?? false,
                    })),
                    ...tableBridge.actions(),
                    {
                        id: 'query.set',
                        label: '设置查询条件并重新查询',
                        group: 'filter' as const,
                        params: query.map((field) => ({
                            name: field.id,
                            type: field.type,
                            hint: field.hint ?? field.label,
                        })),
                    },
                    {
                        id: 'detail.open',
                        label: '打开织造工艺详情（新页签）',
                        group: 'row' as const,
                        params: [{
                            name: 'rowId',
                            type: 'text' as const,
                            hint: '工艺 KnitProcessID；不传则打开当前选中行',
                        }],
                    },
                ],
                query,
                tables: [tableBridge.data({
                    active: ctx.activeRow,
                    unreadableReason: ctx.loading ? LOADING_REASON : null,
                })],
            };
        },
        handlers,
        ready: () => Boolean(read().readTable()),
    };
}
