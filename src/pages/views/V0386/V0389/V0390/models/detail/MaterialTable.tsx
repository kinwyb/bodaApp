import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef} from 'react';
import {message} from 'antd';
import {ncBaseApi} from '@/api/modules/nc/base';
import {ncMaterialApi} from '@/api/modules/nc/material';
import type {NCProductor} from '@/api/schemas/nc/NCBase';
import type {NCMaterial, NCMaterialVFree} from '@/api/schemas/nc/NCMaterial';
import {ErrorMessage} from '@/api/request';
import type {AppColumnDef, GridTableEditableCellInfo} from '@/components/grid-table';
import type {EditorRowAccessor} from '@/components/grid-table/editors/antd-editors';
import {ANTD_INPUT_EDITOR, ANTD_NUMBER_EDITOR} from '@/components/grid-table/editors/register';
import {ensureUseVFrees, primeUseVFrees, readUseVFrees} from '@/components/nc/bomMatrix/vfreeCache';
import NCMaterialModal, {MATERIAL_EDITOR} from '@/components/nc/materialModal';
import NCMaterialVFreeModal, {MATERIAL_VFREE_EDITOR} from '@/components/nc/materialVFreeModal';
import NCProductorModal, {PRODUCTOR_EDITOR} from '@/components/nc/productorModal';
import {scopedEditorKey, useEditorScope} from '@/components/nc/bomMatrix/editorScope';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import type {MaterialRow} from '../../types';
import {EditableDetailTable, type EditableTableApi} from './EditableDetailTable';
import {createMaterialRow} from './rows';

/** BOM 表对外只暴露这一种行对象，桥与表单不再用通用 Record */
export type MaterialTableApi = EditableTableApi<MaterialRow>;

type Props = {
    value: MaterialRow[];
    onChange: (rows: MaterialRow[]) => void;
    onDelete: (row: MaterialRow) => Promise<boolean>;
    editable?: boolean;
};

/** 可编辑列；序号由表格按行序生成，不在这里 */
const FIELDS = [
    'MaterialCode',
    'VFree4Name',
    'VFree6Name',
    'VFree7Name',
    'VFree8Name',
    'Productor',
    'Tension',
    'ComponentVal',
] as const satisfies ReadonlyArray<keyof MaterialRow & string>;

/** BOM 表的普通编辑器；物料 / 辅助属性 / 供应商在组件里换成 NC 选择控件 */
const EDITORS = {
    ...Object.fromEntries(FIELDS.map((field) => [field, ANTD_INPUT_EDITOR])),
    // 张力 / 成分比是数字列
    Tension: ANTD_NUMBER_EDITOR,
    ComponentVal: ANTD_NUMBER_EDITOR,
};

/** 换物料时旧物料的辅助属性全部失效，名称与编码一起清掉 */
const VFREE_CLEAR_FIELDS: Partial<MaterialRow> = {
    VFree4Name: '',
    VFree4: '',
    VFree6Name: '',
    VFree6: '',
    VFree7Name: '',
    VFree7: '',
    VFree8Name: '',
    VFree8: '',
};

/** 数字编辑器回传 number；接口这两列是字符串，统一收敛成不带多余格式的文本 */
const toNumericText = (value: unknown): string => {
    const text = toStringOrEmpty(value).trim();
    if (!text) return '';
    const number = Number(text);
    return Number.isFinite(number) ? String(number) : text;
};

/**
 * 织造工艺详情里的「BOM」表。
 *
 * 与尺寸规格表共用底层表格交互，但列、可编辑字段、编辑器和对外 API 都独立。
 * 物料编码与 MaterialVID 的联动属于这张表自己的写入规则，不会影响尺寸表。
 */
