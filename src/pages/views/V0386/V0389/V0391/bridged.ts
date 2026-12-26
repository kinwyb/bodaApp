import type {SewProcess, SewProcessQuery} from '@/api';
import type {AppColumnDef, FilterTableApi} from '@/components/grid-table';
import type {UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {formatDate, stableStringify, toStringOrEmpty} from '@/utils';

export type SewProcessBridgeContext = {
    view: string;
    query: SewProcessQuery;
    columns: AppColumnDef[];
    readTable: () => FilterTableApi | null;
    applyQuery: (next: SewProcessQuery) => Promise<void>;
    /** 缝制工艺列表的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
    openDetail: (row: SewProcess) => void;
};

const GUIDE: UIGuide = {
    summary: 'PLM缝制工艺：按创建日期和款号查询缝制工艺单，打开详情编辑工艺路线与缝制 BOM',
    steps: [
        '查询用 query.set：日期格式 YYYY-MM-DD，款号为空表示不限制款号',
        '双击行或执行 detail.open 会新开一个详情页签；详情是独立 View，列表与详情可以同时打开',
        '详情默认只读，先执行 edit 进入编辑态；改完再次执行 edit 保存',
        '详情里的工艺路线用 form.setMany 设置，BOM 用 materials.update / add / remove 修改',
        '工序明细由所选工艺路线带出，在本页只读；工序内容要到「缝制工序」页面维护',
    ],
    terms: {
        CreateStartDate: '创建日期起，格式 YYYY-MM-DD',
        CreateEndDate: '创建日期止，格式 YYYY-MM-DD',
        StyleCode: '款号',
        rowId: '缝制工艺主键 SewProcessID，不是屏幕行号',
    },
    cautions: [
        '列表查询改的是后端查询条件；表格里的筛选只隐藏当前数据',
        '详情里的 BOM 改动先只存在于页面，执行 edit 保存后才入库',
        '缝制图片是浏览器文件上传，需要用户在界面上传，桥不能注入本地文件',
    ],
};

function queryFields(query: SewProcessQuery): UIField[] {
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
        {
            id: 'StyleCode',
            label: '款号',
            type: 'text',
            value: toStringOrEmpty(query.StyleCode),
            hint: '空串表示不按款号限制',
        },
    ];
}

export function createSewProcessBridge(read: () => SewProcessBridgeContext): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: read().columns,
        rowKey: 'SewProcessID',
        readTable: () => read().readTable(),
        keyFields: [
            'CreateTime', 'OrderCode', 'StyleCode', 'ProductName',
            'SewProcessName', 'Color', 'Size', 'Version', 'UpdateTime',
        ],
        columnHints: {
            StyleCode: '款号',
            ProductName: '款式名称',
            SewProcessName: '缝制工艺名称',
            SewProcessID: '缝制工艺主键；行数据里的 rowId 就是它',
        },
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().applyQuery(read().query),
    });

    const setQuery: UIBridgeHandler = async (params) => {
        const ctx = read();
        const next: SewProcessQuery = {...ctx.query};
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

        if (params.StyleCode !== undefined) {
            next.StyleCode = toStringOrEmpty(params.StyleCode).trim();
        }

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
            : '已重新查询缝制工艺';
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
        'query.set': setQuery,
        'detail.open': (params) => {
            const ctx = read();
            const rowId = toStringOrEmpty(params.rowId).trim();
            let row: SewProcess | undefined;
            if (rowId) {
                row = ctx.readTable()?.getRowByKey(rowId)?.record as SewProcess | undefined;
                if (!row) {
                    throw new Error(`表格里没有 rowId=${rowId} 的行，先 data.page 取一次 rowId`);
                }
            } else {
                row = ctx.readTable()?.getActiveRow()?.record as SewProcess | undefined;
                if (!row) throw new Error('还没有选中行：先用 data.select 或直接传 rowId');
            }
            if (!row.SewProcessID) throw new Error('这一行没有 SewProcessID，打不开详情');
            ctx.openDetail(row);
            return `已打开缝制工艺详情：${row.StyleCode || row.SewProcessID}`;
        },
    };

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            const query = queryFields(ctx.query);
            return {
                view: ctx.view,
                title: '生产管理 > 缝制工艺',
                mode: 'list',
                guide: GUIDE,
                actions: [
                    ...tableBridge.actions(),
                    {
                        id: 'detail.open',
                        label: '打开缝制工艺详情（新页签）',
                        group: 'row',
                        params: [{
                            name: 'rowId',
                            type: 'text',
                            hint: '缝制工艺 SewProcessID；不传则打开表格中最后选中的一行',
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
                tables: [tableBridge.data()],
            };
        },
        handlers,
    };
}
