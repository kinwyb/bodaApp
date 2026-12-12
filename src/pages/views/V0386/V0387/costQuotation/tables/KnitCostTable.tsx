import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef} from 'react';
import {message} from 'antd';
import {ncBaseApi} from '@/api/modules/nc/base';
import {ncMaterialApi} from '@/api/modules/nc/material';
import type {NCProductor} from '@/api/schemas/nc/NCBase';
import type {NCMaterial, NCMaterialVFree} from '@/api/schemas/nc/NCMaterial';
import {ErrorMessage} from '@/api/request';
import {EditableTable, type EditableTableApi} from '@/components/editable-table';
import type {AppColumnDef, GridTableEditableCellInfo} from '@/components/grid-table';
import type {EditorRowAccessor} from '@/components/grid-table/editors/antd-editors';
import {ensureUseVFrees, primeUseVFrees, readUseVFrees} from '@/components/nc/bomMatrix/vfreeCache';
import {scopedEditorKey, useEditorScope} from '@/components/nc/bomMatrix/editorScope';
import NCMaterialModal, {MATERIAL_EDITOR} from '@/components/nc/materialModal';
import NCMaterialVFreeModal, {MATERIAL_VFREE_EDITOR} from '@/components/nc/materialVFreeModal';
import NCProductorModal, {PRODUCTOR_EDITOR} from '@/components/nc/productorModal';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import {formatCost} from '../constants';
import {knitCostOf, knitQtyOf} from '../costMath';
import {createKnitRow} from '../rows';
import {ANTD_NUMBER_EDITOR, BLANK_FIELDS, ensureQuotationEditors, isSummaryRecord, summaryOf} from '../tableSupport';
import type {KnitRow} from '../types';

/** 织造 BOM 表对外只暴露这一种行对象 */
export type KnitCostTableApi = EditableTableApi<KnitRow>;

type Props = {
    value: KnitRow[];
    onChange: (rows: KnitRow[]) => void;
    /** 下机克重：来源打样单时克重列按「下机克重 × 比例」算，不给手改 */
    weight: number;
    /** 是否来源打样单（DesignStyleID 有值） */
    fromStyle: boolean;
    editable?: boolean;
};

/** 可编辑字段：名称 / 单位由物料带出，材料成本是算出来的 */
const FIELDS = [
    'MaterialCode',
    'NX',
    'BatchNo',
    'Productor',
    'Qty',
    'Rate',
    'Sunhao',
    'Price',
] as const satisfies ReadonlyArray<keyof KnitRow & string>;

/**
 * 两列取值来自**这个物料的 NC 辅助属性**（不是自由文本）：
 * 批号 = 辅助属性 4，捻向 = 辅助属性 7。
 *
 * 点格子弹出的是该物料可用的辅助属性项，选中后把名称写进这两列；
 * 行里没有物料（MaterialVID 为空）时这两格不进编辑态。
 */
const VFREE_BY_FIELD: Record<string, string> = {
    BatchNo: 'vfree4',
    NX: 'vfree7',
};

/** 小计只对这几列求和（与旧站 summary-method 的白名单一致） */
const SUM_FIELDS = ['Qty', 'Rate', 'Cost'] as const;

/**
 * 织造 BOM 成本表。
 *
 * 「原料材料」格子里点一下就能选物料（也支持直接输入编码回车）：名称、单位一起回填，
 * 编码只是界面入口，保存用的是 MaterialVID；批号与捻向随后按该物料的辅助属性来选。
 */
