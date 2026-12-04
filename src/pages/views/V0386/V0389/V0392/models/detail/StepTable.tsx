import React, {useCallback, useMemo, useState} from 'react';
import type {UploadProps} from 'antd';
import {App, Button, ConfigProvider, Image, Input, InputNumber, Select, Table, Tooltip, Upload} from 'antd';
import type {ColumnsType} from 'antd/es/table';
import {DeleteOutlined, PlusOutlined, UploadOutlined, VerticalAlignTopOutlined} from '@ant-design/icons';
import {getToken, resourceUrl, UPLOAD_URL} from '@/api';
import WorkProcessSelect from '@/components/nc/workProcessSelect';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import {calcTestVal, calcWorkQty, ND_LIST} from '../../constants';
import type {StepGroup, StepRow} from '../../types';
import {createStepRow} from './rows';

export type StepGroupData = {
    field: StepGroup;
    label: string;
    rows: StepRow[];
};

/**
 * `work` = 缝制工序（可编辑，列含测试/报价/标准产量）；
 * `process` = 缝制工艺（**只读**展示，列含标准时间/标准工价/BM 时间）。
 *
 * 组件放在工序页面目录下，由工艺页面引用；工艺侧的列与写操作都只走这里，
 * 不在工艺页面再维护第二份。
 */
export type StepVariant = 'work' | 'process';

type Props = {
    variant?: StepVariant;
    /** 四组工序：同一张表里用分组行隔开，横向滚动 / 表头只有一份 */
    groups: StepGroupData[];
    /** 只有 `work` 且 `editable` 时才会用到；`process` 恒为只读 */
    onChange?: (field: StepGroup, rows: StepRow[]) => void;
    /** 删除已保存的工序时先调后端；返回 false 表示失败、不删本地行 */
    onDelete?: (row: StepRow) => Promise<boolean>;
    editable?: boolean;
};

/** 分组行：只占一整行做标题，不参与业务字段 */
type GroupRecord = {
    __key: string;
    __type: 'group';
    field: StepGroup;
    label: string;
    count: number;
};

type RowRecord = StepRow & { __type: 'row'; __group: StepGroup };
type TableRecord = GroupRecord | RowRecord;

const isGroup = (record: TableRecord): record is GroupRecord => record.__type === 'group';

