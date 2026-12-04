import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef} from 'react';
import {message} from 'antd';
import {ncBaseApi} from '@/api/modules/nc/base';
import {ncMaterialApi} from '@/api/modules/nc/material';
import {ErrorMessage} from '@/api/request';
import type {NCProductor} from '@/api/schemas/nc/NCBase';
import type {NCMaterial, NCMaterialVFree} from '@/api/schemas/nc/NCMaterial';
import type {AppColumnDef, GridTableEditableCellInfo} from '@/components/grid-table';
import type {EditorRowAccessor} from '@/components/grid-table/editors/antd-editors';
import {ANTD_INPUT_EDITOR} from '@/components/grid-table/editors/register';
import {scopedEditorKey, useEditorScope} from '@/components/nc/bomMatrix/editorScope';
import {ensureUseVFrees, primeUseVFrees, readUseVFrees} from '@/components/nc/bomMatrix/vfreeCache';
import NCMaterialModal, {MATERIAL_EDITOR} from '@/components/nc/materialModal';
import NCMaterialVFreeModal, {MATERIAL_VFREE_EDITOR} from '@/components/nc/materialVFreeModal';
import NCProductorModal, {PRODUCTOR_EDITOR} from '@/components/nc/productorModal';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import {EditableDetailTable, type EditableTableApi} from '../../../V0390/models/detail/EditableDetailTable';
import type {BomRow} from '../../types';
import {createBomRow} from './rows';

/** BOM 表对外只暴露这一种行对象 */
export type BomTableApi = EditableTableApi<BomRow>;

type Props = {
    value: BomRow[];
    onChange: (rows: BomRow[]) => void;
    onDelete: (row: BomRow) => Promise<boolean>;
    editable?: boolean;
};

/** 可编辑列；序号由表格按行序生成，不在这里 */
const FIELDS = [
    'MaterialCode',
    'VFree1Name',
    'VFree4Name',
    'VFree6Name',
    'VFree7Name',
    'Num',
    'Unit',
    'Productor',
    'Loss',
    'Memo',
] as const satisfies ReadonlyArray<keyof BomRow & string>;

/** 换物料时旧物料的辅助属性与供应商全部失效（旧站 getvalue 就是这么清的） */
const MATERIAL_CLEAR_FIELDS: Partial<BomRow> = {
    VFree1: '',
    VFree1Name: '',
    VFree4: '',
    VFree4Name: '',
    VFree5: '',
    VFree5Name: '',
    VFree6: '',
    VFree6Name: '',
    VFree7: '',
    VFree7Name: '',
    VFree8: '',
    VFree8Name: '',
    VFree9: '',
    VFree9Name: '',
    Productor: '',
    ProductorID: '',
};

/**
 * 缝制工艺详情里的「缝制bom」表。
 *
 * 底层表格交互（序号重排、末尾空白行、右键增删、删除选中行）复用 V0390 的
 * `EditableDetailTable`；本文件只负责这张表的列、可编辑字段、NC 选择控件与回填规则。
 */
