import React, {useMemo, useRef} from 'react';
import {Button, Modal} from 'antd';
import {DownloadOutlined} from '@ant-design/icons';
import type {AppColumnDef, GridTableApi} from '@/components/grid-table';
import {GridTable} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import type {StepRow} from '../../types';

type Props = {
    open: boolean;
    /** 四组工序合起来的行（旧站「预览数据」） */
    rows: StepRow[];
    onClose: () => void;
};

/**
 * 预览弹窗：旧站把四组工序拼成一张表看，并支持导出。
 * 导出直接复用 GridTable 自带的 CSV 导出，不再手写下载。
 */
export const PreviewModal: React.FC<Props> = ({open, rows, onClose}) => {
    const {t} = usePageI18n();
    const tableRef = useRef<GridTableApi | null>(null);

    const columns = useMemo<AppColumnDef[]>(() => [
        {field: 'WorkName', title: t('工艺名称'), width: 220},
        {field: 'WorkDesc', title: t('工艺描述'), width: 320, fillRemaining: true},
        {field: 'ND', title: t('难易度'), width: 80},
        {field: 'TestVal', title: t('测试S/PC'), width: 100},
        {field: 'GJ', title: t('报价'), width: 90, dataType: 'double'},
    ], [t]);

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
