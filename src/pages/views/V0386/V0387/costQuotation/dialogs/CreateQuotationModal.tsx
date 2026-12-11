import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Button, Checkbox, Col, Form, Image, Input, Modal, Row, Select, Spin} from 'antd';
import {SearchOutlined} from '@ant-design/icons';
import type {SaleCost} from '@/api';
import {quotationApi, resourceUrl, styleBriefApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {DESIGN_TYPES, PRODUCT_TYPES, WORK_PLACES} from '../constants';

type Props = {
    /** custom=自制报价（空单）；copy=复制报价（从来源单带出明细） */
    variant: 'custom' | 'copy';
    open: boolean;
    /** 复制时的来源单（只用它的 CostID 去读整单） */
    source: {CostID?: string | null} | null;
    onClose: () => void;
    onSaved: () => void;
};

/** 字段行距：三列排布下 24 太松，压到 16；图片那格要跟 label 顶部对齐 */
const FIELD_STYLE: React.CSSProperties = {marginBottom: 16};

/** 没图时的占位框：与有图时的尺寸一致，避免查款号后整块跳动 */
const IMAGE_PLACEHOLDER: React.CSSProperties = {
    width: 150,
    height: 100,
    border: '1px dashed #d9d9d9',
    borderRadius: 4,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#bfbfbf',
    fontSize: 12,
    background: '#fafafa',
};

type FormValues = {
    StyleCode?: string;
    ProductName?: string;
    OrderCode?: string;
    Color?: string;
    Size?: string;
    Customer?: string;
    DesignTypeName?: string;
    ProductType?: string;
    WorkPlace?: string;
    Image?: string;
    IsJPOrder?: boolean;
};

/**
 * 自制报价 / 复制报价弹窗。
 *
 * 两张入口只有标题与提交接口不同，字段一样：款号查一次把名称 / 颜色 / 尺码 / 客户 / 图片带出来，
 * 其余手填。复制报价会先把来源单整单读出来（含明细），保存时把主键清掉再提交，
 * 由后端重新分配单号 —— 与旧站 `createFormCopy` 的行为一致。
 */
export const CreateQuotationModal: React.FC<Props> = ({variant, open, source, onClose, onSaved}) => {
    const {message} = App.useApp();
    const {t} = usePageI18n();
    const [form] = Form.useForm<FormValues>();
    const [colors, setColors] = useState<string[]>([]);
    const [sizes, setSizes] = useState<string[]>([]);
    const [base, setBase] = useState<SaleCost | null>(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const image = Form.useWatch('Image', form);

    const title = variant === 'copy' ? t('复制报价') : t('自制报价');

    useEffect(() => {
        if (!open) return;
        form.resetFields();
        setColors([]);
        setSizes([]);
        setBase(null);
        if (variant !== 'copy' || !source?.CostID) return;
        setLoading(true);
        void quotationApi.info('sale', String(source.CostID))
            .then((detail) => {
                setBase(detail);
                form.setFieldsValue({
                    StyleCode: detail.StyleCode ?? '',
                    ProductName: detail.ProductName ?? '',
                    OrderCode: detail.OrderCode ?? '',
                    Color: detail.Color ?? '',
                    Size: detail.Size ?? '',
                    Customer: detail.Customer ?? '',
                    DesignTypeName: detail.DesignTypeName ?? '',
                    ProductType: detail.ProductType ?? '',
                    WorkPlace: detail.WorkPlace ?? '',
                    Image: detail.Image ?? '',
                    IsJPOrder: Boolean(detail.IsJPOrder),
                });
            })
            .catch((error: unknown) => {
                void message.error(ErrorMessage(error, t('读取来源报价失败')));
            })
            .finally(() => setLoading(false));
    }, [form, message, open, source?.CostID, t, variant]);

    /** 款号查一次：颜色 / 尺码候选 + 名称、产品类别、客户、图片 */
    const queryStyle = useCallback(async () => {
        const styleCode = String(form.getFieldValue('StyleCode') ?? '').trim();
        if (!styleCode) {
            void message.warning(t('请先输入款号'));
            return;
        }
        try {
            const style = await styleBriefApi.info(styleCode);
            setColors((style.Colors ?? []).map((item) => String(item.Name ?? '')).filter(Boolean));
            setSizes((style.Sizes ?? []).map((item) => String(item.Name ?? '')).filter(Boolean));
            form.setFieldsValue({
                ProductName: style.StyleName ?? '',
                ProductType: style.StyleType ?? '',
                Image: style.Image ?? '',
                Customer: style.Customer ?? '',
            });
        } catch (error) {
            void message.error(ErrorMessage(error, t('款号查询失败')));
        }
    }, [form, message, t]);

    const submit = useCallback(async () => {
        const values = await form.validateFields();
        setSaving(true);
        try {
            if (variant === 'custom') {
                await quotationApi.createCustom({
                    ...values,
                    CostID: '',
                    DesignStyleID: '',
                } as SaleCost);
            } else {
                // 来源单只用来带出明细：主键与时间戳一律清掉，由后端重新分配
                await quotationApi.createCopy({
                    ...(base ?? {}),
                    ...values,
                    CostID: '',
                    CostNo: '',
                    DesignStyleID: '',
                    CreateTime: '',
                    CreateUser: '',
                    UpdateTime: '',
                    UpdateUser: '',
                    CheckTime: '',
                    CheckUser: '',
                    AuditTime: '',
                    AuditUser: '',
                    IsCheck: false,
                    IsAudit: false,
                } as SaleCost);
            }
            void message.success(t('保存成功'));
            onSaved();
        } catch (error) {
            void message.error(ErrorMessage(error, t('保存失败')));
        } finally {
            setSaving(false);
        }
    }, [base, form, message, onSaved, t, variant]);

    const colorOptions = useMemo(() => colors.map((value) => ({value, label: value})), [colors]);
    const sizeOptions = useMemo(() => sizes.map((value) => ({value, label: value})), [sizes]);

    return (
        <Modal
            title={title}
            open={open}
            onCancel={onClose}
            width={1000}
            destroyOnHidden
            footer={[
                <Button key="cancel" onClick={onClose}>{t('取消')}</Button>,
                <Button key="ok" type="primary" loading={saving} onClick={() => void submit()}>{t('保存')}</Button>,
            ]}
        >
            <Spin spinning={loading}>
                {/* 三列排布照旧站弹窗：款号 / 款名称 / 订单号 → 颜色 / 尺码 / 客户 → 类别 / 基地 → 图片 / 精品款 */}
                <Form
                    form={form}
                    layout="horizontal"
                    // 90px 是旧站 formLabelWidth 的宽度：正好放下「样品类别 / 产品类别 / 生产基地」四个字 + 必填星号
                    labelCol={{flex: '90px'}}
                    labelWrap={false}
                    colon={false}
                    initialValues={{IsJPOrder: false}}
                >
                    <Row gutter={[16, 0]}>
                        <Col span={8}>
                            <Form.Item
                                name="StyleCode"
                                label={t('款号')}
                                rules={[{required: true, message: t('请输入款号')}]}
                                style={FIELD_STYLE}
                            >
                                <Input
                                    placeholder={t('输入款号后点右侧查询')}
                                    addonAfter={(
                                        <span style={{cursor: 'pointer'}} onClick={() => void queryStyle()}>
                                            <SearchOutlined/>
                                        </span>
                                    )}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="ProductName"
                                label={t('款名称')}
                                rules={[{required: true, message: t('请输入款名称')}]}
                                style={FIELD_STYLE}
                            >
                                <Input/>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item name="OrderCode" label={t('订单号')} style={FIELD_STYLE}>
                                <Input/>
                            </Form.Item>
                        </Col>

                        <Col span={8}>
                            <Form.Item
                                name="Color"
                                label={t('颜色')}
                                rules={[{required: true, message: t('请选择颜色')}]}
                                style={FIELD_STYLE}
                            >
                                {colorOptions.length > 0
                                    ? <Select showSearch allowClear placeholder={t('请选择')} options={colorOptions}/>
                                    : <Input placeholder={t('查款号带出，也可直接输入')}/>}
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="Size"
                                label={t('尺码')}
                                rules={[{required: true, message: t('请选择尺码')}]}
                                style={FIELD_STYLE}
                            >
                                {sizeOptions.length > 0
                                    ? <Select showSearch allowClear placeholder={t('请选择')} options={sizeOptions}/>
                                    : <Input placeholder={t('查款号带出，也可直接输入')}/>}
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="Customer"
                                label={t('客户')}
                                rules={[{required: true, message: t('请输入客户')}]}
                                style={FIELD_STYLE}
                            >
                                <Input/>
                            </Form.Item>
                        </Col>

                        <Col span={8}>
                            <Form.Item
                                name="DesignTypeName"
                                label={t('样品类别')}
                                rules={[{required: true, message: t('请选择样品类别')}]}
                                style={FIELD_STYLE}
                            >
                                <Select
                                    allowClear
                                    placeholder={t('请选择')}
                                    options={DESIGN_TYPES.map((value) => ({value, label: value}))}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="ProductType"
                                label={t('产品类别')}
                                rules={[{required: true, message: t('请选择产品类别')}]}
                                style={FIELD_STYLE}
                            >
                                <Select
                                    allowClear
                                    placeholder={t('请选择产品类别')}
                                    options={PRODUCT_TYPES.map((value) => ({value, label: value}))}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="WorkPlace"
                                label={t('生产基地')}
                                rules={[{required: true, message: t('请选择生产基地')}]}
                                style={FIELD_STYLE}
                            >
                                <Select
                                    allowClear
                                    placeholder={t('请选择生产基地')}
                                    options={WORK_PLACES.map((value) => ({value, label: value}))}
                                />
                            </Form.Item>
                        </Col>

                        <Col span={16}>
                            <Form.Item name="Image" label={t('图片')} style={{...FIELD_STYLE, alignItems: 'flex-start'}}>
                                {image
                                    ? (
                                        <Image
                                            src={resourceUrl(String(image))}
                                            width={150}
                                            height={100}
                                            style={{
                                                objectFit: 'contain',
                                                border: '1px solid #f0f0f0',
                                                borderRadius: 4,
                                                background: '#fafafa',
                                            }}
                                        />
                                    )
                                    : (
                                        <div style={IMAGE_PLACEHOLDER}>
                                            {t('查款号后带出')}
                                        </div>
                                    )}
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item name="IsJPOrder" label={t('精品款')} valuePropName="checked" style={FIELD_STYLE}>
                                <Checkbox/>
                            </Form.Item>
                        </Col>
                    </Row>
                </Form>
            </Spin>
        </Modal>
    );
};
