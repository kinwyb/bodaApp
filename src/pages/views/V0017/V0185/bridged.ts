import type {DesktopMenu} from '@/api/modules/power';
import type {CommandItem} from '@/components/CommandBar';
import {approvalForCommand, runCommandItem} from '@/components/commandItem';
import type {UIAction, UIForm, UIGuide, UISnapshotData} from '@/pages/agent/protocol';
import {
    createFormWriteActions,
    createFormWriteHandlers,
    createFormWriter,
    createTableBridge,
    type FormFieldSpec,
    type TableReadApi,
    type UIBridgeHandler,
    type UIBridgeHost,
} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';
import type {MenuActionResult} from './command/types';
import {MENU_COLUMN_HINTS, MENU_COLUMNS, MENU_KEY_FIELDS} from './columns';
import type {MenuRow} from './menuTree';

/**
 * V0017_V0185（系统设置 > 功能）的界面桥声明。
 *
 * **这个文件存在本身就是「本页接入了界面桥」的标记**：工作台的导航清单靠它判定。
 * 左边是功能树（不是 GridTable），所以用 `createMenuTreeTable` 适配成 `TableReadApi`；
 * 右边是表单，用 `createFormWriter`；命令条动作直接来自页面 commands，不另抄一份。
 */

/** 页面交给桥的东西：只有状态与能力，没有桥的结构 */
export type MenuBridgeContext = {
    view: string;
    /** 已按权限过滤、与屏幕上看得见的按钮一致的命令条 */
    commands: CommandItem[];
    /** 摊平后的功能行（含虚拟根），顺序 = 树的先序 */
    rows: MenuRow[];
    activeKey: string | null;
    activeNode: DesktopMenu | null;
    isRootSelected: boolean;
    adding: boolean;
    editing: boolean;
    dirty: boolean;
    loading: boolean;
    saving: boolean;
    readTable: () => TableReadApi | null;
    readFormValues: () => Record<string, unknown>;
    fieldLock: (id: string) => string | null;
    writeForm: (patch: Record<string, unknown>) => void;
    save: () => Promise<MenuActionResult>;
    move: (direction: 'up' | 'down') => Promise<MenuActionResult>;
    reload: () => Promise<void>;
    /** 功能树数据的加载时刻（ms）；数据真正提交到表格后才更新 */
    loadedAt: () => number | undefined;
};

const GUIDE: UIGuide = {
    summary: '功能管理：维护桌面菜单树（功能名称 / 父级 / 权限菜单 / 视图 / 调试 / 发布 / 事件），可上移下移调整同级顺序。仅超级管理员使用',
    steps: [
        '功能树摊平在 data 表里：用 data.page 按行号取节点，再用 data.select 传 rowId 选中它，右侧表单随即带出该功能的资料',
        '改功能：data.select 选中 → edit → form.setMany 一次传齐要改的字段 → save',
        '新增功能：data.select 选中父级 → add → form.setMany 填功能名称 / 权限菜单 / 调试 / 发布 / 事件 → save',
        '新增顶级功能：先选中树根「顶级功能」（rowId = __top_functions__）再 add',
        '上移 / 下移：选中节点后执行 up / down，它会改 SortIndex 并重新保存，成功后树节点跟着挪位置',
        '删除：data.select 选中后执行 delete；它只弹确认框，真实结果看 action.outcome 事件',
        '刷新：执行 refresh 重新取树（不重取权限菜单下拉）',
    ],
    terms: {
        功能: '桌面菜单节点，MenuCode 是唯一标识（界面上的「功能ID」）；不是 /power 里的权限菜单',
        权限菜单: 'MenuID，关联 /power/tree 的节点；0 = 下拉里的「无」，表示不挂权限',
        发布: 'Release 勾选框，界面上只读；要看它请读 data 表的 Release 列，改它要在编辑态用 form.set',
        视图名称: 'View，界面只读且不随保存请求提交，不要试图改它',
        事件: 'IsAction，true 表示这是按钮权限节点，不出现在导航菜单里',
        顶级功能: '树根虚拟节点（Level = 0，rowId = __top_functions__），不是真实功能',
    },
    cautions: [
        'data 表是整棵功能树摊平后的**全部**节点（含折叠起来的），按先序排列：父在前、子紧随其后；行号与展开状态无关，层级看 Level 列',
        'Level = 0 的那一行是虚拟根「顶级功能」：不能保存、不能删除、不能移动，只能在它下面新增顶级功能',
        '界面上「发布」列显示的是 ViewID（旧客户端列名就这样），真正的发布标志在 Release 列',
        'add / edit 只是进入编辑态，没有落库；必须再执行 save',
        'save 成功后页面会重新取整棵树；新增功能的主键由后端生成，要继续操作它请重新 data.page 按功能名称找',
        '选中节点前如果右侧有未保存改动，界面会弹「是否保存修改?」；模型改字段后应及时 save，避免弹窗打断',
    ],
};

