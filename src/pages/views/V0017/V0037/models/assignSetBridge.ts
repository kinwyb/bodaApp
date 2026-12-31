import {ErrorMessage} from '@/api/request';
import type {UIAction, UIField, UIForm, UIGuide} from '@/pages/agent/protocol';
import {
    createFormWriteActions,
    createFormWriteHandlers,
    createFormWriter,
    type FormFieldSpec,
    type UIBridgeHandler,
    type UIDialogHost,
} from '@/pages/agent/ui-bridge';

/**
 * 「左右两栏穿梭」弹窗的公共界面桥（分配角色 / 分配组织共用）。
 *
 * 这两个弹窗的交互是同构的：左侧未分配、右侧已分配，箭头按钮点一下就调接口生效，
 * 没有「保存」按钮 —— 所以不用 `createDialogFormBridge`（它的 `form.submit` 语义是「改完再提交」），
 * 而是把「已分配集合」暴露成一个字段：写它 = 算差集 → 多退少补逐条调接口 → 立即生效。
 */

/** 穿梭列表的一项：主键 + 显示名 */
export type AssignItem = {
    key: string;
    name: string;
};

/** 弹窗交给桥的东西：只有状态与能力 */
export type AssignSetBridgeContext = {
    /** 弹窗 id（userRoleSet / userOrgSet） */
    id: string;
    /** 标题：{工号}角色设置 / {工号}组织设置 */
    title: string;
    /** 记录 id（用户ID） */
    recordId: string;
    /** 已分配项（右侧列表） */
    assigned: AssignItem[];
    /** 未分配项（左侧列表） */
    available: AssignItem[];
    loading: boolean;
    busy: boolean;
    /** 已分配字段 id（RoleIDs / OrgIDs）：写的是完整目标集合 */
    fieldId: string;
    fieldLabel: string;
    /** 未分配字段 id（AvailableRoleIDs / AvailableOrgIDs）：只读 */
    availableFieldId: string;
    availableFieldLabel: string;
    /** 业务名词：角色 / 组织（拼回执和 guide 用） */
    term: string;
    /** 把「已分配」改成给定集合（值可能是主键也可能是名称）：多退少补逐条调接口 */
    applyKeys: (keys: string[]) => Promise<{ok: boolean; message: string}>;
    close: () => void;
};

export type ApplyAssignKeysOptions = {
    /** 当前全部候选（已分配 + 未分配） */
    all: AssignItem[];
    /** 当前已分配的主键 */
    current: string[];
    /** 目标已分配集合：主键或名称都行 */
    wanted: string[];
    /** 单个项的新增 / 移除调用 */
    add: (key: string) => Promise<unknown>;
    remove: (key: string) => Promise<unknown>;
    /** 业务名词：角色 / 组织 */
    term: string;
    /** 接口失败时的兜底文案 */
    fallback: string;
};

export type ApplyAssignKeysResult = {
    ok: boolean;
    message: string;
    /** 解析后的目标主键集合（ok=true 时才有意义） */
    wanted: string[];
};

/**
 * 按「目标集合」算差异并逐条调接口。
 *
 * 只对差异部分发请求：同一个角色不会被重复添加、也不会先删再加。
 * 中途失败就停下（旧客户端的箭头是一次一条，失败即停），由调用方重新拉一遍列表对齐状态。
 */
export async function applyAssignKeys(options: ApplyAssignKeysOptions): Promise<ApplyAssignKeysResult> {
    const {all, current, term} = options;
    const wanted: string[] = [];
    for (const raw of options.wanted) {
        const text = raw.trim();
        if (!text) continue;
        const lower = text.toLowerCase();
        const hit = all.find((item) => item.key === text)
            ?? all.find((item) => item.name.trim() === text)
            ?? all.find((item) => item.name.trim().toLowerCase() === lower);
        if (!hit) {
            return {
                ok: false,
                message: `找不到${term}「${text}」：可选值见 ${term} 字段的 hint（名称=主键）`,
                wanted: [],
            };
        }
        if (!wanted.includes(hit.key)) wanted.push(hit.key);
    }

    const added = wanted.filter((key) => !current.includes(key));
    const removed = current.filter((key) => !wanted.includes(key));
    try {
        for (const key of added) await options.add(key);
        for (const key of removed) await options.remove(key);
    } catch (error) {
        return {ok: false, message: ErrorMessage(error, options.fallback), wanted: []};
    }
    return {
        ok: true,
        message: `已更新已分配${term}：新增 ${added.length} 个、移除 ${removed.length} 个`,
        wanted,
    };
}

