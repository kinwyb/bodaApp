import type {Part} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand} from '@/components/commandItem';
import {flattenCommands, flattenCommandsHandler} from '@/components/commands/flatten.ts';
import type {AppColumnDef, FilterTableApi} from '@/components/grid-table';
import type {UIAction, UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {stableStringify, toStringOrEmpty} from '@/utils';
import type {PartQuery} from './types';

/**
 * 部位档案列表的界面桥。
 *
 * 本文件存在即代表「本页已接桥」：没有它的页面在 agent 侧是隐身的
 * （导航清单只列已接桥的页面）。弹窗的桥单独放 `models/PartEditModal.tsx`，
 * 打开期间会顶掉这里的 actions / query / tables。
 */
export type PartBridgeContext = {
    view: string;
    query: PartQuery;
    commands: CommandItem[];
    activeRow: Part | null;
    columns: AppColumnDef[];
    readTable: () => FilterTableApi | null;
    /** 改查询条件并等这次请求落地（落地才回执，否则回执里的行数还是旧值） */
    applyQuery: (next: PartQuery) => Promise<void>;
    /** 部位档案列表的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

const GUIDE: UIGuide = {
    summary: 'PLM部位档案：按部位名称查询部位（PartType=2），新增、修改、删除部位',
    steps: [
        '查询用 query.set，部位名称按文本包含匹配；空串 = 查全部',
        '要改 / 删某一条先 data.select 选中，命令作用于**最后点选的那一行**；删除按勾选批量',
        '新增执行 add，再在弹窗里用 form.set 写 Code 与 Name，最后 form.submit 保存',
        '修改执行 edit：弹窗会带出选中行的编码与名称，改完 form.submit',
    ],
    terms: {
        SortNo: '排序号，后端按它排列表',
        Code: '部位编码，主键；保存接口按它新增或更新',
        Name: '部位名称',
        PartType: '固定 2（1=部件、2=部位），本页只显示部位',
    },
    cautions: [
        '删除不可恢复；部位被工艺包引用后再删，后续工艺可能缺部件',
        '列表是服务端分页，只筛当前页；跨页找一条请先用 query.set 收窄或翻页',
    ],
};

function commandDisabledReason(item: CommandItem): string | undefined {
    if (!item.disabled) return undefined;
    if (item.key === 'edit') return '先用 data.select 选中要修改的部位';
    if (item.key === 'delete') return '先在表格里勾选要删除的部位（可多选），或先用 data.select 选中一行';
    return '当前状态下不可用';
}

export function createPartBridge(getContext: () => PartBridgeContext): UIBridgeHost {
    const read = getContext;

    const tableBridge = createTableBridge({
        columns: read().columns,
        rowKey: 'Code',
        readTable: () => read().readTable(),
        keyFields: ['Code', 'Name', 'CreateUser', 'UpdateTime'],
        columnHints: {
            Code: '部位编码（主键）',
            Name: '部位名称',
        },
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().applyQuery(read().query),
    });

    const queryFields = (): UIField[] => [
        {
            id: 'partName',
            label: '部位名称',
            type: 'text',
            value: toStringOrEmpty(read().query.partName),
            hint: '空串 = 查全部部位',
        },
    ];

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
        'query.set': async (params) => {
            const ctx = read();
            const next: PartQuery = {...ctx.query};
            if (params.partName !== undefined) next.partName = toStringOrEmpty(params.partName).trim();
            if (stableStringify(next) === stableStringify(ctx.query)) return '查询条件没有变化';
            await ctx.applyQuery(next);
            return next.partName ? `已按部位名称「${next.partName}」重新查询` : '已查出全部部位';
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
                    disabledReason: commandDisabledReason(item),
                })),
                // 表格命令（data.page / data.row / data.select / data.filter*）必须进动作目录，
                // 只在 handlers 里注册的话模型调不到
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
            ];
            return {
                view: ctx.view,
                title: '部位档案',
                mode: 'list',
                guide: GUIDE,
                actions,
                query: queryFields(),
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
        ready: () => Boolean(read().readTable()),
    };
}
