import type {Style} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand} from '@/components/commandItem';
import {flattenCommands, flattenCommandsHandler} from '@/components/commands/flatten';
import type {UIAction, UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {stableStringify, toStringOrEmpty} from '@/utils';
import {
    PAGE_SIZE_OPTIONS,
    STYLE_SEASONS,
    STYLE_TYPES,
    toDeleteApproval,
    type StyleListLoadResult,
    type StyleQuery,
} from './types';

/**
 * 款式库列表的界面桥。
 *
 * 这一页是**卡片列表**，没有 VTable：所以快照里不给 `tables` 段，
 * 行数据用 `list.rows` 按当前页现取（guide 里写明了，别去找 `data.page`）。
 * 本文件存在即代表「已接桥」—— 工作台导航只列已接桥的页面。
 */
export type StyleListBridgeContext = {
    view: string;
    query: StyleQuery;
    /** 正在重新查询：卡片还是上一批，此时不能把条数当成新条件的结果 */
    loading: boolean;
    rows: Style[];
    page: number;
    pageSize: number;
    total: number;
    commands: CommandItem[];
    /** 款式编辑权限：没有时 detail.open 不允许 type=edit */
    canEdit: boolean;
    /** 款式删除权限：没有时 delete 动作既不出现在快照里，也不执行 */
    canDelete: boolean;
    /** landed = true 时 count/total 是这次查询落地后的真实结果 */
    applyQuery: (next: StyleQuery) => Promise<StyleListLoadResult>;
    /** 翻页并等新一页落地 */
    goPage: (page: number, pageSize: number) => Promise<StyleListLoadResult>;
    openDetail: (record: Style, type: 'look' | 'edit') => void;
    /** 弹页面确认框的删除（真人点击路径） */
    removeStyle: (record: Style) => void;
    /** 纯执行删除：分身审批放行后直接走这里，不再弹确认框 */
    deleteStyle: (record: Style) => Promise<void>;
};

const GUIDE: UIGuide = {
    summary: 'PLM款式库：按日期/款号/款式名称/类型/季节/客户查询款式卡片，可新建款式、打开详情（详情里再编辑/保存/复制）',
    steps: [
        '查询用 query.set：日期是 YYYY-MM-DD；不传的条件 = 保持原值，传空串 = 清空该条件（结束日期空串等同 2099-12-31 = 不限）',
        '列表是卡片（不是表格）：用 list.rows 取**当前页**卡片（含 StyleID、款号、名称、客户、类型等）',
        '翻页用 page.set（传 page，可选 pageSize；每页默认 100）',
        '打开详情用 detail.open：传 styleID（或款号 styleCode），type=look 看 / type=edit 直接编辑；会新开一个详情页签',
        '新建款式执行 create：会开一个空白详情页签，之后在详情页用 form.setMany 填字段并 save',
        '删除用 delete：传当前页卡片的 styleID（或 styleCode）；不可恢复，会先弹确认框或走分身审批',
    ],
    terms: {
        卡片: 'list.rows 返回的一行，字段名与后端 Style 一致（StyleID / StyleCode / StyleName / Customer / StyleType / StyleTag / MaterialClassName / Department / MaterialCode / CreateTime）',
        款号: 'StyleCode，业务上的款式编码，不是主键；主键是 StyleID',
        详情页签: '每个款式一个独立页签，View 带 <StyleID> 后缀，可以同时开几张对照',
    },
    cautions: [
        '卡片列表没有 tables 段：不要调 data.page / data.select，那是表格页面的命令',
        '列表是服务端分页：list.rows 只含当前页，跨页找一条先用 query.set 收窄',
        '查询进行中列表还没落地：list.rows / detail.open 会明确拒绝，稍后再取，别把上一批卡片当新结果',
        'detail.open 只能打开**当前页里存在**的款式：要开别页的先翻页或先查',
        'delete 的目标必须先在当前页卡片里：审批期间换页或重新查询会让目标失效',
    ],
};

const QUERY_KEYS = ['startDate', 'endDate', 'styleCode', 'styleName', 'styleType', 'styleTag', 'customer'] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function queryFields(query: StyleQuery): UIField[] {
    return [
        {id: 'startDate', label: '创建开始日期', type: 'text', value: query.startDate, hint: 'YYYY-MM-DD，空 = 不限'},
        {id: 'endDate', label: '创建结束日期', type: 'text', value: query.endDate, hint: 'YYYY-MM-DD；「2099-12-31」表示不限'},
        {id: 'styleCode', label: '款号', type: 'text', value: query.styleCode},
        {id: 'styleName', label: '款式名称', type: 'text', value: query.styleName},
        {
            id: 'styleType',
            label: '产品类型',
            type: 'select',
            options: [...STYLE_TYPES],
            value: query.styleType,
            hint: '空 = 不限',
        },
        {
            id: 'styleTag',
            label: '季节',
            type: 'select',
            options: [...STYLE_SEASONS],
            value: query.styleTag,
            hint: '空 = 不限',
        },
        {id: 'customer', label: '客户简称', type: 'text', value: query.customer},
    ];
}

const ROW_FIELDS = [
    'StyleID', 'StyleCode', 'StyleName', 'StyleType', 'StyleTag', 'Customer',
    'MaterialClassName', 'Department', 'MaterialCode', 'CreateTime',
] as const;

function toRowBrief(row: Style): Record<string, unknown> {
    const brief: Record<string, unknown> = {};
    ROW_FIELDS.forEach((field) => {
        brief[field] = (row as Record<string, unknown>)[field] ?? '';
    });
    return brief;
}

/** 按 styleID / styleCode 在当前页卡片里定位目标行 */
function findRow(rows: Style[], params: Record<string, unknown>): Style | undefined {
    const styleID = toStringOrEmpty(params.styleID);
    const styleCode = toStringOrEmpty(params.styleCode);
    if (!styleID && !styleCode) return undefined;
    return rows.find((item) => (styleID
        ? toStringOrEmpty(item.StyleID) === styleID
        : toStringOrEmpty(item.StyleCode) === styleCode));
}

export function createStyleListBridge(getContext: () => StyleListBridgeContext): UIBridgeHost {
    const read = getContext;

    const handlers: Record<string, UIBridgeHandler> = {
        'query.set': async (params) => {
            const ctx = read();
            const next: StyleQuery = {...ctx.query};
            const failures: string[] = [];
            QUERY_KEYS.forEach((key) => {
                if (params[key] === undefined) return;
                const value = toStringOrEmpty(params[key]).trim();
                if ((key === 'startDate' || key === 'endDate') && value && !DATE_RE.test(value)) {
                    failures.push(`${key} 必须是 YYYY-MM-DD，空串 = 不限`);
                    return;
                }
                if (key === 'styleType' && value && !STYLE_TYPES.includes(value as (typeof STYLE_TYPES)[number])) {
                    failures.push(`产品类型只能是 ${STYLE_TYPES.join(' / ')}，空串 = 不限`);
                    return;
                }
                if (key === 'styleTag' && value && !STYLE_SEASONS.includes(value as (typeof STYLE_SEASONS)[number])) {
                    failures.push(`季节只能是 ${STYLE_SEASONS.join(' / ')}，空串 = 不限`);
                    return;
                }
                // 结束日期用 2099-12-31 表示「不限」，与页面默认值 / 回填逻辑保持同一口径
                next[key] = key === 'endDate' && !value ? '2099-12-31' : value;
            });
            if (stableStringify(next) === stableStringify(ctx.query)) {
                return failures.length > 0 ? `查询条件没有生效：${failures.join('；')}` : '查询条件没有变化';
            }
            // 行数用 applyQuery 落地后的结果，不要 await 之后再 read()：
            // 那个 read 闭包可能还绑在发起命令时的 bridge 实例上，读到的是旧 rows。
            const result = await ctx.applyQuery(next);
            const receipt = result.landed
                ? `已按新条件查询：本页 ${result.count} 条，共 ${result.total} 条`
                : '查询没有落地（被新查询取代或超时）：稍后用 list.rows 再取';
            return failures.length > 0 ? `${receipt}；未应用：${failures.join('；')}` : receipt;
        },
        'page.set': async (params) => {
            const ctx = read();
            const page = Number(params.page);
            if (!Number.isInteger(page) || page < 1) return 'page 必须是大于 0 的整数';
            let size = ctx.pageSize;
            if (params.pageSize !== undefined) {
                const pageSize = Number(params.pageSize);
                if (!Number.isInteger(pageSize) || !PAGE_SIZE_OPTIONS.includes(pageSize)) {
                    return `pageSize 只能是 ${PAGE_SIZE_OPTIONS.join(' / ')}`;
                }
                size = pageSize;
            }
            const result = await ctx.goPage(page, size);
            if (!result.landed) return '翻页没有落地（超时或被新查询取代）：稍后用 list.rows 再取';
            return `已翻到第 ${page} 页，本页 ${result.count} 条，共 ${result.total} 条`;
        },
        'list.rows': () => {
            const ctx = read();
            if (ctx.loading) {
                // 刷新期间 rows 还是上一批，不能冒充新条件的结果；等落地后再取
                throw new Error('列表正在重新查询，卡片还是上一批；稍等片刻再用 list.rows 取');
            }
            return {page: ctx.page, pageSize: ctx.pageSize, total: ctx.total, rows: ctx.rows.map(toRowBrief)};
        },
        'detail.open': (params) => {
            const ctx = read();
            if (ctx.loading) throw new Error('列表正在重新查询，稍等片刻再打开详情');
            if (params.type !== undefined && params.type !== 'look' && params.type !== 'edit') {
                throw new Error('type 只能是 look（查看）/ edit（编辑）');
            }
            const type = params.type === 'edit' ? 'edit' : 'look';
            if (type === 'edit' && !ctx.canEdit) {
                throw new Error('没有款式编辑权限：只能用 type=look 查看详情');
            }
            const row = findRow(ctx.rows, params);
            if (!row) {
                return `当前页没有这个款式（当前页 ${ctx.rows.length} 条）：先用 query.set 收窄或 page.set 翻页`;
            }
            ctx.openDetail(row, type);
            return `已打开款式 ${toStringOrEmpty(row.StyleCode)}（${type === 'edit' ? '编辑' : '查看'}）的详情页签`;
        },
        delete: async (params, execCtx) => {
            const ctx = read();
            const row = findRow(ctx.rows, params);
            if (!row) {
                throw new Error('当前页没有这个款式：先用 list.rows 取卡片，再用 styleID 或 styleCode 指定要删的行');
            }
            const code = toStringOrEmpty(row.StyleCode);
            if (!execCtx.approved) {
                ctx.removeStyle(row);
                return `已打开「删除款式 ${code}」的确认框，尚未删除：等用户确认后以重新查询的列表为准`;
            }
            await ctx.deleteStyle(row);
            return `已删除款式 ${code}`;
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
                    // 刷新只是按当前条件重查，read 模式也应允许
                    effect: item.key === 'refresh' ? ('state' as const) : undefined,
                    disabled: item.disabled ?? false,
                })),
                {
                    id: 'query.set',
                    label: '设置查询条件并重新查询',
                    group: 'filter',
                    params: queryFields(ctx.query).map((field) => ({
                        name: field.id,
                        type: field.type,
                        required: field.required,
                        options: field.options,
                        hint: field.hint ?? field.label,
                    })),
                },
                {
                    id: 'page.set',
                    label: '翻页',
                    group: 'toolbar',
                    effect: 'state',
                    params: [
                        {name: 'page', type: 'number', required: true, hint: '页码，从 1 开始'},
                        {name: 'pageSize', type: 'number', hint: '每页条数（100/200/300/400/500）'},
                    ],
                },
                {
                    id: 'list.rows',
                    label: '取当前页卡片（返回 {page, pageSize, total, rows[]}）',
                    group: 'toolbar',
                    effect: 'read',
                    returns: 'result',
                },
                {
                    id: 'detail.open',
                    label: '打开款式详情',
                    group: 'row',
                    effect: 'state',
                    params: [
                        {name: 'styleID', type: 'text', hint: '款式主键（与 styleCode 二选一）'},
                        {name: 'styleCode', type: 'text', hint: '款号'},
                        {name: 'type', type: 'text', hint: 'look=查看（默认）/ edit=直接编辑（需编辑权限）'},
                    ],
                },
            ];
            if (ctx.canDelete) {
                actions.push({
                    id: 'delete',
                    label: '删除款式（不可恢复，需确认）',
                    group: 'row',
                    danger: true,
                    waitConfirm: true,
                    params: [
                        {name: 'styleID', type: 'text', required: true, hint: '款式主键，来自 list.rows'},
                        {name: 'styleCode', type: 'text', hint: '款号，仅当 styleID 拿不到时用它定位'},
                    ],
                });
            }
            return {
                view: ctx.view,
                title: '款式库',
                mode: 'list',
                guide: GUIDE,
                actions,
                query: queryFields(ctx.query),
            };
        },
        handlers,
        approval: (actionId, params) => {
            if (actionId === 'delete') {
                const row = findRow(read().rows, params ?? {});
                return row ? toDeleteApproval(row) : null;
            }
            return approvalForCommand(flattenCommands(read().commands), actionId, params);
        },
    };
}