/** 右侧表单字段表（与 index.tsx 的 Form.Item 一一对应） */
const FORM_FIELDS: FormFieldSpec[] = [
    {id: 'ParentMenuCode', label: '父级功能', type: 'select'},
    {id: 'MenuID', label: '权限菜单', type: 'number'},
    {id: 'MenuName', label: '功能名称', type: 'text', required: true},
    {
        id: 'View',
        label: '视图名称',
        type: 'readonly',
        readOnly: true,
        readOnlyReason: '旧客户端始终只读，且不随保存请求提交',
    },
    {id: 'Debug', label: '调试', type: 'switch'},
    {id: 'Release', label: '发布', type: 'switch'},
    {id: 'IsAction', label: '事件', type: 'switch'},
    {
        id: 'MenuCode',
        label: '功能ID',
        type: 'readonly',
        readOnly: true,
        readOnlyReason: '功能编码由后端生成，不能修改',
    },
];

const FIELD_HINTS: Record<string, string> = {
    ParentMenuCode: '父级功能的 MenuCode（见 data 表 MenuCode 列），空串表示顶级；用 __top_functions__ 表示虚拟根',
    MenuID: '权限菜单 id，见下拉树；0 = 无。注意不是 ViewID，也不能用 MenuID 判页面权限',
    MenuName: '功能名称，保存前会去空格；不能为空',
    Debug: 'true / false：调试模式下是否显示',
    Release: 'true / false：是否发布',
    IsAction: 'true / false：true 表示按钮权限节点，不进导航菜单',
};

/** 表单段：没选中节点时右侧是空的，就不声明表单 */
function menuForm(ctx: MenuBridgeContext): UIForm | null {
    if (!ctx.activeKey || !ctx.activeNode) return null;
    const values = ctx.readFormValues();
    const name = toStringOrEmpty(values.MenuName);
    const code = toStringOrEmpty(values.MenuCode);
    return {
        id: 'desktopMenu',
        title: ctx.adding
            ? `新增功能 · 上级 ${toStringOrEmpty(ctx.activeNode.MenuName)}`
            : `${code} ${name}`.trim() || '功能',
        mode: ctx.adding ? 'add' : 'edit',
        recordId: ctx.adding || ctx.isRootSelected ? null : toStringOrEmpty(ctx.activeNode.MenuCode) || null,
        fields: FORM_FIELDS.map((spec) => {
            const lock = ctx.fieldLock(spec.id);
            return {
                ...spec,
                value: values[spec.id] ?? null,
                readOnly: spec.readOnly === true || lock !== null,
                readOnlyReason: spec.readOnlyReason ?? lock ?? undefined,
                hint: FIELD_HINTS[spec.id],
            };
        }),
        errors: [],
        dirty: ctx.dirty,
    };
}

/** 把通用写入命令的示例换成本页真实可写的字段 */
function formWriteActions(): UIAction[] {
    return createFormWriteActions(FORM_FIELDS).map((action) => {
        if (action.id === 'form.setMany') {
            return {
                ...action,
                params: action.params?.map((param) => param.name === 'values'
                    ? {
                        ...param,
                        hint: '字段 id → 新值的对象（也接受 JSON 字符串），例如 ' +
                            '{"MenuName":"功能管理","MenuID":0,"Debug":true,"Release":false}。' +
                            '字段 id 见 form.fields[].id；一次传齐，不要一个字段调一次',
                    }
                    : param),
            };
        }
        if (action.id === 'form.set') {
            return {
                ...action,
                params: action.params?.map((param) => param.name === 'field'
                    ? {...param, hint: '字段 id，见 form.fields[].id，例如 MenuName / MenuID / Release'}
                    : param),
            };
        }
        return action;
    });
}

