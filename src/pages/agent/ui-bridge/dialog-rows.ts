import type {UIAction, UIColumn, UIForm, UIGuide} from '@/pages/agent/protocol';
import {toStringOrEmpty} from '@/utils';
import {toArrayParam} from './form';
import type {UIBridgeHandler, UIDialogHost} from './types';

export type DialogRowsBridgeContext = {
    id: string;
    title: string;
    columns: UIColumn[];
    rowKey: string;
    getRows: () => Array<Record<string, unknown>>;
    setRows: (rows: Array<Record<string, unknown>>) => void;
    errors?: () => string[];
    lockReason?: () => string | null;
    submit: () => Promise<{ok: boolean; message: string}>;
    close: () => void;
    extraActions?: () => UIAction[];
    extraHandlers?: Record<string, UIBridgeHandler>;
    guide?: UIGuide;
    ready?: () => boolean;
};

function parsePatch(input: unknown): Record<string, unknown> | null {
    let source = input;
    if (typeof source === 'string') {
        try {
            source = JSON.parse(source) as unknown;
        } catch {
            return null;
        }
    }
    if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
    return source as Record<string, unknown>;
}

function coerceRow(
    row: Record<string, unknown>,
    columns: UIColumn[],
): Record<string, unknown> {
    const byField = new Map(columns.map((column) => [column.field, column]));
    const next = {...row};
    Object.entries(next).forEach(([field, value]) => {
        const column = byField.get(field);
        if (!column || value === null || value === undefined || value === '') return;
        if (column.type === 'number') {
            const number = Number(value);
            if (Number.isNaN(number)) throw new Error(`「${column.title}」不是数字：${String(value)}`);
            next[field] = number;
        } else if (column.type === 'boolean') {
            const text = String(value).trim().toLowerCase();
            next[field] = text === '1' || text === 'true' || text === '是' || text === 'y';
        }
    });
    return next;
}

/**
 * 表格型弹窗的通用桥。
 *
 * 明细读取是纯读；整份写入、改行、提交全部是 action —— 分身 read 模式不能改。
 */
export function createDialogRowsBridge(read: () => DialogRowsBridgeContext): UIDialogHost {
    const writable = () => {
        const lock = read().lockReason?.();
        if (lock) throw new Error(lock);
    };

    const actions = (): UIAction[] => {
        const ctx = read();
        const lock = ctx.lockReason?.();
        const disabled = Boolean(lock);
        return [
            {
                id: 'items.get',
                label: '读取弹窗明细',
                group: 'form',
                returns: 'result',
                effect: 'read',
                disabled,
                disabledReason: lock ?? undefined,
            },
            {
                id: 'items.set',
                label: '整份替换弹窗明细',
                group: 'form',
                effect: 'action',
                disabled,
                disabledReason: lock ?? undefined,
                params: [{
                    name: 'rows',
                    type: 'object',
                    required: true,
                    hint: `明细行数组（JSON）。列见 items.get 的 columns；主键字段 ${ctx.rowKey} 原样带回`,
                }],
            },
            {
                id: 'items.update',
                label: '改弹窗明细的一行',
                group: 'form',
                effect: 'action',
                disabled,
                disabledReason: lock ?? undefined,
                params: [
                    {name: 'rowId', type: 'text', required: true, hint: `行的 ${ctx.rowKey}，不是行号`},
                    {name: 'values', type: 'object', required: true, hint: '字段 → 新值（对象或 JSON 字符串）'},
                ],
            },
            ...(ctx.extraActions?.() ?? []),
            {id: 'form.submit', label: '保存', group: 'form', effect: 'action', disabled, disabledReason: lock ?? undefined},
            {id: 'form.cancel', label: '取消（关闭弹窗）', group: 'form', effect: 'action'},
        ];
    };

    const handlers: Record<string, UIBridgeHandler> = {
        'items.get': () => {
            const ctx = read();
            const rows = ctx.getRows();
            return {
                columns: ctx.columns,
                rowKey: ctx.rowKey,
                total: rows.length,
                rows,
                note: '改动只活在弹窗里，form.submit 保存才入库',
            };
        },
        'items.set': (params) => {
            writable();
            const rows = toArrayParam(params.rows);
            if (!rows) throw new Error('需要 rows：明细行数组或其 JSON 字符串');
            const normalized = rows
                .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object' && !Array.isArray(row))
                .map((row) => coerceRow(row, read().columns));
            if (normalized.length !== rows.length) throw new Error('rows 里每一行都必须是对象');
            read().setRows(normalized);
            return `已整份替换为 ${normalized.length} 行；改动只活在弹窗里，form.submit 保存才入库`;
        },
        'items.update': (params) => {
            const ctx = read();
            writable();
            const rowId = toStringOrEmpty(params.rowId).trim();
            if (!rowId) throw new Error(`需要 rowId：取 items.get rows[].${ctx.rowKey}`);
            const patch = parsePatch(params.values);
            if (!patch) throw new Error('需要 values：{字段: 新值}（对象或 JSON 字符串）');
            const rows = ctx.getRows();
            const index = rows.findIndex((row) => toStringOrEmpty(row[ctx.rowKey]) === rowId);
            if (index < 0) throw new Error(`没有 ${ctx.rowKey}=${rowId} 的行：先 items.get 重取 rowId`);
            const nextPatch = coerceRow(patch, ctx.columns);
            ctx.setRows(rows.map((row, i) => (i === index ? {...row, ...nextPatch} : row)));
            return `已改 ${ctx.rowKey}=${rowId} 的 ${Object.keys(patch).length} 个字段；改动只活在弹窗里`;
        },
        ...(read().extraHandlers ?? {}),
        'form.submit': async () => {
            const outcome = await read().submit();
            if (!outcome.ok) throw new Error(outcome.message || '保存未完成，弹窗没有给出原因');
            return outcome.message || '已保存';
        },
        'form.cancel': () => {
            read().close();
            return '已关闭弹窗';
        },
    };

    return {
        snapshot: (): UIForm => {
            const ctx = read();
            return {
                id: ctx.id,
                title: ctx.title,
                mode: 'edit',
                recordId: null,
                fields: [],
                errors: ctx.errors?.() ?? [],
            };
        },
        actions,
        handlers,
        guide: read().guide,
        ready: () => read().ready?.() ?? true,
    };
}