const newKey = (): string => {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    return `step-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
};

const patchRow = (rows: StepRow[], key: string, patch: Partial<StepRow>): StepRow[] =>
    rows.map((row) => (row.__key === key ? {...row, ...patch} : row));

/** 操作要求：缩略图 + 删除 + 上传（只读态只剩缩略图） */
const ImagesCell: React.FC<{
    row: StepRow;
    editable: boolean;
    onChange?: (patch: Partial<StepRow>) => void;
}> = ({row, editable, onChange}) => {
    const {message} = App.useApp();
    const {t} = usePageI18n();
    const images = (row.Images ?? []).filter((name): name is string => Boolean(name));

    const uploadProps: UploadProps = {
        name: 'file',
        action: UPLOAD_URL,
        headers: {token: getToken() ?? ''},
        accept: 'image/jpg,image/jpeg,image/png',
        multiple: true,
        showUploadList: false,
        beforeUpload: (file) => {
            if (!/^image\/(jpe?g|png)$/i.test(file.type)) {
                void message.error(t('只支持 jpg / jpeg / png 图片'));
                return Upload.LIST_IGNORE;
            }
            return true;
        },
        onChange: (info) => {
            if (info.file.status !== 'done') return;
            const response = info.file.response as { code?: number; data?: string; errmsg?: string } | undefined;
            if (response?.code !== 0 || !response.data) {
                void message.error(response?.errmsg || t('图片上传失败'));
                return;
            }
            onChange?.({Images: [...images, response.data]});
        },
    };

    return (
        <div style={{display: 'flex', flexDirection: 'column', gap: 4}}>
            {images.length > 0 && (
                <div style={{display: 'flex', flexWrap: 'wrap', gap: 4}}>
                    {images.map((name) => (
                        <div key={name} style={{position: 'relative'}}>
                            <Image
                                src={resourceUrl(name)}
                                width={48}
                                height={48}
                                style={{objectFit: 'cover', borderRadius: 2, border: '1px solid #f0f0f0'}}
                            />
                            {editable && (
                                <Button
                                    size="small"
                                    danger
                                    type="text"
                                    icon={<DeleteOutlined/>}
                                    style={{
                                        position: 'absolute',
                                        top: -6,
                                        right: -6,
                                        padding: 0,
                                        height: 16,
                                        minWidth: 16
                                    }}
                                    onClick={() => onChange?.({Images: images.filter((item) => item !== name)})}
                                />
                            )}
                        </div>
                    ))}
                </div>
            )}
            {editable && (
                <Upload {...uploadProps}>
                    <Button size="small" icon={<UploadOutlined/>}>{t('点击上传')}</Button>
                </Upload>
            )}
        </div>
    );
};

/**
 * 工序明细表（缝制工序 / 缝制工艺共用）。
 *
 * 四组工序（分检 / 修剪 / 缝制 / 检验）合到**一张表**里，用整行分组标题隔开：
 * 列头、横向滚动、列宽只有一份，滚到哪儿都不会出现「内容和标题对不上」。
 * 表格不设固定高度：明细随数据自然撑开，整页只有页面外层一条滚动条。
 *
 * 写操作只在 `variant='work'` 且 `editable` 时开放；工艺页面以 `process` 引用，
 * 全部列只读、没有添加/删除/插入按钮。
 */
export const StepTable: React.FC<Props> = ({
                                               variant = 'work',
                                               groups,
                                               onChange,
                                               onDelete,
                                               editable = true,
                                           }) => {
    const {t} = usePageI18n();
    const [deletingKey, setDeletingKey] = useState('');
    const writable = variant === 'work' && editable && Boolean(onChange);

    const records = useMemo<TableRecord[]>(() => {
        const list: TableRecord[] = [];
        groups.forEach((group) => {
            list.push({
                __key: `group-${group.field}`,
                __type: 'group',
                field: group.field,
                label: group.label,
                count: group.rows.length,
            });
            group.rows.forEach((row) => {
                list.push({...row, __type: 'row', __group: group.field});
            });
        });
        return list;
    }, [groups]);

    const addRow = useCallback((group: StepGroupData) => {
        onChange?.(group.field, [...group.rows, createStepRow(newKey())]);
    }, [onChange]);

    const insertAt = useCallback((group: StepGroupData, row: StepRow, offset: 0 | 1) => {
        const index = group.rows.findIndex((item) => item.__key === row.__key);
        if (index < 0) return;
        const next = [...group.rows];
        next.splice(index + offset, 0, createStepRow(newKey()));
        onChange?.(group.field, next);
    }, [onChange]);

    const removeAt = useCallback(async (group: StepGroupData, row: StepRow) => {
        const id = toStringOrEmpty(row.SewProcessWorkStepID);
        if (!id) {
            onChange?.(group.field, group.rows.filter((item) => item.__key !== row.__key));
            return;
        }
        if (!onDelete) return;
        setDeletingKey(row.__key);
        try {
            const removed = await onDelete(row);
            if (removed) onChange?.(group.field, group.rows.filter((item) => item.__key !== row.__key));
        } finally {
            setDeletingKey('');
        }
    }, [onChange, onDelete]);

    const cellPatch = useCallback((group: StepGroupData, row: StepRow, patch: Partial<StepRow>) => {
        onChange?.(group.field, patchRow(group.rows, row.__key, patch));
    }, [onChange]);

    /** 难易度 / 工价变了就按旧站公式重算测试 S/PC，并同步标准产量（仅工序页） */
    const recalc = useCallback((group: StepGroupData, row: StepRow, patch: Partial<StepRow>) => {
        const next = {...row, ...patch};
        const testVal = calcTestVal(next.ND, next.GJ);
        if (testVal === null) {
            cellPatch(group, row, patch);
            return;
        }
        cellPatch(group, row, {...patch, TestVal: testVal, WorkQty: String(calcWorkQty(testVal))});
    }, [cellPatch]);

    const groupOf = useCallback(
        (field: StepGroup) => groups.find((group) => group.field === field),
        [groups],
    );

    const columns = useMemo<ColumnsType<TableRecord>>(() => {
        const readonly = (row: StepRow, field: keyof StepRow) => <span>{toStringOrEmpty(row[field])}</span>;

        /** 分组行：整行跨列，标题 + 数量；可写时在标题右边放「添加」 */
        const indexColumn = (count: number) => ({
            title: t('序号'),
            dataIndex: 'RowNo',
            width: 40,
            onCell: (record: TableRecord) => (
                isGroup(record)
                    ? {colSpan: count, style: {padding: 0, background: '#f5f5f5'}}
                    : {}
            ),
            render: (_: unknown, record: TableRecord) => {
                if (!isGroup(record)) return <span>{toStringOrEmpty(record.RowNo)}</span>;
                const group = groupOf(record.field);
                return (
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        gap: 12,
                        padding: '4px 8px',
                        fontWeight: 600,
                        // 分组行整行跨列、横向滚动时标题跟着左边一起停住；
                        // 行底色挂在 td 上，这里保持透明，标题块才能左右滑动
                        position: 'sticky',
                        left: 0,
                        zIndex: 2,
                        width: 'max-content',
                        background: 'transparent',
                    }}>
                        <span>{t(record.label)}（{record.count}）</span>
                        {writable && group && (
                            <Button
                                size="small"
                                type="primary"
                                icon={<PlusOutlined/>}
                                onClick={() => addRow(group)}
                            >
                                {t('添加')}
                            </Button>
                        )}
                    </div>
                );
            },
        });

        /** 只读列：分组行 colSpan 0，正常行渲染文本 */
        const dataColumn = (
            title: string,
            dataIndex: string,
            width: number,
            render: (row: RowRecord) => React.ReactNode,
        ) => ({
            title,
            dataIndex,
            width,
            onCell: (record: TableRecord) => (isGroup(record) ? {colSpan: 0} : {}),
            render: (_: unknown, record: TableRecord) => (isGroup(record) ? null : render(record as RowRecord)),
        });

        /** 文档列：工艺页只读展示，带标准时间 / 标准工价 / BM 时间 */
        if (variant === 'process') {
            return [
                indexColumn(13),
                dataColumn(t('工序名称'), 'WorkName', 160, (row) => readonly(row, 'WorkName')),
                dataColumn(t('工序描述'), 'WorkDesc', 180, (row) => readonly(row, 'WorkDesc')),
                dataColumn(t('操作要求'), 'Memo', 280, (row) => (
                    <div style={{display: 'flex', flexDirection: 'column', gap: 4}}>
                        <ImagesCell row={row} editable={false}/>
                        <span>{toStringOrEmpty(row.Memo)}</span>
                    </div>
                )),
                dataColumn(t('车种'), 'WorkGroup', 100, (row) => readonly(row, 'WorkGroup')),
                dataColumn(t('难易度'), 'ND', 100, (row) => readonly(row, 'ND')),
                dataColumn(t('用针型号'), 'PinSpec', 90, (row) => readonly(row, 'PinSpec')),
                dataColumn(t('针距'), 'PinWidth', 90, (row) => readonly(row, 'PinWidth')),
                dataColumn(t('测试S/PC'), 'TestVal', 90, (row) => readonly(row, 'TestVal')),
                dataColumn(t('标准时间'), 'GS', 90, (row) => readonly(row, 'GS')),
                dataColumn(t('标准工价'), 'GJ', 90, (row) => readonly(row, 'GJ')),
                dataColumn(t('BM时间'), 'BM', 90, (row) => readonly(row, 'BM')),
                dataColumn(t('标准产量'), 'WorkQty', 90, (row) => readonly(row, 'WorkQty')),
            ];
        }

        /** 工序页：可编辑列 */
        const text = (group: StepGroupData, row: StepRow, field: keyof StepRow) => (
            <Input
                size="small"
                value={toStringOrEmpty(row[field])}
                onChange={(event) => cellPatch(group, row, {[field]: event.target.value} as Partial<StepRow>)}
            />
        );

        return [
            indexColumn(11 + (writable ? 1 : 0)),
            dataColumn(t('工序名称'), 'WorkName', 200, (row) => {
                const group = groupOf(row.__group);
                if (!group) return null;
                return writable
                    ? (
                        <WorkProcessSelect
                            value={toStringOrEmpty(row.WorkName)}
                            onChange={(code, process) => cellPatch(group, row, {
                                WorkName: process ? toStringOrEmpty(process.CrcName) || code : code,
                                WorkDesc: process ? toStringOrEmpty(process.CrcDesc) : '',
                            })}
                        />
                    )
                    : readonly(row, 'WorkName');
            }),
            /** 工序描述由所选工序档案带出，不能在表格里改 */
            dataColumn(t('工序描述'), 'WorkDesc', 240, (row) => readonly(row, 'WorkDesc')),
            dataColumn(t('操作要求'), 'Memo', 340, (row) => {
                const group = groupOf(row.__group);
                if (!group) return null;
                return (
                    <div style={{display: 'flex', flexDirection: 'column', gap: 4}}>
                        <ImagesCell
                            row={row}
                            editable={writable}
                            onChange={(patch) => cellPatch(group, row, patch)}
                        />
                        {writable
                            ? (
                                <Input.TextArea
                                    size="small"
                                    autoSize={{minRows: 1, maxRows: 4}}
                                    value={toStringOrEmpty(row.Memo)}
                                    onChange={(event) => cellPatch(group, row, {Memo: event.target.value})}
                                />
                            )
                            : <span>{toStringOrEmpty(row.Memo)}</span>}
                    </div>
                );
            }),
            dataColumn(t('车种'), 'WorkGroup', 100, (row) => {
                const group = groupOf(row.__group);
                if (!group) return null;
                return writable ? text(group, row, 'WorkGroup') : readonly(row, 'WorkGroup');
            }),
            dataColumn(t('难易度'), 'ND', 70, (row) => {
                const group = groupOf(row.__group);
                if (!group) return null;
                return writable
                    ? (
                        <Select
                            size="small"
                            allowClear
                            style={{width: '100%'}}
                            value={toStringOrEmpty(row.ND) || undefined}
                            options={ND_LIST.map((value) => ({label: value, value}))}
                            onChange={(next) => recalc(group, row, {ND: next ?? ''})}
                        />
                    )
                    : readonly(row, 'ND');
            }),
            dataColumn(t('用针型号'), 'PinSpec', 70, (row) => {
                const group = groupOf(row.__group);
                if (!group) return null;
                return writable ? text(group, row, 'PinSpec') : readonly(row, 'PinSpec');
            }),
            dataColumn(t('针距'), 'PinWidth', 70, (row) => {
                const group = groupOf(row.__group);
                if (!group) return null;
                return writable ? text(group, row, 'PinWidth') : readonly(row, 'PinWidth');
            }),
            dataColumn(t('测试S/PC'), 'TestVal', 70, (row) => {
                const group = groupOf(row.__group);
                if (!group) return null;
                return writable ? text(group, row, 'TestVal') : readonly(row, 'TestVal');
            }),
            dataColumn(t('报价工价'), 'GJ', 80, (row) => {
                const group = groupOf(row.__group);
                if (!group) return null;
                if (!writable) return readonly(row, 'GJ');
                const value = Number(row.GJ);
                return (
                    <InputNumber
                        size="small"
                        style={{width: '100%'}}
                        value={Number.isFinite(value) ? value : null}
                        onChange={(next) => recalc(group, row, {GJ: next ?? null})}
                    />
                );
            }),
            dataColumn(t('标准产量'), 'WorkQty', 80, (row) => <span>{calcWorkQty(row.TestVal)}</span>),
            ...(writable
                ? [{
                    title: t('操作'),
                    key: 'actions',
                    width: 120,
                    align: 'center' as const,
                    onCell: (record: TableRecord) => (isGroup(record) ? {colSpan: 0} : {}),
                    render: (_: unknown, record: TableRecord) => {
                        if (isGroup(record)) return null;
                        const row = record as RowRecord;
                        const group = groupOf(row.__group);
                        if (!group) return null;
                        return (
                            <div style={{display: 'flex', gap: 4, justifyContent: 'center'}}>
                                <Tooltip title={t('删除本行')}>
                                    <Button
                                        size="small"
                                        danger
                                        type="text"
                                        icon={<DeleteOutlined/>}
                                        loading={deletingKey === row.__key}
                                        onClick={() => void removeAt(group, row)}
                                    />
                                </Tooltip>
                                <Tooltip title={t('向上插入一行')}>
                                    <Button
                                        size="small"
                                        type="text"
                                        icon={<VerticalAlignTopOutlined/>}
                                        onClick={() => insertAt(group, row, 0)}
                                    />
                                </Tooltip>
                                <Tooltip title={t('向下插入一行')}>
                                    <Button
                                        size="small"
                                        type="text"
                                        icon={<PlusOutlined/>}
                                        onClick={() => insertAt(group, row, 1)}
                                    />
                                </Tooltip>
                            </div>
                        );
                    },
                }]
                : []),
        ];
    }, [addRow, cellPatch, deletingKey, groupOf, insertAt, recalc, removeAt, t, variant, writable]);

    return (
        // 外层 Card 已经负责圆角，表头再圆一次会在左上角露出底色缺口
        <ConfigProvider theme={{components: {Table: {headerBorderRadius: 0}}}}>
            <Table<TableRecord>
                rowKey="__key"
                size="small"
                bordered
                pagination={false}
                columns={columns}
                dataSource={records}
                scroll={{x: variant === 'process' ? 1460 : 1660}}
                rowClassName={(record) => (isGroup(record) ? 'step-group-row' : '')}
                locale={{emptyText: t('暂无工序')}}
            />
        </ConfigProvider>
    );
};