export const MaterialTable = forwardRef<MaterialTableApi, Props>(function MaterialTable(
    {value, onChange, onDelete, editable = true},
    ref,
) {
    const {t} = usePageI18n();
    const tableRef = useRef<MaterialTableApi | null>(null);
    /** 每个表实例领一个编辑器名：vtable 的编辑器注册是全局同名先到先得 */
    const editorScope = useEditorScope();
    const materialEditorKey = useMemo(
        () => scopedEditorKey(MATERIAL_EDITOR, editorScope),
        [editorScope],
    );
    const vfreeEditorKey = useMemo(
        () => scopedEditorKey(MATERIAL_VFREE_EDITOR, editorScope),
        [editorScope],
    );
    const productorEditorKey = useMemo(
        () => scopedEditorKey(PRODUCTOR_EDITOR, editorScope),
        [editorScope],
    );

    useImperativeHandle(ref, () => ({
        getRows: () => tableRef.current?.getRows() ?? [],
        addRow: (values, afterRowId) => tableRef.current?.addRow(values, afterRowId) ?? '',
        updateRow: (rowId, patch) => tableRef.current?.updateRow(rowId, patch) ?? false,
        applyRow: (rowId, fields) => tableRef.current?.applyRow(rowId, fields) ?? false,
        removeRow: (rowId) => tableRef.current?.removeRow(rowId) ?? Promise.resolve(false),
        setRows: (rows) => tableRef.current?.setRows(rows),
    }), []);

    /**
     * 选中物料后整组回填。
     *
     * 编码只是界面入口：`MaterialVID` 是保存要用的关联键，名称 / 规格 / 型号 / 单位
     * 都由物料档案带出。只写编码会留下「编码是新的、名称还是上一个物料」的半截数据。
     */
    const applyMaterial = useCallback((activeRow: EditorRowAccessor | null, material: NCMaterial) => {
        const previousVID = toStringOrEmpty(activeRow?.record?.MaterialVID);
        const fields: Record<string, unknown> = {
            MaterialCode: material.code,
            MaterialVID: material.pk_material,
            MaterialName: material.name,
            MaterialSpec: material.materialspec,
            MaterialType: material.materialtype,
            Unit: material.measdoc,
            UnitID: material.pk_measdoc,
        };
        if (previousVID && previousVID !== toStringOrEmpty(material.pk_material)) {
            Object.assign(fields, VFREE_CLEAR_FIELDS);
        }
        activeRow?.setFields(fields);
        activeRow?.endEdit();
    }, []);

    /** 直接在格子里输入编码回车：与弹窗选中走同一条回填路径 */
    const handleInputCode = useCallback(async (code: string, activeRow: EditorRowAccessor) => {
        const keyword = toStringOrEmpty(code).trim();
        if (!keyword) return;
        try {
            const result = await ncMaterialApi.query({code: keyword});
            const materials = result.data ?? [];
            const material = materials.find((item) => item.code === keyword) ?? materials[0];
            if (!material) {
                void message.warning(`未找到物料：${keyword}`);
                return;
            }
            applyMaterial(activeRow, material);
        } catch (error) {
            void message.error(ErrorMessage(error, '物料查询失败'));
        }
    }, [applyMaterial]);

    /** 辅助属性弹窗选中：名称与主键一起回填，主键保存时要带上 */
    const applyVFree = useCallback((activeRow: EditorRowAccessor | null, vfree: NCMaterialVFree) => {
        const fieldName = toStringOrEmpty(activeRow?.field);
        const idField = fieldName.replace(/Name$/i, '');
        if (!fieldName || !idField) return;
        activeRow?.setFields({
            [fieldName]: vfree.name,
            [idField]: vfree.pk_defdoc,
        });
        activeRow?.endEdit();
    }, []);

    /** 供应商选中：名称 + 主键一起回填，ProductorID 不在列里但保存要用 */
    const applyProductor = useCallback((activeRow: EditorRowAccessor | null, productor: NCProductor) => {
        activeRow?.setFields({
            Productor: productor.name,
            ProductorID: productor.pk_defdoc,
        });
        activeRow?.endEdit();
    }, []);

    /** 直接在供应商格里输入编码 / 名称回车：基础档案全量返回，在内存里精确匹配 */
    const handleInputProductor = useCallback(async (input: string, activeRow: EditorRowAccessor) => {
        const keyword = toStringOrEmpty(input).trim();
        if (!keyword) return;
        try {
            const result = await ncBaseApi.productor();
            const matched = (result.data ?? []).find((item) =>
                toStringOrEmpty(item.code).trim() === keyword
                || toStringOrEmpty(item.name).trim() === keyword,
            );
            if (!matched) {
                void message.warning(`未找到生产厂商：${keyword}`);
                return;
            }
            applyProductor(activeRow, matched);
        } catch (error) {
            void message.error(ErrorMessage(error, '生产厂商查询失败'));
        }
    }, [applyProductor]);

    /** 行里的物料变了就预热「这个物料能用哪些辅助属性」，双击时 canEditCell 才能同步判断 */
    useEffect(() => {
        primeUseVFrees(value.map((row) => toStringOrEmpty(row.MaterialVID)));
    }, [value]);

    /**
     * 辅助属性列必须挂在具体物料上：没有物料时不给进编辑态；
     * 缓存还没回来时先拦一次并补请求，避免拿一个空候选列表让用户白点。
     */
    const canEditCell = useCallback((info: GridTableEditableCellInfo) => {
        const field = info.field.toLowerCase();
        if (!field.startsWith('vfree')) return true;
        const materialVID = toStringOrEmpty((info.record as MaterialRow | undefined)?.MaterialVID);
        if (!materialVID) return false;
        const useVFrees = readUseVFrees(materialVID);
        if (useVFrees === undefined) {
            void ensureUseVFrees(materialVID);
            return false;
        }
        return useVFrees.includes(field.replace('name', ''));
    }, []);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'SortNo', title: t('序号'), maxWidth: 40, dataType: 'int'},
        {field: 'MaterialCode', title: t('原料编码'), maxWidth: 130},
        {field: 'MaterialName', title: t('原材料'), width: 170, fillRemaining: true},
        {field: 'VFree4Name', title: t('批号/规格'), maxWidth: 130},
        {field: 'VFree6Name', title: t('颜色'), maxWidth: 100},
        {field: 'VFree7Name', title: t('捻向'), maxWidth: 100},
        {field: 'VFree8Name', title: t('特性'), maxWidth: 100},
        {field: 'Productor', title: t('生产厂商'), maxWidth: 130},
        {field: 'Tension', title: t('张力'), maxWidth: 90, dataType: 'double', style: {textAlign: 'right'}},
        {field: 'ComponentVal', title: t('成分比(%)'), maxWidth: 110, dataType: 'double', style: {textAlign: 'right'}},
    ], [t]);

    const createRow = useCallback((key: string) => createMaterialRow(key), []);
    /** 数字编辑器给的是 number；接口 schema 里这两列是字符串，落回行里时统一成字符串 */
    const handleChange = useCallback((rows: MaterialRow[]) => {
        rows.forEach((row) => {
            row.Tension = toNumericText(row.Tension);
            row.ComponentVal = toNumericText(row.ComponentVal);
        });
        onChange([...rows]);
    }, [onChange]);
    const editors = useMemo<Record<string, string | true>>(
        () => ({
            ...EDITORS,
            MaterialCode: materialEditorKey,
            VFree4Name: vfreeEditorKey,
            VFree6Name: vfreeEditorKey,
            VFree7Name: vfreeEditorKey,
            VFree8Name: vfreeEditorKey,
            Productor: productorEditorKey,
        }),
        [materialEditorKey, productorEditorKey, vfreeEditorKey],
    );

    return (
        <>
            <EditableDetailTable
                ref={tableRef}
                value={value}
                fields={FIELDS}
                columns={columns}
                editors={editors}
                canEditCell={canEditCell}
                onChange={handleChange}
                onDelete={onDelete}
                createRow={createRow}
                editable={editable}
                flush
            />
            <NCMaterialModal
                open={false}
                isEditor
                editorKey={materialEditorKey}
                onSelect={(material: NCMaterial, activeRow: EditorRowAccessor | null) => {
                    applyMaterial(activeRow, material);
                }}
                onInput={(code, activeRow) => {
                    void handleInputCode(code, activeRow);
                }}
            />
            <NCMaterialVFreeModal
                open={false}
                isEditor
                editorKey={vfreeEditorKey}
                viewProps={(row) => ({
                    materialVID: toStringOrEmpty(row?.record?.MaterialVID),
                    vfreeField: toStringOrEmpty(row?.field).toLowerCase().replace('name', ''),
                })}
                onSelect={(vfree: NCMaterialVFree, activeRow: EditorRowAccessor | null) => {
                    applyVFree(activeRow, vfree);
                }}
            />
            <NCProductorModal
                open={false}
                isEditor
                editorKey={productorEditorKey}
                onSelect={(productor: NCProductor, activeRow: EditorRowAccessor | null) => {
                    applyProductor(activeRow, productor);
                }}
                onInput={(input, activeRow) => {
                    void handleInputProductor(input, activeRow);
                }}
            />
        </>
    );
});