export const BomTable = forwardRef<BomTableApi, Props>(function BomTable(
    {value, onChange, onDelete, editable = true},
    ref,
) {
    const {t} = usePageI18n();
    const tableRef = useRef<BomTableApi | null>(null);
    /** 每个表实例领一个编辑器名：vtable 的编辑器注册是全局同名先到先得 */
    const editorScope = useEditorScope();
    const materialEditorKey = useMemo(() => scopedEditorKey(MATERIAL_EDITOR, editorScope), [editorScope]);
    const vfreeEditorKey = useMemo(() => scopedEditorKey(MATERIAL_VFREE_EDITOR, editorScope), [editorScope]);
    const productorEditorKey = useMemo(() => scopedEditorKey(PRODUCTOR_EDITOR, editorScope), [editorScope]);

    useImperativeHandle(ref, () => ({
        getRows: () => tableRef.current?.getRows() ?? [],
        addRow: (values, afterRowId) => tableRef.current?.addRow(values, afterRowId) ?? '',
        updateRow: (rowId, patch) => tableRef.current?.updateRow(rowId, patch) ?? false,
        applyRow: (rowId, fields) => tableRef.current?.applyRow(rowId, fields) ?? false,
        removeRow: (rowId) => tableRef.current?.removeRow(rowId) ?? Promise.resolve(false),
        setRows: (rows) => tableRef.current?.setRows(rows),
    }), []);

    /**
     * 选中物料后整组回填：编码只是入口，VID / 名称 / 规格 / 型号 / 单位都由物料档案带出，
     * 批号用物料自带的 def10 / def11（旧站 getvalue 的规则）。
     */
    const applyMaterial = useCallback((activeRow: EditorRowAccessor | null, material: NCMaterial) => {
        activeRow?.setFields({
            ...MATERIAL_CLEAR_FIELDS,
            MaterialCode: material.code ?? '',
            MaterialVID: material.pk_material ?? '',
            MaterialName: material.name ?? '',
            MaterialSpec: material.materialspec ?? '',
            MaterialType: material.materialtype ?? '',
            Unit: material.measdoc ?? '',
            UnitID: material.pk_measdoc ?? '',
            VFree4: material.def10 ?? '',
            VFree4Name: material.def11 ?? '',
        });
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
            [fieldName]: vfree.name ?? '',
            [idField]: vfree.pk_defdoc ?? '',
        });
        activeRow?.endEdit();
    }, []);

    /** 供应商选中：名称 + 主键一起回填，ProductorID 不在列里但保存要用 */
    const applyProductor = useCallback((activeRow: EditorRowAccessor | null, productor: NCProductor) => {
        activeRow?.setFields({
            Productor: productor.name ?? '',
            ProductorID: productor.pk_defdoc ?? '',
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

    const canEditCell = useCallback((info: GridTableEditableCellInfo) => {
        const field = info.field.toLowerCase();
        if (!field.startsWith('vfree')) return true;
        const materialVID = toStringOrEmpty((info.record as BomRow | undefined)?.MaterialVID);
        if (!materialVID) return false;
        const useVFrees = readUseVFrees(materialVID);
        if (useVFrees === undefined) {
            void ensureUseVFrees(materialVID);
            return false;
        }
        return useVFrees.includes(field.replace('name', ''));
    }, []);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'SortNo', title: t('序号'), maxWidth: 45, dataType: 'int'},
        {field: 'MaterialCode', title: t('物料编码'), maxWidth: 130},
        {field: 'MaterialName', title: t('物料名称'), width: 160, fillRemaining: true},
        {field: 'MaterialSpec', title: t('规格'), maxWidth: 90},
        {field: 'MaterialType', title: t('型号'), maxWidth: 90},
        {field: 'VFree1Name', title: t('款号'), maxWidth: 95},
        {field: 'VFree4Name', title: t('批号'), maxWidth: 100},
        {field: 'VFree6Name', title: t('颜色'), maxWidth: 85},
        {field: 'VFree7Name', title: t('尺码'), maxWidth: 75},
        {field: 'Num', title: t('单件用量'), maxWidth: 90},
        {field: 'Unit', title: t('单位'), maxWidth: 70},
        {field: 'Productor', title: t('生产厂商'), maxWidth: 110},
        {field: 'Loss', title: t('损耗'), maxWidth: 60},
        {field: 'Memo', title: t('备注'), maxWidth: 130},
    ], [t]);

    const createRow = useCallback((key: string) => createBomRow(key), []);

    const editors = useMemo<Record<string, string | true>>(
        () => ({
            ...Object.fromEntries(FIELDS.map((field) => [field, ANTD_INPUT_EDITOR])),
            MaterialCode: materialEditorKey,
            VFree1Name: vfreeEditorKey,
            VFree4Name: vfreeEditorKey,
            VFree6Name: vfreeEditorKey,
            VFree7Name: vfreeEditorKey,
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
                onChange={onChange}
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
