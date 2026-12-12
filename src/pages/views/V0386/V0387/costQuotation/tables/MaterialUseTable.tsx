import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef} from 'react';
import {message} from 'antd';
import {ncMaterialApi} from '@/api/modules/nc/material';
import type {NCMaterial, NCMaterialConvert, NCMaterialVFree} from '@/api/schemas/nc/NCMaterial';
import {ErrorMessage} from '@/api/request';
import {EditableTable, type EditableTableApi} from '@/components/editable-table';
import type {AppColumnDef, GridTableEditableCellInfo} from '@/components/grid-table';
import type {EditorRowAccessor} from '@/components/grid-table/editors/antd-editors';
import {ensureUseVFrees, primeUseVFrees, readUseVFrees} from '@/components/nc/bomMatrix/vfreeCache';
import {scopedEditorKey, useEditorScope} from '@/components/nc/bomMatrix/editorScope';
import NCMaterialModal, {MATERIAL_EDITOR} from '@/components/nc/materialModal';
import NCMaterialConvertModal, {MATERIAL_CONVERT_EDITOR} from '@/components/nc/materialConvertModal';
import NCMaterialVFreeModal, {MATERIAL_VFREE_EDITOR} from '@/components/nc/materialVFreeModal';
import {ensureConverts, readConverts} from '@/components/nc/convertCache';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import {formatCost} from '../constants';
import {materialCostOf} from '../costMath';
import {createPackRow, createSewRow} from '../rows';
import {ANTD_NUMBER_EDITOR, BLANK_FIELDS, ensureQuotationEditors, isSummaryRecord, summaryOf} from '../tableSupport';
import type {PackRow, SewRow} from '../types';

/** 缝制 / 包装表对外只暴露这一种行对象 */
export type MaterialUseTableApi = EditableTableApi<SewRow>;

type Props = {
    /** 决定「物料名称」列的叫法（缝制物料 / 包装辅料） */
    variant: 'sew' | 'pack';
    value: SewRow[] | PackRow[];
    onChange: (rows: SewRow[]) => void;
    editable?: boolean;
};

const FIELDS = [
    'MaterialCode',
    'Color',
    'Qty',
    'Unit',
    'Sunhao',
    'Price',
    'Memo',
] as const satisfies ReadonlyArray<keyof SewRow & string>;

const SUM_FIELDS = ['Qty', 'Cost'] as const;

/** 数字编辑器回传 number；接口这两列是字符串，统一收敛成不带多余格式的文本 */
const toNumericText = (value: unknown): string => {
    const text = toStringOrEmpty(value).trim();
    if (!text) return '';
    const number = Number(text);
    return Number.isFinite(number) ? String(number) : text;
};

/**
 * 缝制 BOM / 包装 BOM 表。
 *
 * 两张表在旧站用的是同一个 DTO、同一组列，只有标题不同，所以合成一个组件、两个实例。
 */
