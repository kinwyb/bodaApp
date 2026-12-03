import type {KnitProcess, KnitProcessQuery} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {runCommandItem} from '@/components/commandItem';
import type {AppColumnDef, FilterTableApi} from '@/components/grid-table';
import type {UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {stableStringify, toStringOrEmpty} from '@/utils';

/**
 * 织造工艺列表的界面桥（`bridged.ts` 同时也是本目录已接桥的标记）。
 *
 * 详情是独立页签、桥单独放 `models/detail/detailBridge.ts`，和打样单同一套约定。
 */
export type KnitProcessBridgeContext = {
    view: string;
    query: KnitProcessQuery;
    commands: CommandItem[];
    activeRow: KnitProcess | null;
    columns: AppColumnDef[];
    readTable: () => FilterTableApi | null;
    applyQuery: (next: KnitProcessQuery) => Promise<void>;
    /** 打样师候选（界面下拉的 label 与 value 都是姓名） */
    dyUsers: string[];
    openDetail: (row: KnitProcess) => void;
    waitSelected: (rowId: string) => Promise<boolean>;
};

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

function flatten(items: CommandItem[]): CommandItem[] {
    return items.flatMap((item) => [item, ...flatten(item.children ?? [])]);
}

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
        readTable: () => read().readTable(),
        keyFields: ['StyleCode', 'ProductName', 'ProgramName', 'KnitProcessName', 'Enable'],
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
        await ctx.applyQuery(next);
        return failures.length > 0
            ? `已重新查询；未应用 ${failures.length} 项：${failures.join('；')}`
            : '已重新查询';
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
        'query.set': setQuery,
        'detail.open': (params) => {
            const ctx = read();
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

    flatten(read().commands).forEach((item) => {
        if (!item.onClick) return;
        handlers[item.key] = (params, execCtx) => {
            const latest = flatten(read().commands).find((command) => command.key === item.key) ?? item;
            return runCommandItem(latest, {...execCtx, params});
        };
    });

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            return {
                view: ctx.view,
                title: '织造工艺',
                mode: 'list',
                guide: GUIDE,
                actions: flatten(ctx.commands).map((item) => ({
                    id: item.key,
                    label: item.label,
                    disabled: item.disabled ?? false,
                })),
                query: queryFields(),
                tables: [tableBridge.data({active: ctx.activeRow})],
            };
        },
        handlers,
        ready: () => Boolean(read().readTable()),
    };
}
