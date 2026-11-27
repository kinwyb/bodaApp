import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {App, Button, Col, DatePicker, Form, Input, Modal, Row, Select, Space, Spin, Upload,} from 'antd';
import {PlusOutlined, UploadOutlined} from '@ant-design/icons';
import type {Dayjs} from 'dayjs';
import type {DyOrderSavePayload} from '@/api';
import {dyOrderApi, employeeApi, UPLOAD_URL} from '@/api';
import {ErrorMessage, getToken} from '@/api/request';
import {useAuth} from '@/store/auth-context';
import {now, toDateString, toDayjs} from '@/utils';
import {WORK_PLACES} from '../../constants';
import type {FormMode} from '../../types';
import {ColorSizeMatrix} from './ColorSizeMatrix';
import {SewItemsTable} from './SewItemsTable';
import {type DyOrderFormValues, validateDyOrderForm} from './dyOrderEditValidation';
import type {DyOrderInfo, DyOrderList} from "@/api/schemas/plm/dyOrder.ts";

type Props = {
    open: boolean;
    mode: FormMode;
    /** 编辑/复制的源单；新增传 null */
    row: DyOrderList | null;
    /** 样品类别候选（来自 /produce/dy/simpleType/query） */
    simpleTypes?: Array<{ TypeID?: string | null; SampleType?: string | null }>;
    /** 产品类型候选：从列表数据派生，避免为一个下拉再造一个字典接口 */
    productTypes?: string[];
    onCancel: () => void;
    onSaved: () => void;
};

const TITLES: Record<FormMode, string> = {
    add: '新增打样单',
    edit: '编辑打样单',
    copy: '复制打样单',
};

/**
 * 新增 / 编辑 / 复制打样单。
 *
 * 三种模式共用一个表单：复制 = 拉原单、清主键、交期推到 8 天后（旧系统同样是 8 天）。
 * 编辑模式下若单据已审核，入口命令就已经拦住了，这里不重复判断。
 */
