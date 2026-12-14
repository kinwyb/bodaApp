import React, {useCallback, useEffect, useMemo, useRef} from 'react';
import {App} from 'antd';
import type {NCDefdoc} from '@/api';
import {EditableTable, type EditableTableApi} from '@/components/editable-table';
import {DEFDOC_PICKER_EDITOR} from '@/components/nc/defdocPickerModal';
import type {AppColumnDef} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {isBlank} from '@/utils';
import {findDefdocByCode, findDefdocByName, SIZE_DICT_EDITOR, type ColorSizeRow} from '../types';

/**
 * 详情页的颜色 / 尺码表（两张表结构几乎一样，只有「NC颜色(本厂)」一列是颜色专有）。
 *
 * 旧站每一行的编码、名称后面都挂着放大镜：输入编码失焦带出名称，输入名称失焦带出编码。
 * canvas 表格放不了按钮，这里改成「编码 / 名称都可编辑，失焦（整行变更）时按档案回填」，
 * 加上上方「从档案选择」批量加行 —— 效果等价，录入更快。
 */

export type ColorSizeTableProps = {
    kind: 'color' | 'size';
    value: ColorSizeRow[];
    onChange: (rows: ColorSizeRow[]) => void;
    editable: boolean;
    /** 档案全量（编码 / 名称反查用，打开详情时预载） */
    dictionary: NCDefdoc[];
};

const BASE_COLUMNS: AppColumnDef[] = [
    {field: 'Code', title: '编码', width: 170},
    {field: 'Name', title: '名称', width: 200},
    {field: 'Enable', title: '是否启用', dataType: 'boolean', width: 90},
    {field: 'CreateUser', title: '创建人', width: 100},
    {field: 'CreateTime', title: '创建时间', dataType: 'datetime', width: 160},
    {field: 'UpdateUser', title: '修改人', width: 100},
    {field: 'UpdateTime', title: '修改时间', dataType: 'datetime', width: 160, fillRemaining: true},
];

const COLOR_COLUMN: AppColumnDef = {field: 'NCName', title: 'NC颜色(本厂)', width: 170};

export const ColorSizeTable = React.forwardRef<EditableTableApi<ColorSizeRow>, ColorSizeTableProps>(function ColorSizeTable({
    kind,
    value,
    onChange,
    editable,
    dictionary,
}, ref) {
    const {message} = App.useApp();
    const {t} = usePageI18n();
    /** 上一次看到的值：用来判断这次变的是「编码」还是「名称」 */
    const prevRef = useRef<Map<string, {code: string; name: string}>>(new Map());

    /** 首次渲染时把已有行记进 prevRef，否则用户改第一格时被判成「没有上一版」而不回填 */
    useEffect(() => {
        value.forEach((row) => {
            if (prevRef.current.has(row.__key)) return;
            prevRef.current.set(row.__key, {
                code: String(row.Code ?? ''),
                name: String(row.Name ?? ''),
            });
        });
    }, [value]);

    const columns = useMemo(
        () => (kind === 'color' ? [BASE_COLUMNS[0], BASE_COLUMNS[1], COLOR_COLUMN, ...BASE_COLUMNS.slice(2)] : BASE_COLUMNS),
        [kind],
    );

    /**
     * NC 颜色走公共档案编辑器：点格子点放大镜 → 选一条颜色档案 → 回填 NCName / NCID。
     * 尺码表没有 NC 列，字段里也不放它。
     */
    const fields = (kind === 'color'
        ? ['Code', 'Name', 'Enable', 'NCName'] as const
        : ['Code', 'Name', 'Enable'] as const);
    const editors = useMemo<Record<string, string | true>>(() => {
        const result: Record<string, string | true> = {};
        // 颜色：NC颜色列查颜色档案；尺码：编码列查尺码档案（同时回填编码 / 名称 / 主键）
        if (kind === 'color') result.NCName = DEFDOC_PICKER_EDITOR;
        else result.Code = SIZE_DICT_EDITOR;
        return result;
    }, [kind]);

    /**
     * 回填：编码变了按编码找档案补名称，名称变了按名称找编码。
     * 找不到时颜色静默保留用户输入（颜色档案可能没维护全），尺码报错（旧站行为）。
     */
    const handleChange = useCallback((rows: ColorSizeRow[]) => {
        rows.forEach((row) => {
            const prev = prevRef.current.get(row.__key);
            const next = {code: isBlank(row.Code) ? '' : String(row.Code), name: isBlank(row.Name) ? '' : String(row.Name)};
            if (prev) {
                if (next.code !== prev.code) {
                    const hit = findDefdocByCode(dictionary, next.code);
                    if (hit) {
                        row.Name = String(hit.name ?? '');
                        row.CodeID = String(hit.pk_defdoc ?? '');
                    }
                } else if (next.name !== prev.name) {
                    const hit = findDefdocByName(dictionary, next.name);
                    if (hit) {
                        row.Code = String(hit.code ?? '');
                        row.CodeID = String(hit.pk_defdoc ?? '');
                    } else if (next.name && kind === 'size') {
                        void message.error(t('尺码不存在'));
                    }
                }
            }
            prevRef.current.set(row.__key, {code: String(row.Code ?? ''), name: String(row.Name ?? '')});
        });
        onChange(rows);
    }, [dictionary, kind, message, onChange, t]);

    return (
        <EditableTable<ColorSizeRow>
            ref={ref}
            value={value}
            fields={fields}
            editors={editors}
            columns={columns}
            onChange={handleChange}
            onDelete={async () => true}
            createRow={(key) => ({
                __key: key,
                Code: '',
                CodeID: '',
                Name: '',
                Enable: true,
                StyleID: '',
                StyleInfoID: '',
                NCID: '',
                NCName: '',
            })}
            blankFields={['Code', 'Name']}
            identityFields={['StyleInfoID']}
            editable={editable}
            canAddRemove={editable}
            growWithRows
            autoFillWidth={false}
        />
    );
});

ColorSizeTable.displayName = 'ColorSizeTable';
