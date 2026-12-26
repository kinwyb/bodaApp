import type {CommandItem} from '@/components/CommandBar';
import {runCommandItem} from '@/components/commandItem';
import type {AppColumnDef} from '@/components/grid-table';
import type {TableReadApi, UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import type {UIAction, UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';

export type CapacityBridgeQuery = {
    orgId: string;
    workPlace: string;
    orderCode: string;
};

export type CapacityBridgeContext = {
    view: string;
    title: string;
    query: CapacityBridgeQuery;
    queryFields: UIField[];
    queryParams: NonNullable<UIAction['params']>;
    columns: AppColumnDef[];
    commands: CommandItem[];
    readTable: () => TableReadApi | null;
    applyQuery: (next: Partial<CapacityBridgeQuery>) => Promise<void>;
    guide: UIGuide;
    /** 产能负荷数据的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

export function createCapacityBridge(read: () => CapacityBridgeContext): UIBridgeHost {
    const table = createTableBridge({
        name: 'capacity',
        columns: read().columns,
        rowKey: '_rowKey',
        readTable: () => read().readTable(),
        keyFields: ['WeekName', 'WeekStartDate', 'WeekEndDate', 'ErrY', 'ErrZ'],
        columnHints: {
            WeekName: '周；产能中途变化时会在周行前插一行「实际产能」',
            WeekStartDate: '周一',
            WeekEndDate: '周日',
            ErrY: '预排异常负荷（累计工时）',
            ErrZ: '正式异常负荷（累计工时）',
        },
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().applyQuery({}),
    });

    const snapshot = (): UISnapshotData => {
        const ctx = read();
        const actions: UIAction[] = [
            ...ctx.commands.map((item) => ({
                id: item.key,
                label: item.label,
                group: 'toolbar' as const,
                danger: item.danger,
                disabled: item.disabled,
            })),
            ...table.actions(),
            {
                id: 'query.set',
                label: '设置查询条件',
                group: 'filter',
                params: ctx.queryParams,
            },
        ];
        return {
            view: ctx.view,
            title: ctx.title,
            mode: 'list',
            guide: ctx.guide,
            actions,
            query: ctx.queryFields,
            tables: [table.data()],
        };
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...table.handlers,
        'query.set': async (params) => {
            const ctx = read();
            const patch: Partial<CapacityBridgeQuery> = {};
            if (params.orgId !== undefined) patch.orgId = String(params.orgId).trim();
            if (params.workPlace !== undefined) patch.workPlace = String(params.workPlace).trim();
            if (params.orderCode !== undefined) patch.orderCode = String(params.orderCode).trim();
            if (Object.keys(patch).length === 0) {
                throw new Error('没有可设置的参数：只认 orgId / workPlace / orderCode');
            }
            await ctx.applyQuery(patch);
            return '查询条件已更新，负荷数据已重新加载';
        },
    };

    read().commands.forEach((item) => {
        handlers[item.key] = (params, execCtx) => {
            const latest = read().commands.find((command) => command.key === item.key) ?? item;
            return runCommandItem(latest, {...execCtx, params});
        };
    });

    return {snapshot, handlers};
}