export const DyOrderEdit: React.FC<Props> = ({
                                                 open,
                                                 mode,
                                                 row,
                                                 simpleTypes = [],
                                                 productTypes = [],
                                                 onCancel,
                                                 onSaved,
                                             }) => {
    const {message} = App.useApp();
    const {userInfo} = useAuth();
    const [form] = Form.useForm<DyOrderFormValues>();
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [employees, setEmployees] = useState<Array<{ Employee: string; EmployeeNo: string }>>([]);
    const [attachmentName, setAttachmentName] = useState('');
    const [imageUrl, setImageUrl] = useState('');

    /**
     * 明细数据是否已经就位。
     *
     * 颜色矩阵和缝制辅料表都是「挂载时读一次 Form 的值，之后不再听回传」，
     * 所以必须等 `setFieldsValue` 之后再挂载它们 —— 否则编辑模式下先挂出一个空表，
     * 后面数据到了也不会再更新。
     */
    const [dataReady, setDataReady] = useState(false);

    /** 打样师候选：`SocialNo === 'D'` 的人（与查询条同一口径） */
    useEffect(() => {
        if (!open) return;
        (async () => {
            try {
                const res = await employeeApi.list({isWork: 1});
                const list = (res.data ?? [])
                    .filter((item) => item.SocialNo === 'D')
                    .map((item) => ({Employee: item.Employee, EmployeeNo: item.EmployeeNo}));
                setEmployees(list);
            } catch {
                // 人员拿不到只影响下拉，不阻塞开单
            }
        })();
    }, [open]);

    /** 打开时按模式装数据 */
    useEffect(() => {
        if (!open) {
            // 关窗就复位：下次打开的首帧不会先闪一个上一次的旧明细
            setDataReady(false);
            return;
        }
        form.resetFields();
        setAttachmentName('');
        setImageUrl('');
        setDataReady(false);

        if (mode === 'add' || !row) {
            form.setFieldsValue({
                ColorSize: [],
                SewItems: [],
                OrderCode: '',
                Customer: '',
                CustomerMemo: '',
                DyeMemo: '',
                Memo: '',
                SewMemo: '',
            });
            // 新增没有异步，值一填好就可以挂明细控件
            setDataReady(true);
            return;
        }

        setLoading(true);
        (async () => {
            try {
                const res = await dyOrderApi.info(row.DyOrderID);
                const detail: DyOrderInfo | undefined = res.data;
                if (!detail) return;

                const isCopy = mode === 'copy';
                form.setFieldsValue({
                    // 复制：清主键、清打样师，交期往后推 8 天（旧系统行为）
                    StyleCode: detail.StyleCode ?? '',
                    ProductName: detail.ProductName ?? '',
                    SimpleTypeID: detail.SimpleTypeID ?? '',
                    YPLevel: Number(detail.YPLevel) || undefined,
                    WorkPlace: detail.WorkPlace ?? undefined,
                    ProductType: detail.ProductType ?? undefined,
                    OrderCode: detail.OrderCode ?? '',
                    EndDate: (isCopy ? now().add(8, 'day') : toDayjs(detail.EndDate)) as Dayjs | undefined,
                    Ywy: detail.Ywy ?? '',
                    YwyNo: detail.YwyNo ?? '',
                    DyUser: isCopy ? undefined : (detail.DyUser ?? undefined),
                    Customer: detail.Customer ?? '',
                    CustomerMemo: detail.CustomerMemo ?? '',
                    DyeMemo: detail.DyeMemo ?? '',
                    Memo: detail.Memo ?? '',
                    SewMemo: detail.SewMemo ?? '',
                    ExtendFile: isCopy ? undefined : (detail.ExtendFile ?? undefined),
                    ExtendFileName: detail.ExtendFileName ?? '',
                    Image: detail.Image ?? '',
                    ColorSize: (detail.ColorSize ?? []).map((item) => ({...item})),
                    SewItems: (detail.SewItems ?? []).map((item) => ({...item})),
                });
                setAttachmentName(detail.ExtendFileName ?? '');
                setImageUrl(detail.Image ?? '');
            } catch (error) {
                void message.error(ErrorMessage(error, '加载打样单失败'));
            } finally {
                setLoading(false);
                // 拉不到数据也要放行：否则弹窗里永远是空的，连手工补录都做不到
                setDataReady(true);
            }
        })();
    }, [open, mode, row, form, message]);

    /** 业务员失焦时用工号回填：姓名是自由输入，后端只认工号 */
    const resolveYwyNo = useCallback(async () => {
        const name = String(form.getFieldValue('Ywy') ?? '').trim();
        if (!name) return;
        try {
            const res = await employeeApi.list({employee: name});
            const first = res.data?.[0];
            if (first) form.setFieldValue('YwyNo', first.EmployeeNo);
            else void message.error('姓名错误或员工不存在');
        } catch {
            void message.error('姓名错误或员工不存在');
        }
    }, [form, message]);

    const productTypeOptions = useMemo(
        () => productTypes.filter(Boolean).map((item) => ({label: item, value: item})),
        [productTypes],
    );

    const handleSave = useCallback(async () => {
        let values: DyOrderFormValues;
        try {
            values = await form.validateFields();
        } catch {
            return;
        }
        const error = validateDyOrderForm(values, userInfo);
        if (error) {
            void message.error(error);
            return;
        }

        const payload: DyOrderSavePayload = {
            // 编辑才带主键；新增和复制都不带，由后端生成
            DyOrderID: mode === 'edit' ? row?.DyOrderID : undefined,
            StyleCode: values.StyleCode,
            ProductName: values.ProductName,
            SimpleTypeID: values.SimpleTypeID,
            YPLevel: values.YPLevel === undefined ? '' : String(values.YPLevel),
            WorkPlace: values.WorkPlace,
            ProductType: values.ProductType,
            OrderCode: values.OrderCode,
            EndDate: toDateString(values.EndDate as Dayjs | undefined),
            Ywy: values.Ywy,
            YwyNo: values.YwyNo,
            DyUser: values.DyUser,
            Customer: values.Customer,
            CustomerMemo: values.CustomerMemo,
            DyeMemo: values.DyeMemo,
            Memo: values.Memo,
            SewMemo: values.SewMemo,
            Image: values.Image,
            ExtendFile: values.ExtendFile,
            ExtendFileName: values.ExtendFileName,
            ColorSize: values.ColorSize ?? [],
            SewItems: values.SewItems ?? [],
        };

        setSaving(true);
        try {
            await dyOrderApi.save(payload);
            void message.success('保存成功');
            onSaved();
        } catch (err) {
            void message.error(ErrorMessage(err, '保存失败'));
        } finally {
            setSaving(false);
        }
    }, [form, userInfo, message, mode, row, onSaved]);

    return (
        <Modal
            open={open}
            title={TITLES[mode]}
            width={1080}
            destroyOnHidden
            mask={{
                closable: false,
            }}
            onCancel={onCancel}
            footer={(
                <Space>
                    <Button onClick={onCancel}>取消</Button>
                    <Button type="primary" loading={saving} onClick={() => void handleSave()}>保存</Button>
                </Space>
            )}
        >
            <Spin spinning={loading}>
                {/*
                 * `labelWrap` 是给「样衣[颜色/尺码/数量]」留的：它比 110px 的 label 列宽出十来像素，
                 * 不开换行就会被 label 容器的 `overflow:hidden` 从尾部裁掉（视觉上像被右边的
                 * 「增加颜色」按钮压住）。其余 label 都放得下，不会因此多出一行。
                 */}
                <Form form={form} layout="horizontal" labelCol={{flex: '110px'}} labelWrap colon={false}>
                    <Row gutter={16}>
                        <Col span={8}>
                            <Form.Item
                                name="StyleCode"
                                label="款号"
                                rules={[{required: true, message: '请输入款号'}]}
                            >
                                <Input allowClear placeholder="请输入款号"/>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="ProductName"
                                label="款名称"
                                rules={[{required: true, message: '请输入款名称'}]}
                            >
                                <Input allowClear placeholder="请输入款名称"/>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="SimpleTypeID"
                                label="样品类别"
                                rules={[{required: true, message: '请选样品类别'}]}
                            >
                                <Select
                                    allowClear
                                    placeholder="请选择"
                                    options={simpleTypes.map((item) => ({
                                        label: String(item.SampleType ?? ''),
                                        value: String(item.TypeID ?? ''),
                                    }))}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="YPLevel"
                                label="样品等级"
                                rules={[{required: true, message: '请选样品等级'}]}
                            >
                                <Select
                                    allowClear
                                    placeholder="请选择"
                                    options={[
                                        {label: '常规款', value: 1},
                                        {label: '精品款', value: 2},
                                    ]}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="WorkPlace"
                                label="生产基地"
                                rules={[{required: true, message: '请选样基地'}]}
                            >
                                <Select
                                    allowClear
                                    placeholder="请选择"
                                    options={WORK_PLACES.map((item) => ({label: item, value: item}))}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="ProductType"
                                label="产品类型"
                                rules={[{required: true, message: '请选样产品类型'}]}
                            >
                                <Select
                                    allowClear
                                    showSearch
                                    placeholder="请选择"
                                    options={productTypeOptions}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item name="OrderCode" label="订单号">
                                <Input allowClear placeholder="请输入订单号"/>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="EndDate"
                                label="样品交期"
                                rules={[{required: true, message: '请选择日期'}]}
                            >
                                <DatePicker style={{width: '100%'}}/>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item
                                name="Ywy"
                                label="业务员"
                                rules={[{required: true, message: '请输入姓名'}]}
                            >
                                <Input allowClear placeholder="请输入姓名" onBlur={() => void resolveYwyNo()}/>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item name="YwyNo" hidden>
                                <Input/>
                            </Form.Item>
                            <Form.Item name="DyUser" label="打样师">
                                <Select
                                    allowClear
                                    showSearch
                                    placeholder="请选择"
                                    options={employees.map((item) => ({label: item.Employee, value: item.Employee}))}
                                />
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item name="Customer" label="客户代号">
                                <Input allowClear placeholder="客户代号"/>
                            </Form.Item>
                        </Col>
                    </Row>

                    <Form.Item label="样品图片">
                        <Upload
                            name="file"
                            action={UPLOAD_URL}
                            headers={{token: getToken() ?? ''}}
                            accept="image/*"
                            listType="picture-card"
                            maxCount={1}
                            showUploadList={false}
                            onChange={(info) => {
                                if (info.file.status !== 'done') return;
                                const response = info.file.response as { code?: number; data?: string } | undefined;
                                if (response?.code === 0) {
                                    form.setFieldValue('Image', response.data);
                                    setImageUrl(response.data ?? '');
                                } else {
                                    void message.error('图片上传失败');
                                }
                            }}
                        >
                            {imageUrl
                                ? <img src={imageUrl} alt="样品图" style={{width: '100%'}}/>
                                : (
                                    <div>
                                        <PlusOutlined/>
                                        <div style={{marginTop: 4, fontSize: 12}}>上传</div>
                                    </div>
                                )}
                        </Upload>
                    </Form.Item>

                    <Form.Item name="CustomerMemo" label="客户要求">
                        <Input.TextArea rows={2} placeholder="客户要求"/>
                    </Form.Item>
                    <Form.Item name="DyeMemo" label="染色要求">
                        <Input.TextArea rows={2} placeholder="染色要求"/>
                    </Form.Item>

                    <Form.Item label="样衣[颜色/尺码/数量]" required>
                        {dataReady && (
                            <Form.Item name="ColorSize" noStyle>
                                <ColorSizeMatrix/>
                            </Form.Item>
                        )}
                    </Form.Item>

                    <Form.Item name="Memo" label="打样备注">
                        <Input.TextArea rows={2} placeholder="备注是重要内容信息，研发部必须重视"/>
                    </Form.Item>

                    <Form.Item label="缝制辅料">
                        {dataReady && (
                            <Form.Item name="SewItems" noStyle>
                                <SewItemsTable/>
                            </Form.Item>
                        )}
                    </Form.Item>

                    <Form.Item name="SewMemo" label="缝制工艺要求">
                        <Input.TextArea rows={2} placeholder="缝制工艺要求"/>
                    </Form.Item>

                    <Form.Item label="上传打样单附件">
                        <div style={{color: '#cf1322', fontSize: 12, marginBottom: 6}}>
                            友情提示：除打色筒布，颜色样，面料样，测试样不需要上传附件外，其余样品类别必须上传附件，保证打样单完整性记录。
                        </div>
                        <Space>
                            <Upload
                                name="file"
                                action={UPLOAD_URL}
                                headers={{token: getToken() ?? ''}}
                                accept=".xls,.xlsx,.docx,.pdf,.rar,.zip"
                                maxCount={1}
                                showUploadList={false}
                                onChange={(info) => {
                                    form.setFieldValue('ExtendFileName', info.file.name);
                                    if (info.file.status === 'done') {
                                        const response = info.file.response as {
                                            code?: number;
                                            data?: string
                                        } | undefined;
                                        if (response?.code === 0) {
                                            form.setFieldValue('ExtendFile', response.data);
                                            setAttachmentName(info.file.name);
                                        } else {
                                            void message.error('附件上传失败');
                                        }
                                    }
                                }}
                            >
                                <Button icon={<UploadOutlined/>}>点击上传</Button>
                            </Upload>
                            {attachmentName ? <span style={{color: '#4b5563'}}>{attachmentName}</span> : null}
                        </Space>
                    </Form.Item>

                    <Form.Item name="Image" hidden>
                        <Input/>
                    </Form.Item>
                    <Form.Item name="ExtendFile" hidden>
                        <Input/>
                    </Form.Item>
                    <Form.Item name="ExtendFileName" hidden>
                        <Input/>
                    </Form.Item>
                </Form>
            </Spin>
        </Modal>
    );
};
