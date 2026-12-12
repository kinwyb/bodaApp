import React from 'react';
import {Button, Form, Input, Select} from 'antd';
import {DateRangePicker} from '@/components/DateRangePicker';
import {SearchOutlined} from '@ant-design/icons';
import {CommandBar} from '@/components/CommandBar';
import {type AppColumnDef, FilterTable} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {usePageI18n} from '@/i18n/context';
import type {ViewPageProps} from '@/pages/types';
import {toDayjs} from '@/utils';
import {CreateQuotationModal} from './dialogs/CreateQuotationModal';
import type {QuotationListState} from './useQuotationList';
import {toQuery, type QuotationSearchValues} from './types';

type Props = ViewPageProps & {
    /** 列表列定义由具体页面给（销售 / 财务的列不一样） */
    columns: AppColumnDef[];
    /** 是否有「提交 / 审核」两个筛选（只有销售报价有） */
    showStatusFilters?: boolean;
    /** 状态与动作都来自 `useQuotationList`（桥在页面里装，所以这里不持有数据） */
    state: QuotationListState;
};

/**
 * 报价列表的展示层（销售 / 财务共用）。
 *
 * 状态在 `useQuotationList` 里、桥在页面 `index.tsx` 里注册；这里只把查询条、命令条、
 * 表格与新建弹窗摆出来。两张列表的差别只有列定义、命令条与两个状态筛选。
 */
export const QuotationListPage: React.FC<Props> = ({view, trail, columns, showStatusFilters = false, state}) => {
    const {t} = usePageI18n(view);
    const {
        form, tableRef, rows, loading, page, pageSize, total, commands,
        query, createOpen, createVariant, activeRow, loadData, handleSelectedChange,
        setPage, setPageSize, setQuery, setCreateOpen, pageSizeOptions, openDetail,
    } = state;

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
            <Form
                className="page-search"
                layout="inline"
                form={form}
                initialValues={{
                    range: [toDayjs(query.CreateStartDate) ?? null, toDayjs(query.CreateEndDate) ?? null],
                    StyleCode: query.StyleCode,
                    OrderCode: query.OrderCode,
                    IsCheck: query.IsCheck || undefined,
                    IsAudit: query.IsAudit || undefined,
                }}
                onFinish={(values) => {
                    setQuery(toQuery(values as QuotationSearchValues));
                    setPage(1);
                }}
                style={{marginTop: 10, marginBottom: 8}}
            >
                <Form.Item
                    name="range"
                    label={t('创建日期')}
                    rules={[{required: true, message: t('请选择创建日期范围')}]}
                >
                    <DateRangePicker allowClear={false} format="YYYY-MM-DD" style={{width: 240}}/>
                </Form.Item>
                <Form.Item name="StyleCode" label={t('款号')}>
                    <Input placeholder={t('款号')} allowClear onPressEnter={() => form.submit()} style={{width: 140}}/>
                </Form.Item>
                <Form.Item name="OrderCode" label={t('订单号')}>
                    <Input placeholder={t('订单号')} allowClear onPressEnter={() => form.submit()} style={{width: 140}}/>
                </Form.Item>
                {showStatusFilters && (
                    <>
                        <Form.Item name="IsCheck" label={t('提交')}>
                            <Select
                                allowClear
                                placeholder={t('全部')}
                                style={{width: 110}}
                                options={[
                                    {value: 'true', label: t('已提交')},
                                    {value: 'false', label: t('未提交')},
                                ]}
                            />
                        </Form.Item>
                        <Form.Item name="IsAudit" label={t('审核')}>
                            <Select
                                allowClear
                                placeholder={t('全部')}
                                style={{width: 110}}
                                options={[
                                    {value: 'true', label: t('已审核')},
                                    {value: 'false', label: t('未审核')},
                                ]}
                            />
                        </Form.Item>
                    </>
                )}
                <Form.Item>
                    <Button type="primary" icon={<SearchOutlined/>} onClick={() => form.submit()}>
                        {t('查询')}
                    </Button>
                </Form.Item>
            </Form>
            <div style={{flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column'}}>
                <FilterTable
                    ref={tableRef}
                    columns={columns}
                    records={rows as unknown as Array<Record<string, unknown>>}
                    rowKey="CostID"
                    loading={loading}
                    total={total}
                    page={page}
                    pageSize={pageSize}
                    pageSizeOptions={pageSizeOptions}
                    onPageChange={(nextPage, nextSize) => {
                        setPage(nextPage);
                        setPageSize(nextSize);
                    }}
                    onSelectedChange={handleSelectedChange}
                    onCellDblClick={(info) => {
                        // 表头 / 汇总行没有业务记录：双击列边界调列宽时 VTable 也会派发 dblclick_cell
                        if (info.isSummaryRow || !info.record) return;
                        openDetail(info.record as never);
                    }}
                />
            </div>
            <CreateQuotationModal
                view={view}
                variant={createVariant}
                open={createOpen}
                source={createVariant === 'copy' ? activeRow : null}
                onClose={() => setCreateOpen(false)}
                onSaved={() => {
                    setCreateOpen(false);
                    void loadData();
                }}
            />
        </div>
    );
};
