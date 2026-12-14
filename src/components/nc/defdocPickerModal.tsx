import React, {useCallback, useEffect, useState} from 'react';
import {App, Button, Input, Modal, Table} from 'antd';
import {DEFDOC_COLOR, DEFDOC_SIZE, defdocApi, type NCDefdoc} from '@/api';
import {ErrorMessage} from '@/api/request';
import {RegisterInputModal} from '@/components/registerModal';
import {usePageI18n} from '@/i18n/context';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';

/**
 * NC 自定义档案选择：独立弹窗 + 表格单元格编辑器两种用法。
 *
 * 数据来自 `/nc/base/defdocs/page`，按 `defdocListPK` 区分字典，内置两个快捷别名 ——
 * `kind='color'` 是颜色（`1001YF100000000002II`）、`kind='size'` 是尺码（`…IJ`）。
 * 其它档案传 `defdocListPK` 即可。
 *
 * - `DefdocPickerModal`：自己管 open，默认多选，勾完把整批行交回调用方；
 * - `NCDefdocPickerEditor`：像组件库里的物料 / 尺码 / 辅助属性选择那样注册成
 *   `RegisterInputModal` 编辑器，点单元格的放大镜打开单选弹窗，选中后自动把
 *   档案名称 / 主键写回当前行的两个字段（默认 `NCName` / `NCID`）。
 *
 * 弹窗高度固定，数据多时滚动发生在表格内部（不是整个弹窗 / 页面跟着长）。
 */

/** 表格体固定高度：数据多时滚动发生在表格内，弹窗高度也随之固定 */
const TABLE_SCROLL_Y = 380;

const PAGE_SIZE = 50;

/** 列定义里给「NC 名称」列挂这个编辑器名，即可点放大镜从档案选一条 */
export const DEFDOC_PICKER_EDITOR = 'nc-defdoc-picker-editor';

export type DefdocPickerKind = 'color' | 'size';

export type DefdocPickerViewProps = {
    kind?: DefdocPickerKind;
    /** 显式指定档案主键时优先于 kind */
    defdocListPK?: string;
    /** 默认多选；编辑器模式固定单选 */
    multiple?: boolean;
    onSelect: (rows: NCDefdoc[]) => void;
    /** 传了才显示「取消」按钮（编辑器模式靠弹窗右上角关闭） */
    onCancel?: () => void;
};

