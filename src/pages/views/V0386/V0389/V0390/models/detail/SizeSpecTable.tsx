import {forwardRef, useCallback, useImperativeHandle, useMemo, useRef} from 'react';
import type {EditorRowAccessor} from '@/components/grid-table/editors/register';
import {ANTD_INPUT_EDITOR} from '@/components/grid-table/editors/register';
import {type Part} from '@/api';
import type {AppColumnDef} from '@/components/grid-table';
import {scopedEditorKey, useEditorScope} from '@/components/nc/bomMatrix/editorScope';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import type {SizeSpecRow} from '../../types';
import {EditableDetailTable, type EditableTableApi} from './EditableDetailTable';
import {PART_SELECT_EDITOR, PartSelectModal} from './PartSelectModal';
import {findPartByKeyword} from './partDirectory';
import {createSizeSpecRow} from './rows';

/** 尺寸规格表对外只暴露这一种行对象，桥与表单不再用通用 Record */
export type SizeSpecTableApi = EditableTableApi<SizeSpecRow>;

type Props = {
    value: SizeSpecRow[];
    onChange: (rows: SizeSpecRow[]) => void;
    onDelete: (row: SizeSpecRow) => Promise<boolean>;
    editable?: boolean;
};

/** 可编辑列；序号由表格按行序生成，不在这里 */
const FIELDS = [
    'SpecID',
    'SpecName',
    'HotDownSize',
    'DyeBackSize',
    'CompSize',
    'Memo',
    'EndProduct',
    'Allowance',
] as const satisfies ReadonlyArray<keyof SizeSpecRow & string>;

/** 尺寸表的编辑器集中在这里，后续换哪个格子都不会影响 BOM 表 */
const EDITORS = Object.fromEntries(FIELDS.map((field) => [field, ANTD_INPUT_EDITOR]));

/**
 * 织造工艺详情里的「尺寸规格」表。
 *
 * 与 BOM 表共用底层表格交互，但列、可编辑字段、编辑器和对外 API 都独立，
 * 以后两张表的桥读写规则不同也不会互相牵连。
 *
 * 「部位编码 / 部位名称」两列用的是**部位选择弹窗**（`PartSelectModal`，数据即 V0422 的部位档案）：
 * 格子里点放大镜选一条部位，编码与名称一起回填；直接在格子里输编码 / 名称回车也会去查一次，
 * 唯一命中就回填，查不到就保留手输内容。
 */
export const SizeSpecTable = forwardRef<SizeSpecTableApi, Props>(function SizeSpecTable(
    {value, onChange, onDelete, editable = true},
    ref,
) {
    const {t} = usePageI18n();
    const tableRef = useRef<SizeSpecTableApi | null>(null);
    /** 每行最近一次部位查询的序号：晚到的旧响应不能覆盖用户刚输入的新值 */
    const lookupSeqRef = useRef(new WeakMap<object, number>());

    /*
     * 编辑器注册表是全局的、同名先到先得，所以每个表格实例领一个自己的名字 ——
     * 详情页开两个页签（或弹窗里再来一张尺寸表）时，后挂载的那个不会拿到别人的回调。
     */
    const editorScope = useEditorScope();
    const partEditorKey = useMemo(() => scopedEditorKey(PART_SELECT_EDITOR, editorScope), [editorScope]);

    const editors = useMemo<Record<string, string>>(
        () => ({
            ...EDITORS,
            // 两列共用同一个弹窗：在编码格或名称格里点放大镜，选完都把两列一起填上
            SpecID: partEditorKey,
            SpecName: partEditorKey,
        }),
        [partEditorKey],
    );

    useImperativeHandle(ref, () => ({
        getRows: () => tableRef.current?.getRows() ?? [],
        addRow: (values, afterRowId) => tableRef.current?.addRow(values, afterRowId) ?? '',
        updateRow: (rowId, patch) => tableRef.current?.updateRow(rowId, patch) ?? false,
        applyRow: (rowId, fields) => tableRef.current?.applyRow(rowId, fields) ?? false,
        removeRow: (rowId) => tableRef.current?.removeRow(rowId) ?? Promise.resolve(false),
        setRows: (rows) => tableRef.current?.setRows(rows),
    }), []);

    /** 选中部位 -> 回填部位编码与名称，并结束这一格的编辑 */
    const applyPart = useCallback((part: Part, row: EditorRowAccessor | null) => {
        if (!row) return;
        row.setFields({
            SpecID: toStringOrEmpty(part.Code),
            SpecName: toStringOrEmpty(part.Name),
        });
        row.endEdit();
    }, []);

    /**
     * 直接在格子里输入后回车：按输入查一次部位档案。
     *
     * 取完整部位档案后在本地匹配，编码和名称都能命中；匹配顺序与「唯一模糊命中」的
     * 规则见 `pickPartByKeyword`。都没命中就不动这一格，保留用户输的文字。
     */
    const resolveByInput = useCallback(async (input: string, row: EditorRowAccessor) => {
        const keyword = input.trim();
        const record = row.record;
        if (!keyword || !record) return;
        const seq = (lookupSeqRef.current.get(record) ?? 0) + 1;
        lookupSeqRef.current.set(record, seq);
        try {
            const hit = await findPartByKeyword(keyword);
            if (!hit || lookupSeqRef.current.get(record) !== seq) return;
            // 请求期间用户可能已经改了 / 清空了同一格，别拿旧查询结果盖回去
            if (!row.field || toStringOrEmpty(row.getField(row.field)).trim() !== keyword) return;
            row.setFields({
                SpecID: toStringOrEmpty(hit.Code),
                SpecName: toStringOrEmpty(hit.Name),
            });
        } catch {
            // 查询失败就当没匹配上：单元格里已经是用户输入的值，不额外打断
        }
    }, []);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'SortNo', title: t('序号'), maxWidth: 50, dataType: 'int'},
        {field: 'SpecID', title: t('部位编码'), maxWidth: 110},
        {field: 'SpecName', title: t('部位名称'), maxWidth: 130},
        {field: 'HotDownSize', title: t('热下机'), maxWidth: 100},
        {field: 'DyeBackSize', title: t('回染尺寸'), maxWidth: 100},
        {field: 'CompSize', title: t('定型尺寸'), maxWidth: 100},
        {field: 'Memo', title: t('备注'), width: 180, fillRemaining: true},
        {field: 'EndProduct', title: t('成品尺寸'), maxWidth: 100},
        {field: 'Allowance', title: t('公差'), maxWidth: 100},
    ], [t]);

    const createRow = useCallback((key: string) => createSizeSpecRow(key), []);

    return (
        <>
            <EditableDetailTable
                ref={tableRef}
                value={value}
                fields={FIELDS}
                columns={columns}
                editors={editors}
                onChange={onChange}
                onDelete={onDelete}
                createRow={createRow}
                editable={editable}
                flush
            />
            {/* 部位选择弹窗（编辑器模式：格子里点放大镜打开，选完回填两列） */}
            <PartSelectModal
                open={false}
                isEditor
                editorKey={partEditorKey}
                onSelect={(part, row) => applyPart(part, row)}
                onInput={(input, row) => void resolveByInput(input, row)}
            />
        </>
    );
});
