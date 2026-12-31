import type {DyOrderQuery} from '@/api';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import type {AppColumnDef, FilterTableApi} from '@/components/grid-table';
import type {UIField, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import type {UIBridgeHandler, UIBridgeHost} from '@/pages/agent/ui-bridge';
import {createTableBridge} from '@/pages/agent/ui-bridge';
import {formatDate, stableStringify, toStringOrEmpty} from '@/utils';
import type {DyOrderList} from '@/api/schemas/plm/dyOrder.ts';
import {flattenCommands} from "@/components/commands/flatten.ts";

export type DyOrderBridgeContext = {
    view: string;
    query: DyOrderQuery;
    commands: CommandItem[];
    activeRow: DyOrderList | null;
    columns: AppColumnDef[];
    readTable: () => FilterTableApi | null;
    applyQuery: (next: DyOrderQuery) => Promise<void>;
    /** 打样单列表的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
    /**
     * 查询条上三个下拉的候选，**与界面同一个来源**（页面把已经取到的那几份传进来）。
     *
     * 桥不在这一层重新请求字典：候选口径一旦分叉，就会出现「桥说能选、界面上没有」。
     */
    simpleTypes: Array<{ TypeID?: string | null; SampleType?: string | null }>;
    /** 打样师姓名候选（界面下拉的 label 与 value 都是姓名） */
    dyUsers: string[];
    /** TD 候选：值是工号，界面显示姓名 */
    tdOptions: Array<{ employeeNo: string; employee: string }>;
    /** 角色 71 的界面上没有「未审核」勾选框，桥也不给这个字段 */
    hideUnaudited: boolean;
    /** 打开某张单的详情页签（等价于双击行） */
    openDetail: (row: DyOrderList) => void;
    /**
     * 等页面把「最后点选的那一行」落回 state（`data.select` 之后用）。
     *
     * 表格的选中是立刻生效的，但命令的 disabled 读页面自己的 `activeRow`，
     * 那要等下一次渲染 —— 不等的话回执里的可用命令清单还是旧的。
     */
    waitSelected: (rowId: string) => Promise<boolean>;
};

const GUIDE: UIGuide = {
    summary: '打样单：按日期区间、打样单号、业务员、打样师、TD、样品类别、订单号查询打样单，'
        + '并对单据执行发布、审核、签字、派工、品质确认等流转；'
        + '账号有权限设置权限（仅超管）时，本页另有独立的「打样单权限设置」：'
        + '按员工配置打样单可访问的部门（不走用户菜单 / 功能权限）',
    steps: [
        '查询用 query.set；日期格式 YYYY-MM-DD，默认区间是「七天前 ~ 明天」',
        'query.set 里的打样师 / TD / 样品类别都是**下拉**：值必须是该字段 options 里列出的那个'
        + '（打样师填姓名、TD 填工号、样品类别填类别 ID），界面上的下拉会跟着一起变',
        '要操作某一单，先用 data.select 定位到那一行，再执行工具栏命令',
        '命令作用于**最后点选的那一行**，不是勾选集合；只有「指派TD」按勾选批量处理',
        '「权限设置（auth）」是打样单的部门权限（给员工配置可访问的部门），不挂在某一张单上：'
        + '**不选行也能打开**，打开后弹窗层接管视野，按弹窗自己的 form / actions 操作',
        '看某一单的完整内容用 detail.open（等价于双击行）：它会新开一个详情页签，'
        + '那里有单据头、颜色尺码 / 工序 / 记录表，以及这套命令的另一份（作用于当前这张单）',
    ],
    cautions: [
        '已审核的单据不能编辑，已派工的单据不能改难度系数',
        '发布、审核、签字、派工都有先后顺序，状态不对会被拦下来并给出原因',
        '打印在单据详情页签里（打印范围是单据正文，不含流程图与记录表），列表页没有这条命令',
        '「未审核」是一个勾选框：勾上 = 只看未审核；它只对没被角色限制的账号出现',
        '用户说到「打样单权限」时，就在本页用「权限设置（auth）」读取 / 设置（这条命令只有超管看得到）：'
        + '打样单权限是**独立配置**的，不要去看用户菜单 / 功能权限那类权限设置，两者不是一回事',
        '难度系数 / 维护工价 / 附件 / 辅助设置 / 核板 / 计划交期 / 指派TD / 授权 / 报价 / 染色意见 / 更新辅料等弹窗' +
            '都有弹窗桥：命令打开后视野切到弹窗层，用弹窗自己的 form（form.setMany / form.submit / form.cancel）'
            + '与 actions（如 auth.query、auth.departments、items.update）操作，不要自己猜字段',
        '上传附件弹窗例外：文件必须由用户在界面上传，桥只能在上传完成后 form.submit 保存',
    ],
};

/** 一个「界面上显示什么 → 桥里写什么」的候选对 */
type OptionPair = { value: string; label: string };

/**
 * 按候选解析下拉值：先认 value，再认界面上的 label，最后才按唯一包含匹配。
 *
 * 为什么不能只收 value：模型看的是界面（打样师「张三」、样品类别「缝制样」），
 * 它不会先去查一眼 GUID；反过来只收 label 也不行 —— 同一类别改过名就有歧义。
 * 零条 / 多条一律拒绝并列出候选：替它挑一条等于赌运气，而赌错要等查完才发现。
 */
function matchOption(
    raw: unknown,
    pairs: OptionPair[],
    label: string,
): { ok: true; value: string } | { ok: false; message: string } {
    const keyword = toStringOrEmpty(raw).trim();
    if (!keyword) return {ok: true, value: ''};
    const lower = keyword.toLowerCase();

    const exact = pairs.filter(
        (pair) => pair.value.toLowerCase() === lower || pair.label.toLowerCase() === lower,
    );
    const hit = exact.length > 0
        ? exact
        : pairs.filter(
            (pair) => pair.value.toLowerCase().includes(lower) || pair.label.toLowerCase().includes(lower),
        );

    if (hit.length === 1) return {ok: true, value: hit[0].value};
    const options = pairs
        .map((pair) => (pair.value === pair.label ? pair.value : `${pair.label}（${pair.value}）`))
        .slice(0, 20)
        .join('、');
    const suffix = pairs.length > 20 ? ` 等 ${pairs.length} 个` : '';
    if (hit.length === 0) {
        return {
            ok: false,
            message: `「${label}」= ${keyword} 不在候选里${options ? `，可选：${options}${suffix}` : '（当前没有候选）'}`,
        };
    }
    return {
        ok: false,
        message: `「${label}」= ${keyword} 匹配到 ${hit.length} 个候选，请写完整值：${options}${suffix}`,
    };
}

/** 勾选框解析：布尔、0/1、是/否 都收；空串按「不勾」处理（模型常这么清条件） */
function toBooleanFlag(value: unknown): boolean | null {
    if (typeof value === 'boolean') return value;
    const text = toStringOrEmpty(value).trim().toLowerCase();
    if (!text || text === '0' || text === 'false' || text === '否' || text === 'n' || text === 'no') return false;
    if (text === '1' || text === 'true' || text === '是' || text === 'y' || text === 'yes') return true;
    return null;
}

function queryFields(ctx: DyOrderBridgeContext): UIField[] {
    const fields: UIField[] = [
        {id: 'StartDate', label: '开始日期', type: 'date', value: toStringOrEmpty(ctx.query.StartDate)},
        {id: 'EndDate', label: '结束日期', type: 'date', value: toStringOrEmpty(ctx.query.EndDate)},
        {id: 'StyleCode', label: '打样单号', type: 'text', value: toStringOrEmpty(ctx.query.StyleCode)},
        {
            id: 'Ywy',
            label: '业务员',
            type: 'text',
            value: toStringOrEmpty(ctx.query.Ywy),
            hint: '业务员**姓名**（界面是自由输入框）；姓名要能在人员档案里查到，否则保存时回填不了工号',
        },
        {
            id: 'DyUser',
            label: '打样师',
            type: 'select',
            value: toStringOrEmpty(ctx.query.DyUser),
            options: ctx.dyUsers,
            hint: '打样师姓名，候选来自人员档案（入职 / 离职会变，所以每次查询前先看 options）',
        },
        {
            id: 'TD',
            label: 'TD',
            type: 'select',
            value: toStringOrEmpty(ctx.query.TD),
            options: ctx.tdOptions.map((item) => item.employeeNo),
            hint: `TD **工号**（界面上显示姓名）：${
                ctx.tdOptions.slice(0, 20).map((item) => `${item.employee}=${item.employeeNo}`).join('、')
                || '（当前没有候选）'
            }`,
        },
        {
            id: 'SimpleTypeID',
            label: '样品类别',
            type: 'select',
            value: toStringOrEmpty(ctx.query.SimpleTypeID),
            options: ctx.simpleTypes
                .map((item) => String(item.TypeID ?? ''))
                .filter(Boolean),
            hint: `样品类别的 ID（界面上显示名称）：${
                ctx.simpleTypes
                    .slice(0, 20)
                    .map((item) => `${String(item.SampleType ?? '')}=${String(item.TypeID ?? '')}`)
                    .join('、') || '（当前没有候选）'
            }`,
        },
        {id: 'OrderCode', label: '订单号', type: 'text', value: toStringOrEmpty(ctx.query.OrderCode)},
    ];
    if (!ctx.hideUnaudited) {
        fields.push({
            id: 'Unaudited',
            label: '只看未审核',
            type: 'switch',
            value: ctx.query.AuditStatus === 1,
            hint: '界面上是「未审核」勾选框：勾上 = 只查未审核的单，不勾 = 全部',
        });
    }
    return fields;
}

/** 回执里说清「这次按什么查的」：只列有值的条件，日期总是列 */
function describeQuery(query: DyOrderQuery, ctx: DyOrderBridgeContext): string {
    const parts = [`日期 ${toStringOrEmpty(query.StartDate)} ~ ${toStringOrEmpty(query.EndDate)}`];
    if (query.StyleCode) parts.push(`打样单号 ${query.StyleCode}`);
    if (query.Ywy) parts.push(`业务员 ${query.Ywy}`);
    if (query.DyUser) parts.push(`打样师 ${query.DyUser}`);
    if (query.TD) {
        const name = ctx.tdOptions.find((item) => item.employeeNo === query.TD)?.employee;
        parts.push(`TD ${name ? `${name}（${query.TD}）` : query.TD}`);
    }
    if (query.SimpleTypeID) {
        const name = ctx.simpleTypes.find((item) => String(item.TypeID ?? '') === query.SimpleTypeID)?.SampleType;
        parts.push(`样品类别 ${name ? String(name) : query.SimpleTypeID}`);
    }
    if (query.OrderCode) parts.push(`订单号 ${query.OrderCode}`);
    if (query.AuditStatus === 1) parts.push('只看未审核');
    return parts.join('，');
}

/**
 * 命令此刻为什么点不动。
 *
 * 快照里原来一律写「需要先选中一条打样单」，对有选中行但仍禁用的命令（撤销派工）
 * 就是假信息 —— 模型会去反复重选，而真正的原因在单据状态上。
 */
function disabledReasonOf(item: CommandItem, ctx: DyOrderBridgeContext): string | undefined {
    if (!item.disabled) return undefined;
    if (item.key === 'assignTD') {
        return '需要先在表格里**勾选**至少一条打样单（勾选集合，不是最后点选的那一行）';
    }
    if (item.key === 'revokeDispatch') {
        return ctx.activeRow
            ? '当前这张单还没派工，没有可撤销的派工'
            : '需要先选中一条已派工的打样单';
    }
    if (ctx.activeRow) {
        return '当前单据的状态不满足这条命令的前置条件（执行时界面会给出具体原因）';
    }
    return '需要先选中一条打样单：用 data.select 选中那一行';
}

/**
 * 打样单**列表页**的界面桥。
 *
 * 这个文件存在本身就是「本页接入了界面桥」的目录级标记（工作台的导航清单靠它判定）。
 *
 * 详情是同一菜单下的**另一个页面实例**（页签），桥在 `models/detail/detailBridge.ts`，
 * 不并到这里：那边只描述一张单，且不叫 `bridged.ts` —— 否则会被「目录标记」的判定
 * 当成又一个可导航页面。
 *
 * 表单弹窗（新增 / 编辑 / 复制）的桥在 `models/form/dyOrderEditBridge.ts`，同样不叫
 * `bridged.ts`：它是「打开期间顶掉这一页」的一层，不是另一个可导航页面。
 */
export function createDyOrderBridge(read: () => DyOrderBridgeContext): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: read().columns,
        rowKey: 'DyOrderID',
        readTable: () => read().readTable(),
        waitSelected: (rowId) => read().waitSelected(rowId),
        keyFields: [
            'Status', 'IsAudit', 'IsSign', 'IsDispatch', 'HasPrice',
            'CheckStatus', 'TDCheckStatus', 'CustomCheckStatus',
            'StyleCode', 'ProductName', 'SimpleTypeName', 'DyUser', 'Qty',
        ],
        columnHints: {
            Status: '0=未发布，1=已发布',
            IsAudit: '有值表示已审核；已审核的单据不能编辑',
            IsSign: '有值表示已签字；未审核不能签字',
            IsDispatch: '有值表示已派工；已派工不能改难度系数',
            YPLevel: '1=常规款，2=精品款',
            CheckStatus: '1=不合格，2=合格',
            DyUser: '打样师傅',
            Ywy: '业务员',
            Qty: '打样数量',
        },
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().applyQuery(read().query),
    });

    /**
     * 查询条件：逐字段解析，能应用的先应用，应用不了的如实回报。
     *
     * 不用「一个字段不对就整条失败」：模型一次给 5 个条件、其中 1 个候选写错时，
     * 整条失败会让它把 4 个对的也重传一遍；而回执里点名那一项，它改一个就够。
     */
    const setQuery = async (params: Record<string, unknown>): Promise<string> => {
        const ctx = read();
        const next: DyOrderQuery = {...ctx.query};
        const failures: string[] = [];

        const pickDate = (key: 'StartDate' | 'EndDate', label: string) => {
            const raw = params[key];
            if (raw === undefined) return;
            const text = toStringOrEmpty(raw).trim();
            // 空日期不覆盖：界面上的区间控件不允许空，沿用原值比清成 '' 更接近用户预期
            if (!text) return;
            const date = formatDate(text);
            if (!date) {
                failures.push(`「${label}」= ${text}：不是日期，格式要 YYYY-MM-DD`);
                return;
            }
            next[key] = date;
        };
        pickDate('StartDate', '开始日期');
        pickDate('EndDate', '结束日期');

        /** 文本条件：给空串就是清掉这个条件（与界面上的输入框一致） */
        const pickText = (key: 'StyleCode' | 'Ywy' | 'OrderCode') => {
            if (params[key] === undefined) return;
            next[key] = toStringOrEmpty(params[key]).trim();
        };
        pickText('StyleCode');
        pickText('Ywy');
        pickText('OrderCode');

        const pickOption = (
            key: 'DyUser' | 'TD' | 'SimpleTypeID',
            label: string,
            pairs: OptionPair[],
        ) => {
            if (params[key] === undefined) return;
            const hit = matchOption(params[key], pairs, label);
            if (!hit.ok) {
                failures.push(hit.message);
                return;
            }
            next[key] = hit.value;
        };
        pickOption('DyUser', '打样师', ctx.dyUsers.map((name) => ({value: name, label: name})));
        pickOption(
            'TD',
            'TD',
            ctx.tdOptions.map((item) => ({value: item.employeeNo, label: item.employee})),
        );
        pickOption(
            'SimpleTypeID',
            '样品类别',
            ctx.simpleTypes
                .map((item) => ({
                    value: String(item.TypeID ?? ''),
                    label: String(item.SampleType ?? ''),
                }))
                .filter((pair) => pair.value !== ''),
        );

        // 新字段叫 Unaudited，老会话 / 老快照里可能还传 AuditStatus（0/1），一起认
        const unauditedParam = params.Unaudited !== undefined ? params.Unaudited : params.AuditStatus;
        if (unauditedParam !== undefined) {
            if (ctx.hideUnaudited) {
                failures.push('「只看未审核」：当前账号的界面上没有这个勾选框，未改动');
            } else {
                const flag = toBooleanFlag(unauditedParam);
                if (flag === null) {
                    failures.push(`「只看未审核」= ${toStringOrEmpty(unauditedParam)}：只能是 true / false`);
                } else {
                    next.AuditStatus = flag ? 1 : 0;
                }
            }
        }

        const changed = stableStringify(next) !== stableStringify(ctx.query);
        if (!changed) {
            if (failures.length > 0) {
                throw new Error(`查询条件没有生效：${failures.join('；')}`);
            }
            return '查询条件没有变化';
        }

        await ctx.applyQuery(next);
        const applied = describeQuery(next, read());
        if (failures.length > 0) {
            return `已重新查询：${applied}\n未应用 ${failures.length} 项：${failures.join('；')}`;
        }
        return `已重新查询：${applied}`;
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
        'query.set': (params) => setQuery(params),
        // 双击行打开的详情页签，这里是它的显式入口（GUIDE 里写了双击，得有对应命令）
        'detail.open': (params) => {
            const ctx = read();
            const rowId = toStringOrEmpty(params.rowId).trim();
            let row: DyOrderList | undefined;
            if (rowId) {
                const found = ctx.readTable()?.getRowByKey(rowId);
                row = found?.record as DyOrderList | undefined;
                if (!row) {
                    throw new Error(
                        `表格里没有 rowId=${rowId} 的行：它可能被筛掉了，或主键写错。` +
                        '先用 data.page 取一次 rowId，或先 data.select 选中那一行',
                    );
                }
            } else {
                row = ctx.activeRow ?? undefined;
                if (!row) {
                    throw new Error('还没有选中行：先用 data.select 选中要打开的那一条，或直接传 rowId');
                }
            }
            if (!row.DyOrderID) {
                throw new Error('这一行没有 DyOrderID，打不开详情');
            }
            ctx.openDetail(row);
            return `已打开单据详情（新页签）：${row.DyBillCode || row.DyOrderID}`;
        },
    };

    const leafCommands = flattenCommands(read().commands);

    leafCommands.forEach((item) => {
        if (!item.onClick) return;
        handlers[item.key] = (params, execCtx) => {
            const latest = flattenCommands(read().commands).find((command) => command.key === item.key) ?? item;
            return runCommandItem(latest, {...execCtx, params});
        };
    });

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            const query = queryFields(ctx);
            return {
                view: ctx.view,
                title: '生产管理 > 打样单',
                mode: 'list',
                guide: GUIDE,
                actions: [
                    ...leafCommands.map((item) => ({
                        id: item.key,
                        label: item.label,
                        group: 'toolbar' as const,
                        danger: item.danger,
                        disabled: item.disabled,
                        waitConfirm: item.waitConfirm,
                        disabledReason: disabledReasonOf(item, ctx),
                    })),
                    ...tableBridge.actions(),
                    {
                        id: 'detail.open',
                        label: '打开单据详情（新页签）',
                        group: 'row' as const,
                        params: [
                            {
                                name: 'rowId',
                                type: 'text' as const,
                                hint: '要打开的行 rowId（data.page 返回的那个）；不给就打开最后点选的那一行',
                            },
                        ],
                    },
                    {
                        id: 'query.set',
                        label: '设置查询条件',
                        group: 'filter' as const,
                        params: query.map((field) => ({
                            name: field.id,
                            type: field.type,
                            options: field.options,
                            hint: field.hint ?? field.label,
                        })),
                    },
                ],
                query,
                tables: [tableBridge.data({active: ctx.activeRow})],
            };
        },
        handlers,
        approval: (actionId, params) => approvalForCommand(flattenCommands(read().commands), actionId, params),
    };
}