export const MaterialUseTable = forwardRef<MaterialUseTableApi, Props>(function MaterialUseTable(
    {variant, value, onChange, editable = true},
    ref,
) {
    const tableRef = useRef<MaterialUseTableApi | null>(null);
    const {t} = usePageI18n();
    const editorScope = useEditorScope();
    const materialEditorKey = useMemo(() => scopedEditorKey(MATERIAL_EDITOR, editorScope), [editorScope]);
    const vfreeEditorKey = useMemo(() => scopedEditorKey(MATERIAL_VFREE_EDITOR, editorScope), [editorScope]);
    const convertEditorKey = useMemo(() => scopedEditorKey(MATERIAL_CONVERT_EDITOR, editorScope), [editorScope]);

    useEffect(() => {
        ensureQuotationEditors();
    }, []);

    /** 颜色来自物料辅助属性 6：先按行里的物料预热候选，双击时才能同步判断 */
    useEffect(() => {
        primeUseVFrees(value.map((row) => toStringOrEmpty(row.MaterialVID)));
    }, [value]);

    useImperativeHandle(ref, () => ({
        getRows: () => tableRef.current?.getRows() ?? [],
        addRow: (values, afterRowId) => tableRef.current?.addRow(values, afterRowId) ?? '',
        updateRow: (rowId, patch) => tableRef.current?.updateRow(rowId, patch) ?? false,
        applyRow: (rowId, fields) => tableRef.current?.applyRow(rowId, fields) ?? false,
        removeRow: (rowId) => tableRef.current?.removeRow(rowId) ?? Promise.resolve(false),
        setRows: (rows) => tableRef.current?.setRows(rows),
    }));

    /** 选中物料：名称 / 单位 / 主键一起回填 */
    const applyMaterial = useCallback((row: EditorRowAccessor | null, material: NCMaterial) => {
        if (!row) return;
        row.setFields({
            MaterialCode: material.code,
            MaterialVID: material.pk_material,
            MaterialName: material.name,
            Unit: material.measdoc,
        });
        row.endEdit();
    }, []);

    const handleInputCode = useCallback(async (code: string, row: EditorRowAccessor) => {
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
            applyMaterial(row, material);
        } catch (error) {
            void message.error(ErrorMessage(error, '物料查询失败'));
        }
    }, [applyMaterial]);

    /**
     * 单位选中：可选单位按**这个物料**的换算单位取（接口 DTO 只有 Unit 一个字段，没有单位主键）。
     */
    const applyConvert = useCallback((row: EditorRowAccessor | null, convert: NCMaterialConvert) => {
        if (!row) return;
        row.setFields({Unit: toStringOrEmpty(convert.measdoc)});
        row.endEdit();
    }, []);

    /** 直接在单位格里输入编码 / 名称回车：和弹窗选中走同一条回填路径 */
    const handleInputUnit = useCallback(async (input: string, row: EditorRowAccessor) => {
        const keyword = input.trim();
        const materialVID = toStringOrEmpty(row.record?.MaterialVID);
        if (!keyword || !materialVID) return;
        const converts = readConverts(materialVID)
            ?? (await ensureConverts(materialVID, toStringOrEmpty(row.record?.MaterialCode)))
            ?? [];
        const matched = converts.find((item) =>
            toStringOrEmpty(item.measdocCode).trim() === keyword
            || toStringOrEmpty(item.measdoc).trim() === keyword);
        if (!matched) {
            void message.warning(`该物料没有单位：${input}`);
            return;
        }
        applyConvert(row, matched);
    }, [applyConvert]);

    /** 颜色选中：辅助属性 6 的名称写回 Color 列（缝制与包装都一样） */
    const applyVFree = useCallback((row: EditorRowAccessor | null, vfree: NCMaterialVFree) => {
        const field = toStringOrEmpty(row?.field);
        if (!field) return;
        row?.setFields({[field]: vfree.name});
        row?.endEdit();
    }, []);

    /**
     * 逐格判断：
     * - 颜色必须挂在物料上，且这个物料启用了辅助属性 6；
     * - 单位按该物料的换算单位取，有物料就放行（列表由弹窗打开时按物料取）。
     */
    const canEditCell = useCallback((info: GridTableEditableCellInfo) => {
        if (info.field === 'Unit') {
            return Boolean(toStringOrEmpty((info.record as SewRow | undefined)?.MaterialVID));
        }
        if (info.field !== 'Color') return true;
        const materialVID = toStringOrEmpty((info.record as SewRow | undefined)?.MaterialVID);
        if (!materialVID) return false;
        const useVFrees = readUseVFrees(materialVID);
        if (useVFrees === undefined) {
            void ensureUseVFrees(materialVID);
            return false;
        }
        return useVFrees.includes('vfree6');
    }, []);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'SortNo', title: '序号', minWidth: 40, width: 44},
        // 物料 / 颜色 / 单位三列点开是弹窗式编辑器（输入框 + 搜索按钮），
        // 必须给固定宽度：用 maxWidth 会被内容压窄，编辑框只剩几十像素，字都看不见
        {field: 'MaterialCode', title: '物料编码', minWidth: 100, width: 130},
        {
            field: 'MaterialName',
            title: variant === 'pack' ? '包装辅料' : '缝制物料',
            minWidth: 120,
            width: 180,
            fillRemaining: true
        },
        {field: 'Color', title: '颜色', minWidth: 100, width: 100},
        {field: 'Qty', title: '单件用量', minWidth: 80, width: 90, style: {textAlign: 'right'}},
        {field: 'Unit', title: '单位', minWidth: 80, width: 80},
        {field: 'Sunhao', title: '损耗(%)', minWidth: 70, width: 80, style: {textAlign: 'right'}},
        {field: 'Price', title: '价格', minWidth: 70, width: 80, style: {textAlign: 'right'}},
        {
            field: 'Cost',
            title: '材料成本',
            width: 96,
            minWidth: 80,
            style: {textAlign: 'right'},
            fieldFormat: (record) => (isSummaryRecord(record)
                ? formatCost((record as SewRow).Cost)
                : formatCost(materialCostOf(record as SewRow))),
        },
        {field: 'Memo', title: '备注', minWidth: 100, width: 140},
    ], [variant]);

    const editors = useMemo<Record<string, string | true>>(() => ({
        Color: vfreeEditorKey,
        Unit: convertEditorKey,
        Qty: ANTD_NUMBER_EDITOR,
        Sunhao: ANTD_NUMBER_EDITOR,
        Price: ANTD_NUMBER_EDITOR,
        MaterialCode: materialEditorKey,
    }), [convertEditorKey, materialEditorKey, vfreeEditorKey]);

    const createRow = useCallback(
        (key: string) => (variant === 'pack' ? createPackRow(key) : createSewRow(key)),
        [variant],
    );

    /** 数字编辑器给的是 number，落回行里时 Qty 要还原成字符串（接口定义是 string） */
    const handleChange = useCallback((rows: SewRow[]) => {
        rows.forEach((row) => {
            row.Qty = toNumericText(row.Qty);
        });
        onChange(rows);
    }, [onChange]);

    /** 小计按「界面上看到的材料成本」求和：行里的 Cost 不存计算值，直接对原值求和永远是 0 */
    const summary = useMemo(
        () => summaryOf(
            value.map((row) => ({...row, Cost: materialCostOf(row)})) as unknown as Array<Record<string, unknown>>,
            SUM_FIELDS,
            'SortNo',
            t('小计'),
        ),
        [t, value],
    );

    return (
        <>
            <EditableTable
                ref={tableRef}
                value={value as SewRow[]}
                fields={FIELDS}
                columns={columns}
                editors={editors}
                canEditCell={canEditCell}
                onChange={handleChange}
                onDelete={async () => true}
                createRow={createRow}
                identityFields={['CostMaterialID']}
                blankFields={variant === 'pack' ? BLANK_FIELDS.PackCost : BLANK_FIELDS.SewCost}
                editable={editable}
                autoAppendBlank
                summary={summary}
                growWithRows
            />
            <NCMaterialConvertModal
                open={false}
                isEditor
                editorKey={convertEditorKey}
                viewProps={(row) => ({materialVID: toStringOrEmpty(row?.record?.MaterialVID)})}
                onSelect={(convert: NCMaterialConvert, row: EditorRowAccessor | null) => applyConvert(row, convert)}
                onInput={(input, row) => {
                    void handleInputUnit(input, row);
                }}
            />
            <NCMaterialVFreeModal
                open={false}
                isEditor
                editorKey={vfreeEditorKey}
                viewProps={(row) => ({
                    materialVID: toStringOrEmpty(row?.record?.MaterialVID),
                    vfreeField: 'vfree6',
                })}
                onSelect={(vfree: NCMaterialVFree, row: EditorRowAccessor | null) => applyVFree(row, vfree)}
            />
            <NCMaterialModal
                open={false}
                isEditor
                editorKey={materialEditorKey}
                onSelect={(material: NCMaterial, row: EditorRowAccessor | null) => applyMaterial(row, material)}
                onInput={(code, row) => {
                    void handleInputCode(code, row);
                }}
            />
        </>
    );
});
