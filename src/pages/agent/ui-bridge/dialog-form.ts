import type {UIAction, UIField, UIForm, UIGuide} from '@/pages/agent/protocol';
import {
    createFormWriteActions,
    createFormWriteHandlers,
    createFormWriter,
    type FieldOutcome,
    type FormFieldSpec,
    toAgentValue,
} from './form';
import type {UIBridgeHandler, UIDialogHost} from './types';

export type DialogFormField = FormFieldSpec & {hint?: string};

export type DialogFormOutcome = {ok: boolean; message: string};

export type DialogFormBridgeContext = {
    id: string;
    title: string;
    mode?: UIForm['mode'];
    recordId?: string | null;
    fields: () => DialogFormField[];
    values: () => Record<string, unknown>;
    /** 没有写入能力时（上传/纯确认弹窗）不提供 form.set* */
    write?: (patch: Record<string, unknown>) => void;
    errors?: () => string[];
    /** 整个弹窗此刻为什么不能改（加载中 / 保存中） */
    lockReason?: () => string | null;
    submit: () => Promise<DialogFormOutcome>;
    close: () => void;
    extraActions?: () => UIAction[];
    extraHandlers?: Record<string, UIBridgeHandler>;
    guide?: UIGuide;
    ready?: () => boolean;
};

/**
 * 单表单弹窗的通用桥。
 *
 * 分身 read 模式下，这些弹窗本质上全是写操作：字段写入与提交都必须标成 `action`。
 * 公共 `createFormWriteActions` 会把 `form.set*` 命名成幂等 state，所以这里显式覆盖，
 * 避免只读分身误改弹窗字段。
 */
export function createDialogFormBridge(read: () => DialogFormBridgeContext): UIDialogHost {
    const writer = createFormWriter({
        fields: () => read().fields(),
        fieldLock: (fieldId) => {
            const ctx = read();
            const field = ctx.fields().find((item) => item.id === fieldId);
            if (!field) return `弹窗没有字段「${fieldId}」`;
            if (field.readOnly) return field.readOnlyReason ?? '该字段只读';
            return ctx.lockReason?.() ?? null;
        },
        write: (patch) => read().write?.(patch),
    });

    const currentFields = (): UIField[] => {
        const ctx = read();
        const values = ctx.values();
        return ctx.fields().map((field) => ({
            id: field.id,
            label: field.label,
            type: field.type,
            value: toAgentValue(values[field.id]),
            required: field.required,
            options: field.options,
            readOnly: field.readOnly || Boolean(ctx.lockReason?.()),
            readOnlyReason: field.readOnlyReason ?? ctx.lockReason?.() ?? undefined,
            hint: field.hint,
        }));
    };

    const actions = (): UIAction[] => {
        const ctx = read();
        const lock = ctx.lockReason?.();
        const writes = ctx.write
            ? createFormWriteActions(ctx.fields()).map((action) => ({
                ...action,
                effect: 'action' as const,
                disabled: Boolean(lock),
                disabledReason: lock ?? undefined,
            }))
            : [];
        return [
            ...writes,
            ...(ctx.extraActions?.() ?? []),
            {
                id: 'form.submit',
                label: '保存',
                group: 'form',
                effect: 'action',
                disabled: Boolean(lock),
                disabledReason: lock ?? undefined,
            },
            {id: 'form.cancel', label: '取消（关闭弹窗）', group: 'form', effect: 'action'},
        ];
    };

    const submit = async (): Promise<string> => {
        const outcome = await read().submit();
        if (!outcome.ok) throw new Error(outcome.message || '保存未完成，弹窗没有给出原因');
        return outcome.message || '已保存';
    };

    return {
        snapshot: (): UIForm => {
            const ctx = read();
            return {
                id: ctx.id,
                title: ctx.title,
                mode: ctx.mode ?? 'edit',
                recordId: ctx.recordId ?? null,
                fields: currentFields(),
                errors: ctx.errors?.() ?? [],
            };
        },
        actions,
        handlers: {
            ...(read().write ? createFormWriteHandlers(writer) : {}),
            ...(read().extraHandlers ?? {}),
            'form.submit': submit,
            'form.cancel': () => {
                read().close();
                return '已关闭弹窗';
            },
        },
        guide: read().guide,
        ready: () => read().ready?.() ?? true,
    };
}

/** 给“字段写入本身要查库/解析”的场景复用同一份回执结构 */
export type {FieldOutcome};
