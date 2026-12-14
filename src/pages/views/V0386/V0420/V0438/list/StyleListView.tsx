import React, {useCallback} from 'react';
import {Button, DatePicker, Empty, Form, Input, Pagination, Select, Spin} from 'antd';
import type {FormInstance} from 'antd';
import type {Dayjs} from 'dayjs';
import {SearchOutlined} from '@ant-design/icons';
import type {Style} from '@/api';
import {CommandBar} from '@/components/CommandBar';
import type {CommandItem} from '@/components/CommandBar';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {usePageI18n} from '@/i18n/context';
import type {ViewTrailItem} from '@/pages/types';
import {PAGE_SIZE_OPTIONS, STYLE_SEASONS, STYLE_TYPES, toStyleQuery, type StyleSearchValues} from '../types';
import type {StyleListState} from './useStyleList';
import {StyleCard} from './StyleCard';

/**
 * 款式库列表的展示层：查询条 + 命令条 + 卡片网格 + 分页。
 *
 * 状态与请求在 `useStyleList`，桥与弹窗在页面入口 `index.tsx`；
 * 这里只负责画，并把手势（查询 / 打开 / 编辑 / 删除）交回上层。
 */

export type StyleListViewProps = {
    view: string;
    trail?: ViewTrailItem[];
    state: StyleListState;
    commands: CommandItem[];
    /** 查询条表单（桥的 query.set 会回填它，所以由上层持有） */
    form: FormInstance<StyleSearchValues>;
    defaultDateRange: [Dayjs, Dayjs];
    /** 卡片「编辑 / 删除」的按钮权限 */
    canEdit: boolean;
    canDelete: boolean;
    onOpen: (record: Style, type: 'look' | 'edit') => void;
    onRemove: (record: Style) => void;
    /** 查询条的「客户」放大镜：打开客户弹窗 */
    onPickCustomer: () => void;
};

export const StyleListView: React.FC<StyleListViewProps> = ({
    view,
    trail,
    state,
    commands,
    form,
    defaultDateRange,
    canEdit,
    canDelete,
    onOpen,
    onRemove,
    onPickCustomer,
}) => {
    const {t} = usePageI18n();

    const handleSearch = useCallback(() => {
        void state.applyQuery(toStyleQuery(form.getFieldsValue(true) as StyleSearchValues));
    }, [form, state]);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
            <Form
                className="page-search"
                layout="inline"
                form={form}
                initialValues={{dateRange: defaultDateRange}}
                onFinish={(values: StyleSearchValues) => void state.applyQuery(toStyleQuery(values))}
                style={{marginTop: 10, marginBottom: 8, rowGap: 8}}
            >
                <Form.Item name="dateRange" label={t('创建日期')}>
                    <DatePicker.RangePicker
                        allowClear
                        format="YYYY-MM-DD"
                        placeholder={[t('开始日期'), t('结束日期')]}
                    />
                </Form.Item>
                <Form.Item name="styleCode">
                    <Input
                        allowClear
                        placeholder={t('款号')}
                        style={{width: 160}}
                        onPressEnter={() => form.submit()}
                    />
                </Form.Item>
                <Form.Item name="styleName">
                    <Input
                        allowClear
                        placeholder={t('款式名称')}
                        style={{width: 160}}
                        onPressEnter={() => form.submit()}
                    />
                </Form.Item>
                <Form.Item name="styleType">
                    <Select
                        allowClear
                        placeholder={t('款式类型')}
                        style={{width: 120}}
                        options={STYLE_TYPES.map((value) => ({value, label: value}))}
                    />
                </Form.Item>
                <Form.Item name="styleTag">
                    <Select
                        allowClear
                        placeholder={t('请选择季节')}
                        style={{width: 120}}
                        options={STYLE_SEASONS.map((value) => ({value, label: t(value)}))}
                    />
                </Form.Item>
                <Form.Item name="customer">
                    <Input
                        allowClear
                        placeholder={t('客户')}
                        style={{width: 180}}
                        suffix={
                            <SearchOutlined
                                style={{cursor: 'pointer', color: 'rgba(0,0,0,0.45)'}}
                                onClick={onPickCustomer}
                            />
                        }
                        onPressEnter={() => form.submit()}
                    />
                </Form.Item>
                <Form.Item>
                    <Button type="primary" icon={<SearchOutlined/>} onClick={handleSearch}>
                        {t('查询')}
                    </Button>
                </Form.Item>
            </Form>
            <div className="v0438-list-scroll">
                {state.rows.length === 0 && !state.loading
                    ? (
                        /* 空态占满列表区，.Empty 在可用区域内水平 + 垂直居中 */
                        <div className="v0438-list-empty">
                            <Empty description={t('暂无款式')}/>
                        </div>
                    )
                    : (
                        <Spin spinning={state.loading}>
                            <div className="v0438-grid">
                                {state.rows.map((record) => (
                                    <StyleCard
                                        key={String(record.StyleID ?? record.StyleCode ?? '')}
                                        record={record}
                                        canEdit={canEdit}
                                        canDelete={canDelete}
                                        onOpen={(row) => onOpen(row, 'look')}
                                        onEdit={(row) => onOpen(row, 'edit')}
                                        onRemove={onRemove}
                                    />
                                ))}
                            </div>
                        </Spin>
                    )}
            </div>
            <div className="v0438-list-footer">
                <Pagination
                    size="small"
                    showSizeChanger
                    showQuickJumper
                    current={state.page}
                    pageSize={state.pageSize}
                    pageSizeOptions={PAGE_SIZE_OPTIONS}
                    total={state.total}
                    showTotal={(total) => t('共 {total} 条', {vars: {total}})}
                    onChange={(page, pageSize) => state.setPage(page, pageSize)}
                />
            </div>
        </div>
    );
};