/** 弹窗内容：搜索 + 表格 + 底部按钮。独立弹窗与编辑器共用同一份实现。 */
const DefdocPickerView: React.FC<DefdocPickerViewProps> = ({
    kind = 'color',
    defdocListPK: explicitPK,
    multiple = true,
    onSelect,
    onCancel,
}) => {
    const {message} = App.useApp();
    const {t} = usePageI18n();
    const [keyword, setKeyword] = useState('');
    const [page, setPage] = useState(1);
    const [rows, setRows] = useState<NCDefdoc[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(false);
    const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
    const [selectedRows, setSelectedRows] = useState<NCDefdoc[]>([]);

    const defdocListPK = explicitPK || (kind === 'color' ? DEFDOC_COLOR : DEFDOC_SIZE);

    const load = useCallback(async (name: string, currentPage: number) => {
        setLoading(true);
        try {
            const result = await defdocApi.page({
                defdocListPK,
                name: name.trim(),
                page: currentPage,
                pageSize: PAGE_SIZE,
            });
            setRows(result.data ?? []);
            setTotal(toNumberOrZero(result.page?.total) || (result.data?.length ?? 0));
        } catch (error) {
            setRows([]);
            setTotal(0);
            void message.error(ErrorMessage(error, t('档案加载失败')));
        } finally {
            setLoading(false);
        }
    }, [defdocListPK, message, t]);

    // View 是 destroyOnHidden 的，打开才挂载 —— 挂载即加载，不会白跑
    useEffect(() => {
        void load('', 1);
    }, [load]);

    const confirm = useCallback(() => {
        if (selectedRows.length === 0) {
            void message.warning(multiple ? t('请先勾选要添加的行') : t('请先选择一条档案'));
            return;
        }
        onSelect(selectedRows);
    }, [message, multiple, onSelect, selectedRows, t]);

    return (
        <div style={{display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1}}>
            <Input.Search
                allowClear
                placeholder={t('编码 / 名称')}
                value={keyword}
                style={{width: 280, marginBottom: 8, flex: 'none'}}
                onChange={(event) => setKeyword(event.target.value)}
                onSearch={(value) => {
                    setPage(1);
                    void load(value, 1);
                }}
            />
            <Table<NCDefdoc>
                size="small"
                rowKey={(row) => String(row.pk_defdoc ?? row.code ?? '')}
                loading={loading}
                scroll={{y: TABLE_SCROLL_Y}}
                dataSource={rows}
                columns={[
                    {title: t('编码'), dataIndex: 'code', width: 220},
                    {title: t('名称'), dataIndex: 'name'},
                ]}
                rowSelection={{
                    type: multiple ? 'checkbox' : 'radio',
                    selectedRowKeys: selectedKeys,
                    onChange: (keys, picked) => {
                        if (!multiple) {
                            // 单选只保留最后点的一条，避免出现「radio 却回传两条」
                            const last = picked[picked.length - 1];
                            setSelectedKeys(last ? [String(last.pk_defdoc ?? last.code ?? '')] : []);
                            setSelectedRows(last ? [last] : []);
                            return;
                        }
                        setSelectedKeys(keys);
                        setSelectedRows(picked);
                    },
                    preserveSelectedRowKeys: true,
                }}
                onRow={(record) => ({
                    onDoubleClick: () => {
                        if (!multiple) onSelect([record]);
                    },
                })}
                pagination={{
                    current: page,
                    pageSize: PAGE_SIZE,
                    total,
                    showSizeChanger: false,
                    showTotal: (count) => t('共 {total} 条', {vars: {total: count}}),
                    onChange: (nextPage) => {
                        setPage(nextPage);
                        void load(keyword, nextPage);
                    },
                }}
            />
            <div style={{display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8, flex: 'none'}}>
                {onCancel
                    ? <Button onClick={onCancel}>{t('取消')}</Button>
                    : null}
                <Button type="primary" disabled={selectedRows.length === 0} onClick={confirm}>
                    {multiple ? `${t('添加所选')}（${selectedRows.length}）` : t('确定')}
                </Button>
            </div>
        </div>
    );
};

export type DefdocPickerModalProps = {
    open: boolean;
    /** 内置别名（默认 color）；显式传 defdocListPK 时它优先 */
    kind?: DefdocPickerKind;
    /** 自定义档案主键，用于颜色 / 尺码之外的字典 */
    defdocListPK?: string;
    /** 默认按 kind 给「颜色档案」/「尺码档案」 */
    title?: string;
    /** 默认多选；只要一条时传 false */
    multiple?: boolean;
    onOk: (rows: NCDefdoc[]) => void;
    onCancel: () => void;
};

/** 独立弹窗：自己管 open，把勾选的行整批交回调用方 */
export const DefdocPickerModal: React.FC<DefdocPickerModalProps> = ({
    open,
    kind = 'color',
    defdocListPK,
    title,
    multiple = true,
    onOk,
    onCancel,
}) => {
    const {t} = usePageI18n();
    return (
        <Modal
            open={open}
            title={title || (kind === 'color' ? t('颜色档案') : t('尺码档案'))}
            width={720}
            destroyOnHidden
            mask={{closable: false}}
            footer={null}
            onCancel={onCancel}
        >
            {open
                ? <DefdocPickerView
                    kind={kind}
                    defdocListPK={defdocListPK}
                    multiple={multiple}
                    onSelect={onOk}
                    onCancel={onCancel}
                />
                : null}
        </Modal>
    );
};

/** RegisterInputModal 要的是「一条」，View 给的是「一批」，在这里收口 */
const SingleDefdocView: React.FC<
    Omit<DefdocPickerViewProps, 'onSelect'> & {onSelect: (row: NCDefdoc) => void}
> = (props) => (
    <DefdocPickerView
        {...props}
        multiple={false}
        onSelect={(rows) => {
            if (rows[0]) props.onSelect(rows[0]);
        }}
    />
);

export type NCDefdocPickerEditorProps = {
    /** 注册表全局、同名先到先得；同页多张表各有回填字段时给不同名字 */
    editorKey?: string;
    kind?: DefdocPickerKind;
    defdocListPK?: string;
    title?: string;
    /** 选中档案后写到编辑行的字段名（默认 NC 颜色 / NC 编码列） */
    nameField?: string;
    idField?: string;
    /** 档案编码也要回填时传（例如「编码」列用它做编辑器） */
    codeField?: string;
};

/**
 * 单元格编辑器：点放大镜打开档案单选弹窗，选中后把档案名称 / 主键写回当前行。
 *
 * 页面里常驻一个即可（不用管 open），列定义里引用 `editorKey`：
 * ```tsx
 * <NCDefdocPickerEditor kind="color" nameField="NCName" idField="NCID"/>
 * // 列：{field: 'NCName', title: 'NC颜色(本厂)', width: 170}
 * // 可编辑字段：{NCName: DEFDOC_PICKER_EDITOR}
 * ```
 */
export const NCDefdocPickerEditor: React.FC<NCDefdocPickerEditorProps> = ({
    editorKey = DEFDOC_PICKER_EDITOR,
    kind = 'color',
    defdocListPK,
    title,
    nameField = 'NCName',
    idField = 'NCID',
    codeField,
}) => {
    const {t} = usePageI18n();
    return (
        <RegisterInputModal<NCDefdoc, Omit<DefdocPickerViewProps, 'onSelect'>>
            open={false}
            isEditor
            editorKey={editorKey}
            editorPlaceholder={title || t('选择颜色')}
            title={title || (kind === 'color' ? t('颜色档案') : t('尺码档案'))}
            width={720}
            readOnly
            View={SingleDefdocView}
            viewProps={{kind, defdocListPK}}
            onSelect={(record, row) => {
                if (!record || !row) return;
                const patch: Record<string, unknown> = {
                    [nameField]: toStringOrEmpty(record.name),
                    [idField]: toStringOrEmpty(record.pk_defdoc),
                };
                if (codeField) patch[codeField] = toStringOrEmpty(record.code);
                row.setFields(patch);
            }}
        />
    );
};