/** 解析写入的集合：数组、或逗号 / 空格分隔的字符串（空串 = 清空成「没有已分配项」） */
function parseKeys(value: unknown): string[] {
    if (Array.isArray(value)) {
        return value.map((item) => String(item ?? '').trim()).filter(Boolean);
    }
    return String(value ?? '')
        .split(/[,，;；\s]+/)
        .map((item) => item.trim())
        .filter(Boolean);
}

type FieldSpec = FormFieldSpec & {hint?: string};

function allItems(ctx: AssignSetBridgeContext): AssignItem[] {
    return [...ctx.assigned, ...ctx.available];
}

function fieldsOf(ctx: AssignSetBridgeContext): FieldSpec[] {
    return [
        {
            id: ctx.fieldId,
            label: ctx.fieldLabel,
            type: 'text',
            hint: `已分配${ctx.term}的主键，多个用逗号分隔（写名称也行；空串 = 全部移除）。可选值：`
                + (allItems(ctx).length > 0
                    ? allItems(ctx).map((item) => `${item.name || item.key}=${item.key}`).join('、')
                    : '当前没有可选值'),
        },
        {
            id: ctx.availableFieldId,
            label: ctx.availableFieldLabel,
            type: 'readonly',
            readOnly: true,
            readOnlyReason: `未分配${ctx.term}是 ${ctx.fieldId} 的差集；要增删请写 ${ctx.fieldId}`,
            hint: `只读：未分配${ctx.term}是 ${ctx.fieldId} 的差集；要增删请写 ${ctx.fieldId}`,
        },
    ];
}

function lockReasonOf(ctx: AssignSetBridgeContext): string | null {
    if (ctx.loading) return `${ctx.term}列表还在加载，稍候`;
    if (ctx.busy) return `正在保存${ctx.term}，稍候`;
    return null;
}

function toUIField(spec: FieldSpec, value: string): UIField {
    return {
        id: spec.id,
        label: spec.label,
        type: spec.type,
        value,
        required: spec.required,
        readOnly: spec.readOnly,
        hint: spec.hint,
    };
}

export function createAssignSetBridge(read: () => AssignSetBridgeContext): UIDialogHost {
    const fieldId = read().fieldId;
    const term = read().term;

    const writer = createFormWriter({
        fields: () => fieldsOf(read()),
        fieldLock: () => lockReasonOf(read()),
        // 没有纯前端可写的字段：所有写入都落到下面的 sequenced 里（要调接口）
        write: () => undefined,
        sequenced: [
            {
                id: fieldId,
                run: async (value) => {
                    const keys = parseKeys(value);
                    return await read().applyKeys(keys);
                },
            },
        ],
    });

    const guide: UIGuide = {
        summary: `给用户分配${term}：${fieldId} 里保留的${term}立即挂到该用户，移出的立即解除`,
        steps: [
            `先看 form.fields 里 ${fieldId}（已分配）与 ${read().availableFieldId}（未分配），`
            + `可选值对照写在 ${fieldId} 的 hint 里（${term}名称=主键）`,
            `用 form.setMany 一次写 ${fieldId}（主键或名称，多个用逗号）：只对差异部分逐条调接口增删，立即生效`,
            '关闭用 form.cancel',
        ],
        cautions: [
            '这个弹窗没有保存按钮：每次写字段都会立即调接口生效',
            `${fieldId} 写的是完整的目标集合（不是只写新增项）：不在里面的已分配${term}会被移除；写空串 = 全部移除`,
            '接口调用期间字段会锁定，等回执后再继续',
        ],
    };

    const handlers: Record<string, UIBridgeHandler> = {
        ...createFormWriteHandlers(writer),
        'form.cancel': () => {
            read().close();
            return `已关闭${read().term}设置弹窗`;
        },
    };

    return {
        snapshot: (): UIForm => {
            const ctx = read();
            const values: Record<string, string> = {
                [ctx.fieldId]: ctx.assigned.map((item) => item.key).join(','),
                [ctx.availableFieldId]: ctx.available.map((item) => item.key).join(','),
            };
            return {
                id: ctx.id,
                title: ctx.title,
                mode: 'edit',
                recordId: ctx.recordId,
                fields: fieldsOf(ctx).map((spec) => toUIField(spec, values[spec.id] ?? '')),
                errors: [],
            };
        },
        actions: (): UIAction[] => {
            const ctx = read();
            const lock = lockReasonOf(ctx);
            return [
                ...createFormWriteActions(fieldsOf(ctx)).map((action) => ({
                    ...action,
                    effect: 'action' as const,
                    disabled: Boolean(lock),
                    disabledReason: lock ?? undefined,
                })),
                {
                    id: 'form.cancel',
                    label: `关闭${ctx.term}设置`,
                    group: 'form',
                    effect: 'action' as const,
                },
            ];
        },
        handlers,
        guide,
        ready: () => !read().loading,
    };
}
