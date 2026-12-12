import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Button, Form, Input, Pagination, Select, Space} from 'antd';
import {DateRangePicker} from '@/components/DateRangePicker';
import {ReloadOutlined, SearchOutlined} from '@ant-design/icons';
import type {ColumnsDefine} from '@visactor/vtable';
import type {Dayjs} from 'dayjs';
import {ApiError, viewApi, type ViewRow, type ViewRowQuery, type ViewRowStatus} from '@/api';
import {usePermission} from '@/store/permission-context';
import {GridTable} from '@/components/grid-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import type {ViewPageProps} from './types';
import {usePageI18n} from '@/i18n/context';

const DEFAULT_PAGE_SIZE = 30;

interface SearchValues {
    keyword?: string;
    status?: ViewRowStatus;
    dateRange?: [Dayjs, Dayjs];
}

/** 通用列表页：未单独实现页面的菜单都走这里 */
const ViewPage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {actions, hasButton} = usePermission();
    const [form] = Form.useForm<SearchValues>();
    const [dataSource, setDataSource] = useState<ViewRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [total, setTotal] = useState(0);
    const [query, setQuery] = useState<ViewRowQuery>({page: 1, pageSize: DEFAULT_PAGE_SIZE});

    // 该菜单声明的按钮权限；未声明按钮的菜单不做限制
    const actionItems = actions.get(view) ?? [];
    const canEdit = useMemo(() => {
        if (actionItems.length === 0) return true;
        const item = actionItems.find((entry) => ['编辑', '修改'].includes(entry.name));
        return item ? hasButton(item.menuCode) : false;
    }, [actionItems, hasButton]);
    const canDelete = useMemo(() => {
        if (actionItems.length === 0) return true;
        const item = actionItems.find((entry) => ['删除', '移除'].includes(entry.name));
        return item ? hasButton(item.menuCode) : false;
    }, [actionItems, hasButton]);

    const loadData = useCallback(
        async (params: ViewRowQuery) => {
            setLoading(true);
            try {
                const res = await viewApi.rows(view, params);
                setDataSource(res.data ?? []);
                setTotal(res.page?.total ?? res.data?.length ?? 0);
            } catch (error) {
                message.error(error instanceof ApiError ? error.message : t('加载数据失败'));
            } finally {
                setLoading(false);
            }
        },
        [message, t, view],
    );

    useEffect(() => {
        // void loadData(query);
    }, [loadData, query]);

    const handleDelete = useCallback(
        async (id: string) => {
            try {
                await viewApi.removeRow(view, id);
                message.success(t('已删除 {id}', {vars: {id}}));
                await loadData(query);
            } catch (error) {
                message.error(error instanceof ApiError ? error.message : t('删除失败'));
            }
        },
        [loadData, message, query, t, view],
    );

    const columns = useMemo<ColumnsDefine>(() => {
        const statusMap: Record<ViewRowStatus, { color: string; label: string }> = {
            enabled: {color: '#52c41a', label: t('正常')},
            disabled: {color: '#8c8c8c', label: t('停用')},
        };
        const base: ColumnsDefine = [
            {field: 'id', title: '编号', width: 200, sort: true},
            {field: 'name', title: '名称', width: 220},
            {
                field: 'status',
                title: '状态',
                width: 100,
                fieldFormat: (record: ViewRow) => statusMap[record.status]?.label ?? '',
                style: (args: { dataValue?: unknown }) => ({
                    color: statusMap[args.dataValue as ViewRowStatus]?.color ?? '#1f1f1f',
                }),
            },
            {field: 'createdAt', title: '创建时间', width: 180, sort: true},
        ];
        const operationColumns = [];
        if (canEdit) {
            operationColumns.push({
                field: '__edit',
                title: '编辑',
                width: 64,
                cellType: 'link' as const,
                fieldFormat: () => t('编辑'),
                style: {color: '#1677ff', textAlign: 'center' as const},
            });
        }
        if (canDelete) {
            operationColumns.push({
                field: '__delete',
                title: '删除',
                width: 64,
                cellType: 'link' as const,
                fieldFormat: () => t('删除'),
                style: {color: '#ff4d4f', textAlign: 'center' as const},
            });
        }
        if (operationColumns.length) {
            base.push({title: '操作', columns: operationColumns});
        }
        return base;
    }, [canDelete, canEdit, t]);

    const statusOptions = useMemo(
        () => [
            {value: 'enabled', label: t('正常')},
            {value: 'disabled', label: t('停用')},
        ],
        [t],
    );

    const onCellClick = useCallback(
        (info: { field?: string; record?: Record<string, unknown> }) => {
            const id = String(info.record?.id ?? '');
            if (!id) return;
            if (info.field === '__edit') {
                message.info(t('编辑 {id}', {vars: {id}}));
            } else if (info.field === '__delete') {
                modal.confirm({
                    title: t('确认删除该记录？'),
                    okText: t('确认'),
                    cancelText: t('取消'),
                    onOk: () => handleDelete(id),
                });
            }
        },
        [handleDelete, message, modal, t],
    );

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <Form
                className="page-search"
                form={form}
                layout="inline"
                onFinish={(values: SearchValues) => {
                    setQuery((prev) => ({
                        ...prev,
                        page: 1,
                        keyword: values.keyword,
                        status: values.status,
                        startDate: values.dateRange?.[0]?.format('YYYY-MM-DD'),
                        endDate: values.dateRange?.[1]?.format('YYYY-MM-DD'),
                    }));
                }}
            >
                <Form.Item name="keyword">
                    <Input placeholder={t('编号/名称')} allowClear/>
                </Form.Item>
                <Form.Item name="status">
                    <Select placeholder={t('状态')} allowClear style={{width: 120}} options={statusOptions}/>
                </Form.Item>
                <Form.Item name="dateRange">
                    <DateRangePicker/>
                </Form.Item>
                <Form.Item>
                    <Space>
                        <Button type="primary" htmlType="submit" icon={<SearchOutlined/>}>
                            {t('搜索')}
                        </Button>
                        <Button
                            icon={<ReloadOutlined/>}
                            onClick={() => {
                                form.resetFields();
                                setQuery({page: 1, pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE});
                            }}
                        >
                            {t('重置')}
                        </Button>
                    </Space>
                </Form.Item>
            </Form>

            <div className="grid-table-host">
                <GridTable
                    columns={columns}
                    records={dataSource as unknown as Array<Record<string, unknown>>}
                    rowKey="id"
                    emptyTip={loading ? t('加载中…') : t('暂无数据')}
                    onCellClick={onCellClick}
                />
            </div>

            <div className="grid-footer">
                <span>{t('计数 = {count}', {vars: {count: dataSource.length}})}</span>
                <Pagination
                    size="small"
                    current={query.page}
                    pageSize={query.pageSize}
                    total={total}
                    showSizeChanger
                    pageSizeOptions={[10, 30, 50, 100]}
                    showTotal={(count) => t('共 {count} 条', {vars: {count}})}
                    onChange={(page, pageSize) => setQuery((prev) => ({...prev, page, pageSize}))}
                />
            </div>
        </div>
    );
};

export default ViewPage;
