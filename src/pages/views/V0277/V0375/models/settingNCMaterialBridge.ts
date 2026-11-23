/**
 * 「设置NC物料」弹窗的界面桥（C# SettingNCMaterial）。
 *
 * 很小的一个弹窗：看款式物料名称、选一个 NC 物料（2 / 3 开头）、绑定。
 * 字段写入复用通用引擎；物料编码是顺序字段（写编码查库带出），绑定是 form.submit。
 */

import type {FormInstance} from 'antd';
import {ncMaterialApi} from '@/api/modules/nc/material.ts';
import type {NCMaterial} from '@/api/schemas/nc/NCMaterial.ts';
import type {UIAction, UIField, UIForm, UIGuide} from '@/pages/agent/protocol';
import {
    createFormWriteHandlers,
    createFormWriter,
    type FieldOutcome,
    type FormFieldSpec,
    toAgentValue,
    type UIDialogHost,
} from '@/pages/agent/ui-bridge';
import {toStringOrEmpty} from '@/utils';

const FIELDS: FormFieldSpec[] = [
    {id: 'StyleMaterialName', label: '款式物料名称', type: 'readonly', readOnly: true, readOnlyReason: '由右键的那一行物料带出，不可改'},
    {id: 'MaterialCode', label: 'NC物料编码', type: 'text'},
];

const GUIDE: UIGuide = {
    summary: '设置NC物料：给工艺包的款式物料绑定一个 NC 物料（2 / 3 开头）',
    steps: [
        '用 form.set MaterialCode 写 NC 物料编码（会先查库，唯一命中才回填）；或让用户在界面上用物料选择器选',
        'form.submit 绑定；成功后弹窗关闭，页面会刷新物料信息',
        '不绑定就 form.cancel 关闭',
    ],
    terms: {NC物料编码: 'MaterialCode，2 或 3 开头的 NC 物料编码'},
    cautions: ['绑定是真的写库：form.submit 成功后款式物料就指向这个 NC 物料了'],
};

const ACTIONS: UIAction[] = [
    {
        id: 'form.set',
        label: '设置NC物料编码',
        group: 'form',
        params: [
            {name: 'field', type: 'text', required: true, hint: '字段 id，这里就是 MaterialCode'},
            {name: 'value', type: 'text', hint: 'NC 物料编码（2 / 3 开头）'},
        ],
    },
    {id: 'form.submit', label: '绑定', group: 'form'},
    {id: 'form.cancel', label: '取消（关闭弹窗）', group: 'form'},
];

export type SettingNCMaterialBridgeContext = {
    title: string;
    form: FormInstance<Record<string, unknown>>;
    /** 选中 NC 物料（与界面上选择器选中同一条路） */
    applyMaterial: (material: NCMaterial) => void;
    /** 绑定（ok 只在真的写库成功后为 true） */
    bind: () => Promise<{ok: boolean; message: string}>;
    close: () => void;
};

/** 物料编码：按编码查库，只认 2 / 3 开头、唯一命中 */
async function setMaterialCode(ctx: SettingNCMaterialBridgeContext, value: unknown): Promise<FieldOutcome> {
    const code = toStringOrEmpty(value).trim();
    if (!code) return {ok: false, message: '未设置「NC物料编码」：清空请让用户在界面上点输入框的 ×'};
    let materials: NCMaterial[] = [];
    try {
        materials = (await ncMaterialApi.query({code})).data ?? [];
    } catch {
        return {ok: false, message: `未设置「NC物料编码」= ${code}：按编码查物料失败了（网络 / 后端），稍后重试`};
    }
    const matched = materials.filter((item) => {
        const c = toStringOrEmpty(item.code);
        return c.startsWith('2') || c.startsWith('3');
    });
    if (matched.length === 0) {
        return {ok: false, message: `未设置「NC物料编码」= ${code}：查不到 2 / 3 开头的 NC 物料，请让用户在界面上选`};
    }
    if (matched.length > 1) {
        return {ok: false, message: `未设置「NC物料编码」= ${code}：匹配到 ${matched.length} 个，请让用户在界面上挑一个`};
    }
    ctx.applyMaterial(matched[0]);
    return {ok: true, message: `已设置「NC物料编码」= ${code}（${toStringOrEmpty(matched[0].name)}）`};
}

export function createSettingNCMaterialBridge(read: () => SettingNCMaterialBridgeContext): UIDialogHost {
    const writer = createFormWriter({
        fields: () => FIELDS,
        fieldLock: () => null,
        write: (patch) => read().form.setFieldsValue(patch),
        sequenced: [{
            id: 'MaterialCode',
            run: (value: unknown): Promise<FieldOutcome> => setMaterialCode(read(), value),
        }],
    });
    return {
        snapshot: (): UIForm => {
            const ctx = read();
            const values = ctx.form.getFieldsValue();
            const fields: UIField[] = FIELDS.map((field) => ({
                id: field.id,
                label: field.label,
                type: field.type,
                value: toAgentValue(values[field.id]),
                readOnly: field.readOnly,
                hint: field.readOnlyReason,
            }));
            return {id: 'settingNCMaterial', title: ctx.title, mode: 'edit', recordId: null, fields, errors: []};
        },
        actions: () => ACTIONS,
        handlers: {
            ...createFormWriteHandlers(writer),
            'form.submit': async () => {
                const outcome = await read().bind();
                if (!outcome.ok) throw new Error(outcome.message || '绑定未完成');
                return outcome.message || '已绑定';
            },
            'form.cancel': () => {
                read().close();
                return '已关闭弹窗';
            },
        },
        guide: GUIDE,
        ready: () => true,
    };
}
