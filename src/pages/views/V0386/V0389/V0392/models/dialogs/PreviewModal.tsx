import React, {useMemo, useRef} from 'react';
import {Button, Modal} from 'antd';
import {DownloadOutlined} from '@ant-design/icons';
import type {AppColumnDef, GridTableApi} from '@/components/grid-table';
import {GridTable} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeDialog, type UIDialogHost} from '@/pages/agent/ui-bridge';
import type {StepRow} from '../../types';

type Props = {
    view: string;
    open: boolean;
    /** 四组工序合起来的行（旧站「预览数据」） */
    rows: StepRow[];
    onClose: () => void;
};

/**
 * 预览弹窗：旧站把四组工序拼成一张表看，并支持导出。
 * 导出直接复用 GridTable 自带的 CSV 导出，不再手写下载。
 */
export const PreviewModal: React.FC<Props> = ({view, open, rows, onClose}) => {
    const {t} = usePageI18n();
    const tableRef = useRef<GridTableApi | null>(null);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'WorkName', title: t('工序名称'), width: 220},
        {field: 'WorkDesc', title: t('工艺描述'), width: 320, fillRemaining: true},
        {field: 'ND', title: t('难易度'), width: 80},
        {field: 'TestVal', title: t('测试S/PC'), width: 100},
        {field: 'GJ', title: t('报价'), width: 90, dataType: 'double'},
    ], [t]);

    const bridge = useMemo<UIDialogHost>(() => ({
        snapshot: () => ({
            id: 'sewProcessWorkPreview',
            title: t('预览数据'),
            mode: 'view',
            recordId: null,
            fields: [],
            errors: [],
        }),
        actions: () => [
            {id: 'items.get', label: '读取预览工序', group: 'form', returns: 'result', effect: 'read'},
            {id: 'preview.export', label: '导出预览数据', group: 'form', effect: 'action'},
            {id: 'form.cancel', label: '关闭预览', group: 'form', effect: 'action'},
        ],
        handlers: {
            'items.get': () => ({
                columns: columns.flatMap((column) => (
                    'field' in column && column.field
                        ? [{
                            field: column.field,
                            title: String(column.title ?? column.field),
                            type: column.dataType === 'double' ? 'number' as const : undefined,
                        }]
                        : []
                )),
                rowKey: '__key',
                total: rows.length,
                rows,
            }),
            'preview.export': async () => {
                await tableRef.current?.exportCsv(t('工艺数据'));
                return `已导出 ${rows.length} 行预览数据`;
            },
            'form.cancel': () => {
                onClose();
                return '已关闭预览';
            },
        },
        guide: {
            summary: '预览四组工序合并后的数据，并可导出 CSV',
            steps: ['items.get 读取当前预览行', 'preview.export 下载 CSV', 'form.cancel 关闭预览'],
            cautions: ['预览窗口只读，不修改工序单'],
        },
    }), [columns, onClose, rows, t]);
    useUIBridgeDialog(view, bridge, open);

    return (
        <Modal
            open={open}
            title={t('预览数据')}
            onCancel={onClose}
            width={980}
            footer={null}
            destroyOnHidden
        >
            <div style={{marginBottom: 8}}>
                <Button
                    size="small"
                    icon={<DownloadOutlined/>}
                    onClick={() => void tableRef.current?.exportCsv(t('工艺数据'))}
                >
                    {t('导出数据')}
                </Button>
            </div>
            <div style={{height: 460}}>
                <GridTable
                    ref={tableRef}
                    columns={columns}
                    records={rows as unknown as Array<Record<string, unknown>>}
                    rowKey="__key"
                    rowNumber={false}
                    autoFillWidth
                    exportOptions={{exportCsvOptions: {fileName: t('工艺数据')}}}
                />
            </div>
        </Modal>
    );
};