export const KnitCostTable = forwardRef<KnitCostTableApi, Props>(function KnitCostTable(
    {value, onChange, weight, fromStyle, editable = true},
    ref,
) {
    const tableRef = useRef<KnitCostTableApi | null>(null);
    const {t} = usePageI18n();
    const editorScope = useEditorScope();
    const materialEditorKey = useMemo(() => scopedEditorKey(MATERIAL_EDITOR, editorScope), [editorScope]);
    const productorEditorKey = useMemo(() => scopedEditorKey(PRODUCTOR_EDITOR, editorScope), [editorScope]);
    const vfreeEditorKey = useMemo(() => scopedEditorKey(MATERIAL_VFREE_EDITOR, editorScope), [editorScope]);

    useEffect(() => {
        ensureQuotationEditors();
    }, []);

    /** 批量预热「这个物料能用哪些辅助属性」，双击时 canEditCell 才能同步判断 */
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

    /** 选中物料：编码只是入口，名称 / 单位 / 主键都跟着物料走 */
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

    /** 直接在格子里输入编码回车：和弹窗选中走同一条回填路径 */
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

    /** 辅助属性选中：把名称写回触发这次编辑的那一列（批号 / 捻向） */
    const applyVFree = useCallback((row: EditorRowAccessor | null, vfree: NCMaterialVFree) => {
        const field = toStringOrEmpty(row?.field);
        if (!field) return;
        row?.setFields({[field]: vfree.name});
        row?.endEdit();
    }, []);

    /** 供应商：名称 + 主键一起回填，ProductorID 不在列里但保存要用 */
    const applyProductor = useCallback((row: EditorRowAccessor | null, productor: NCProductor) => {
        if (!row) return;
        row.setFields({
            Productor: productor.name,
            ProductorID: productor.pk_defdoc,
        });
        row.endEdit();
    }, []);

    const handleInputProductor = useCallback(async (input: string, row: EditorRowAccessor) => {
        const keyword = toStringOrEmpty(input).trim();
        if (!keyword) return;
        try {
            const result = await ncBaseApi.productor();
            const matched = (result.data ?? []).find((item) =>
                toStringOrEmpty(item.code).trim() === keyword
                || toStringOrEmpty(item.name).trim() === keyword);
            if (!matched) {
                void message.warning(`未找到供应商：${keyword}`);
                return;
            }
            applyProductor(row, matched);
        } catch (error) {
            void message.error(ErrorMessage(error, '供应商查询失败'));
        }
    }, [applyProductor]);

    /**
     * 逐格判断能否进编辑态：
     * - 来源打样单的克重是算出来的，不给改；
     * - 批号 / 捻向必须先有物料，且这个物料真的启用过对应的辅助属性
     *   （缓存还没回来时先拦一次并补请求，别拿空候选让用户白点）。
     */
    const canEditCell = useCallback((info: GridTableEditableCellInfo) => {
        if (fromStyle && info.field === 'Qty') return false;
        const vfreeField = VFREE_BY_FIELD[info.field];
        if (!vfreeField) return true;
        const materialVID = toStringOrEmpty((info.record as KnitRow | undefined)?.MaterialVID);
        if (!materialVID) return false;
        const useVFrees = readUseVFrees(materialVID);
        if (useVFrees === undefined) {
            void ensureUseVFrees(materialVID);
            return false;
        }
        return useVFrees.includes(vfreeField);
    }, [fromStyle]);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'SortNo', title: '序号', minWidth: 40, width: 44},
        {field: 'MaterialCode', title: '原料编码', minWidth: 100, width: 110},
        {field: 'MaterialName', title: '原料材料', minWidth: 100, width: 180, fillRemaining: true},
        {field: 'NX', title: '捻向', minWidth: 70, maxWidth: 70},
        {field: 'BatchNo', title: '批号', minWidth: 100, width: 110},
        {field: 'Productor', title: '供应商', minWidth: 120, width: 120},
        {
            field: 'Qty',
            title: '克重',
            minWidth: 70,
            width: 90,
            style: {textAlign: 'right'},
            // 小计行直接用它自己的求和值：否则会被当成一条普通行再按重量×比例算一次
            fieldFormat: (record) => {
                const row = record as KnitRow;
                if (isSummaryRecord(record)) return formatCost(row.Qty);
                return fromStyle ? formatCost(knitQtyOf(row, weight)) : formatCost(row.Qty);
            },
        },
        {field: 'Rate', title: '比例', minWidth: 60, width: 60, style: {textAlign: 'right'}},
        {field: 'Sunhao', title: '损耗(%)', minWidth: 60, width: 60, style: {textAlign: 'right'}},
        {field: 'Price', title: '价格', minWidth: 60, width: 60, style: {textAlign: 'right'}},
        {field: 'Unit', title: '单位', minWidth: 50, width: 50},
        {
            field: 'Cost',
            title: '材料成本',
            minWidth: 80,
            width: 80,
            style: {textAlign: 'right'},
            fieldFormat: (record) => (isSummaryRecord(record)
                ? formatCost((record as KnitRow).Cost)
                : formatCost(knitCostOf(record as KnitRow))),
        },
    ], [fromStyle, weight]);

    const editors = useMemo<Record<string, string | true>>(() => ({
        NX: vfreeEditorKey,
        BatchNo: vfreeEditorKey,
        Qty: ANTD_NUMBER_EDITOR,
        Rate: ANTD_NUMBER_EDITOR,
        Sunhao: ANTD_NUMBER_EDITOR,
        Price: ANTD_NUMBER_EDITOR,
        MaterialCode: materialEditorKey,
        Productor: productorEditorKey,
    }), [materialEditorKey, productorEditorKey, vfreeEditorKey]);

    const createRow = useCallback((key: string) => createKnitRow(key), []);
    /** 小计要按「界面上看到的克重」求和：来源打样单的克重是算出来的，不是行里的旧值 */
    const summary = useMemo(
        () => summaryOf(value.map((row) => ({
            ...row,
            Qty: fromStyle ? knitQtyOf(row, weight) : row.Qty,
            Cost: knitCostOf(fromStyle ? {...row, Qty: knitQtyOf(row, weight)} : row),
        })) as unknown as Array<Record<string, unknown>>, SUM_FIELDS, 'SortNo', t('小计')),
        [fromStyle, t, value, weight],
    );

    return (
        <>
            <EditableTable
                ref={tableRef}
                value={value}
                fields={FIELDS}
                columns={columns}
                editors={editors}
                canEditCell={canEditCell}
                onChange={onChange}
                onDelete={async () => true}
                createRow={createRow}
                identityFields={['CostMaterialID']}
                blankFields={BLANK_FIELDS.KnitCost}
                editable={editable}
                autoAppendBlank
                summary={summary}
                growWithRows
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
            <NCMaterialVFreeModal
                open={false}
                isEditor
                editorKey={vfreeEditorKey}
                viewProps={(row) => ({
                    materialVID: toStringOrEmpty(row?.record?.MaterialVID),
                    // 批号走辅助属性 4、捻向走辅助属性 7
                    vfreeField: VFREE_BY_FIELD[toStringOrEmpty(row?.field)] ?? 'vfree7',
                })}
                onSelect={(vfree: NCMaterialVFree, row: EditorRowAccessor | null) => applyVFree(row, vfree)}
            />
            <NCProductorModal
                open={false}
                isEditor
                editorKey={productorEditorKey}
                onSelect={(productor: NCProductor, row: EditorRowAccessor | null) => applyProductor(row, productor)}
                onInput={(input, row) => {
                    void handleInputProductor(input, row);
                }}
            />
        </>
    );
});
