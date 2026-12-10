import React from 'react';
import {Button, Form, Segmented, Select} from 'antd';
import {SearchOutlined} from '@ant-design/icons';
import {CommandBar, type CommandItem} from '@/components/CommandBar';
import {FilterTable, type FilterTableApi, type RowCellMergeHook} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {OrderCodeSelect} from '@/components/quick-select';
import type {ViewPageProps} from '@/pages/types';

export type CapacityPageLayoutProps = {
    view: string;
    trail: ViewPageProps['trail'];
    t: (source: string) => string;
    loading: boolean;
    orgsLoading: boolean;
    showOrgSelect: boolean;
    orgOptions: Array<{ value: string; label: string }>;
    orgId: string;
    onOrgChange: (value: string) => void;
    workPlaceVisible: boolean;
    workPlaceLabel: string;
    workPlace: string;
    workPlaceOptions: Array<{ value: string; label: string }>;
    onWorkPlaceChange: (value: string) => void;
    orderCode: string;
    onOrderCodeChange: (value: string) => void;
    showRate: boolean;
    onShowRateChange: (value: boolean) => void;
    onQuery: () => void;
    commands: CommandItem[];
    tableRef: React.RefObject<FilterTableApi | null>;
    columns: React.ComponentProps<typeof FilterTable>['columns'];
    rows: Array<Record<string, unknown>>;
    exportName: string;
    emptyTip: string;
    cellStyle: React.ComponentProps<typeof FilterTable>['cellStyle'];
    mergeRowCells?: RowCellMergeHook;
    onCellDblClick: React.ComponentProps<typeof FilterTable>['onCellDblClick'];
    dialogs?: React.ReactNode;
};

export function CapacityPageLayout({
                                       view,
                                       trail,
                                       t,
                                       loading,
                                       orgsLoading,
                                       showOrgSelect,
                                       orgOptions,
                                       orgId,
                                       onOrgChange,
                                       workPlaceVisible,
                                       workPlaceLabel,
                                       workPlace,
                                       workPlaceOptions,
                                       onWorkPlaceChange,
                                       orderCode,
                                       onOrderCodeChange,
                                       showRate,
                                       onShowRateChange,
                                       onQuery,
                                       commands,
                                       tableRef,
                                       columns,
                                       rows,
                                       exportName,
                                       emptyTip,
                                       cellStyle,
                                       mergeRowCells,
                                       onCellDblClick,
                                       dialogs,
                                   }: CapacityPageLayoutProps): React.ReactElement {
    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
            <Form
                className="page-search"
                layout="inline"
                style={{marginTop: 10, marginBottom: 8}}
                onFinish={onQuery}
            >
                {showOrgSelect ? (
                    <Form.Item label={t('组织')}>
                        <Select
                            style={{width: 150}}
                            loading={orgsLoading}
                            value={orgId}
                            options={orgOptions}
                            onChange={onOrgChange}
                        />
                    </Form.Item>
                ) : null}
                {workPlaceVisible ? (
                    <Form.Item label={workPlaceLabel}>
                        <Select
                            style={{width: 110}}
                            value={workPlace}
                            options={workPlaceOptions}
                            onChange={onWorkPlaceChange}
                        />
                    </Form.Item>
                ) : null}
                <Form.Item label={t('订单号')}>
                    <OrderCodeSelect
                        value={orderCode}
                        onChange={onOrderCodeChange}
                        placeholder={t('订单号')}
                        style={{width: 190}}
                    />
                </Form.Item>
                <Form.Item label={t('显示模式')}>
                    <Segmented
                        value={showRate ? 'rate' : 'hours'}
                        options={[
                            {value: 'hours', label: t('工时')},
                            {value: 'rate', label: t('比率')},
                        ]}
                        onChange={(value) => onShowRateChange(value === 'rate')}
                    />
                </Form.Item>
                <Form.Item>
                    <Button type="primary" htmlType="submit" icon={<SearchOutlined/>}>
                        {t('查询')}
                    </Button>
                </Form.Item>
            </Form>
            <FilterTable
                ref={tableRef}
                columns={columns}
                records={rows}
                rowKey="_rowKey"
                loading={loading}
                showPagination={false}
                frozenColCount={3}
                exportName={exportName}
                cellStyle={cellStyle}
                mergeRowCells={mergeRowCells}
                onCellDblClick={onCellDblClick}
                emptyTip={emptyTip}
            />
            {dialogs}
        </div>
    );
}