function commandDisabledReason(item: CommandItem, ctx: MenuBridgeContext): string | undefined {
    if (!item.disabled) return undefined;
    if (ctx.loading) return '功能树正在加载，请等数据落地后再操作';
    if (ctx.saving) return '保存进行中，请等本次保存结果';
    switch (item.key) {
        case 'add':
            return ctx.adding || ctx.editing
                ? '已经在编辑态：填完字段执行 save，或重新 data.select 选中别的节点放弃改动'
                : '先用 data.select 选中一个父级功能';
        case 'edit':
            if (!ctx.activeKey) return '先用 data.select 选中一个功能';
            if (ctx.isRootSelected) return '「顶级功能」是虚拟根，不是真实功能，不能编辑';
            return ctx.dirty ? '已经在编辑态：直接 form.setMany 改字段，然后 save' : '当前状态下不可用';
        case 'save':
            return ctx.dirty
                ? '功能名称必须填写才能保存'
                : '还没有改动：先 edit 或 add，再 form.setMany 填字段';
        case 'delete':
            if (!ctx.activeKey) return '先用 data.select 选中一个功能';
            if (ctx.isRootSelected) return '虚拟根「顶级功能」不是真实功能，不能删除';
            return '右侧有未保存的改动：先 save，或重新 data.select 选中该节点放弃改动，再删除';
        case 'up':
            return '当前节点已经是同级第一个，或前一个节点不是真实功能';
        case 'down':
            return '当前节点已经是同级最后一个';
        default:
            return '当前状态下不可用';
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 选中是页面 state，要等它落地再回执，否则补丁里的 selection 还是空的 */
async function waitForSelection(read: () => MenuBridgeContext, rowId: string): Promise<boolean> {
    const deadline = Date.now() + 800;
    for (;;) {
        if (read().activeKey === rowId) return true;
        if (Date.now() >= deadline) return false;
        await sleep(16);
    }
}

export function createMenuBridge(read: () => MenuBridgeContext): UIBridgeHost {
    const tableBridge = createTableBridge({
        columns: MENU_COLUMNS,
        rowKey: 'MenuCode',
        readTable: () => read().readTable(),
        keyFields: MENU_KEY_FIELDS,
        columnHints: MENU_COLUMN_HINTS,
        waitSelected: (rowId) => waitForSelection(read, rowId),
        readLoadedAt: () => read().loadedAt(),
        refresh: () => read().reload(),
        refreshBlockedReason: () => {
            const ctx = read();
            if (ctx.saving) return '正在保存，稍后再刷新';
            if (ctx.dirty) return '表单有未保存的修改，先保存或取消再刷新';
            return null;
        },
    });

    const writer = createFormWriter({
        fields: () => FORM_FIELDS,
        fieldLock: (id) => read().fieldLock(id),
        write: (patch) => read().writeForm(patch),
    });

    const handlers: Record<string, UIBridgeHandler> = {
        ...tableBridge.handlers,
        ...createFormWriteHandlers(writer),
    };

    read().commands.forEach((item) => {
        handlers[item.key] = async (params, execCtx) => {
            const ctx = read();
            // 命令项随状态重新生成，闭包里那份可能过期：执行时按 key 重新取
            const latest = ctx.commands.find((command) => command.key === item.key);
            if (!latest?.onClick) throw new Error(`命令「${item.key}」当前不可用`);
            if (latest.disabled) {
                throw new Error(commandDisabledReason(latest, ctx) ?? `「${latest.label}」当前不可用`);
            }
            if (latest.key === 'save') {
                const result = await ctx.save();
                if (!result.ok) throw new Error(result.message);
                return result.message;
            }
            if (latest.key === 'up' || latest.key === 'down') {
                const result = await ctx.move(latest.key === 'up' ? 'up' : 'down');
                if (!result.ok) throw new Error(result.message);
                return result.message;
            }
            if (latest.key === 'refresh') {
                await ctx.reload();
                return '已重新加载功能树';
            }
            if (latest.key === 'add') {
                latest.onClick?.();
                return '已进入新增态：填入功能名称等字段后执行 save';
            }
            if (latest.key === 'edit') {
                latest.onClick?.();
                return '已进入编辑态：用 form.setMany 改字段后执行 save';
            }
            return runCommandItem(latest, {...execCtx, params});
        };
    });

    return {
        snapshot: (): UISnapshotData => {
            const ctx = read();
            const form = menuForm(ctx);
            return {
                view: ctx.view,
                title: '系统设置 > 功能',
                mode: ctx.dirty ? 'form' : 'list',
                guide: GUIDE,
                actions: [
                    ...ctx.commands.map((item) => ({
                        id: item.key,
                        label: item.label,
                        group: 'toolbar' as const,
                        danger: item.danger,
                        waitConfirm: item.waitConfirm,
                        disabled: item.disabled,
                        disabledReason: commandDisabledReason(item, ctx),
                    })),
                    ...tableBridge.actions(),
                    ...(form ? formWriteActions() : []),
                ],
                tables: [
                    tableBridge.data({
                        unreadableReason: ctx.loading ? '功能树正在加载，稍等片刻再取数' : null,
                    }),
                ],
                form,
            };
        },
        handlers,
        approval: (actionId, params) => approvalForCommand(read().commands, actionId, params),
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
    };
}
