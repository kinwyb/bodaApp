import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Col, DatePicker, Form, Input, Modal, Row, Select, Space, Spin, Upload,} from 'antd';
import {PlusOutlined, UploadOutlined} from '@ant-design/icons';
import type {Dayjs} from 'dayjs';
import type {DyOrderSavePayload} from '@/api';
import {dyOrderApi, UPLOAD_URL} from '@/api';
import {ErrorMessage, getToken} from '@/api/request';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {useAuth} from '@/store/auth-context';
import {fetchEmployeesByRole, findEmployeeNoByName} from '@/services/employee';
import type {EmployeeOption} from '@/services/employee';
import {now, toDateString, toDayjs} from '@/utils';
import {WORK_PLACES} from '../../constants';
import type {FormMode} from '../../types';
import {ColorSizeMatrix, type ColorSizeMatrixApi} from './ColorSizeMatrix';
import {SewItemsTable, type SewItemsTableApi} from './SewItemsTable';
import {type DyOrderFormValues, validateDyOrderForm} from './dyOrderEditValidation';
import {
    createDyOrderEditBridge,
    DY_ORDER_GRID_FIELDS,
    DY_ORDER_STACK_FIELDS,
    type DyOrderEditBridgeContext,
    type DyOrderFormField,
    type DyOrderOptionPair,
    type DyOrderOptionSource,
} from './dyOrderEditBridge';
import type {DyOrderInfo, DyOrderList} from "@/api/schemas/plm/dyOrder.ts";
import {usePageI18n} from '@/i18n/context';


type Props = {
    /** 本页签的完整 View：弹窗桥按它索引（列表与详情共用这一个弹窗组件） */
    view: string;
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
 *
 * **字段由 `dyOrderEditBridge.ts` 的字段表驱动**（栅格区一行三列、整行块按表顺序）：
 * 界面上少一个字段，agent 那儿也少一条 —— 桥与 JSX 读的是同一份目录。
 * 上传块与两张明细的控制逻辑仍在这里（它们不是「一个值」的字段）。
 */
export const DyOrderEdit: React.FC<Props> = ({
                                                 view,
                                                 open,
                                                 mode,
                                                 row,
                                                 simpleTypes = [],
                                                 productTypes = [],
                                                 onCancel,
                                                 onSaved,
                                             }) => {
    const {message} = App.useApp();
    const {t} = usePageI18n();
    const {userInfo} = useAuth();
    const [form] = Form.useForm<Record<string, unknown>>();
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [employees, setEmployees] = useState<EmployeeOption[]>([]);
    const [attachmentName, setAttachmentName] = useState('');
    const [imageUrl, setImageUrl] = useState('');
    /** 详情加载失败的原因：界面只有一句 toast，桥要把它交给 agent */
    const [loadError, setLoadError] = useState('');

    /** 两张明细的命令式 API：桥的写入必须落到控件的内部 state 上 */
    const colorSizeRef = useRef<ColorSizeMatrixApi | null>(null);
    const sewItemsRef = useRef<SewItemsTableApi | null>(null);

    /**
     * 明细数据是否已经就位。
     *
     * 颜色矩阵和缝制辅料表都是「挂载时读一次 Form 的值，之后不再听回传」，
     * 所以必须等 `setFieldsValue` 之后再挂载它们 —— 否则编辑模式下先挂出一个空表，
     * 后面数据到了也不会再更新。
     */
    const [dataReady, setDataReady] = useState(false);

    /** 打样师候选：岗位过滤在服务层做，这里只管拿 */
    useEffect(() => {
        if (!open) return;
        (async () => {
            try {
                setEmployees(await fetchEmployeesByRole('D'));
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
        setLoadError('');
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
                    /*
                     * 下拉的 value 是字符串（'1' / '2'）：接口给的是数字，
                     * 直接塞数字会匹配不到 option（Select 按全等比对），显示成空白。
                     */
                    YPLevel: detail.YPLevel === null || detail.YPLevel === undefined
                        || String(detail.YPLevel).trim() === ''
                        ? undefined
                        : String(detail.YPLevel),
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
                const reason = ErrorMessage(error, t('加载打样单失败'));
                // 桥要据此回答 agent「为什么字段是空的」，不能只有一个 toast
                setLoadError(reason);
                void message.error(reason);
            } finally {
                setLoading(false);
                // 拉不到数据也要放行：否则弹窗里永远是空的，连手工补录都做不到
                setDataReady(true);
            }
        })();
    }, [open, mode, row, form, message, t]);

    /** 业务员失焦时用工号回填：姓名是自由输入，后端只认工号 */
    const resolveYwyNo = useCallback(async () => {
        const name = String(form.getFieldValue('Ywy') ?? '').trim();
        if (!name) return;
        try {
            const employeeNo = await findEmployeeNoByName(name);
            if (employeeNo) form.setFieldValue('YwyNo', employeeNo);
            else void message.error(t("姓名错误或员工不存在"));
        } catch {
            void message.error(t("姓名错误或员工不存在"));
        }
    }, [form, message, t]);

    const productTypeOptions = useMemo<DyOrderOptionPair[]>(
        () => productTypes.filter(Boolean).map((item) => ({label: item, value: item})),
        [productTypes],
    );

    /**
     * 下拉候选：桥与界面读同一个来源。
     *
     * 值一律字符串化：Select 按全等比对 value，样品等级的 1 与 '1' 是两种东西。
     */
    const optionsOf = useCallback((source: DyOrderOptionSource): DyOrderOptionPair[] => {
        if (source === 'simpleTypes') {
            return simpleTypes
                .map((item) => ({
                    label: String(item.SampleType ?? ''),
                    value: String(item.TypeID ?? ''),
                }))
                .filter((pair) => pair.value !== '');
        }
        if (source === 'productTypes') return productTypeOptions;
        if (source === 'dyUsers') return employees.map((item) => ({label: item.employee, value: item.employee}));
        if (source === 'workPlaces') return WORK_PLACES.map((item) => ({label: t(item), value: item}));
        return [
            {label: t("常规款"), value: '1'},
            {label: t("精品款"), value: '2'},
        ];
    }, [simpleTypes, productTypeOptions, employees, t]);

    /**
     * 字段此刻为什么改不了（null = 可以改）。
     *
     * **锁只写在这里一处**：界面上的 `disabled` 与桥共用它。桥再推一遍必然与界面漂移。
     */
    const fieldLock = useCallback((_fieldId: string): string | null => {
        if (saving) return '正在保存：等这次保存结束';
        if (!dataReady) return '单据数据还在加载：等它回来再改（那之后字段会整体重铺）';
        return null;
    }, [saving, dataReady]);

    /** 明细与字段同一套判据：加载中 / 保存中都不能动 */
    const itemsLock = useCallback((): string | null => fieldLock('ColorSize'), [fieldLock]);

    /**
     * 保存。**`ok` 只在真的入库后才为 true**，失败时把原因交回给桥 ——
     * 界面上的失败只有 toast，agent 看不到弹窗。
     */
    const handleSave = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
        let values: DyOrderFormValues;
        try {
            values = await form.validateFields() as unknown as DyOrderFormValues;
        } catch (errorInfo) {
            // antd 的字段校验：把没过的字段名与原因列出来，agent 才知道改哪一个
            const failed = (errorInfo as { errorFields?: Array<{ name: (string | number)[]; errors: string[] }> })
                .errorFields ?? [];
            const detail = failed
                .slice(0, 6)
                .map((item) => `${String(item.name[0] ?? '')}：${item.errors[0] ?? '不合法'}`)
                .join('；');
            const reason = `表单必填项没通过${detail ? `：${detail}` : '（界面上已标红）'}`;
            return {ok: false, message: reason};
        }
        const error = validateDyOrderForm(values, userInfo);
        if (error) {
            void message.error(error);
            return {ok: false, message: error};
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
            void message.success(t("保存成功"));
            onSaved();
            return {
                ok: true,
                message: mode === 'edit'
                    ? `已保存（DyOrderID ${row?.DyOrderID ?? ''}），列表与详情会重新拉取`
                    : '已保存（新增），列表会重新拉取；新单据的主键由后端生成',
            };
        } catch (err) {
            const reason = ErrorMessage(err, t('保存失败'));
            void message.error(reason);
            return {ok: false, message: `保存失败：${reason}`};
        } finally {
            setSaving(false);
        }
    }, [form, userInfo, message, mode, row, onSaved, t]);

    /**
     * 交给弹窗桥的状态与能力：字段表、动作表、提交语义都在 `dyOrderEditBridge.ts`。
     *
     * 传取值函数而不是对象本身 —— 桥在 snapshot / 命令执行的那一刻才读，
     * 所以宿主不必跟着每次渲染重建。
     */
    const bridgeContext = useMemo<DyOrderEditBridgeContext>(() => ({
        title: t(TITLES[mode]),
        mode,
        recordId: mode === 'edit' ? (row?.DyOrderID ?? null) : null,
        form,
        isReady: () => dataReady,
        loadError: () => loadError,
        fieldLock,
        optionsOf,
        colorSize: () => colorSizeRef.current,
        sewItems: () => sewItemsRef.current,
        itemsLock,
        submit: async () => {
            const lock = fieldLock('ColorSize');
            if (lock) return {ok: false, message: lock};
            return await handleSave();
        },
        close: onCancel,
    }), [mode, row?.DyOrderID, form, dataReady, loadError, fieldLock, optionsOf, itemsLock, handleSave, onCancel, t]);
    const dialogBridge = useMemo(() => createDyOrderEditBridge(() => bridgeContext), [bridgeContext]);
    /*
     * 弹窗自己注册到界面桥：打开期间顶掉页面的工具栏动作、查询条件与列表数据，guide 也换成表单那份；
     * 关闭后自动让位 —— 覆盖规则由桥统一实现，见 ui-bridge/handler.ts 的 composeSnapshot。
     */
    useUIBridgeDialog(view, dialogBridge, open);

    /** 栅格区的一个控件：input / select / date（其余形态都排在整行块里） */
    const renderControl = (field: DyOrderFormField) => {
        if (field.control === 'select') {
            return (
                <Select
                    allowClear
                    showSearch={Boolean(field.showSearch)}
                    placeholder={t(field.placeholder ?? '请选择')}
                    options={field.optionSource ? optionsOf(field.optionSource) : []}
                />
            );
        }
        if (field.control === 'date') return <DatePicker style={{width: '100%'}}/>;
        return (
            <Input
                allowClear
                placeholder={field.placeholder ? t(field.placeholder) : undefined}
                // 业务员是自由输入 + 失焦查工号（与界面上的操作同一条路）
                onBlur={field.id === 'Ywy' ? () => void resolveYwyNo() : undefined}
            />
        );
    };

    /**
     * 整行块。
     *
     * 上传块与两张明细的控制逻辑留在这里：它们不是「一个值」的字段，桥那边只能标只读，
     * 真正的入口是上传控件与 `items.*` 命令。明细必须等 `dataReady` 再挂载 ——
     * 两张控件都是「挂载时读一次 Form 值、之后只出不进」。
     */
    const renderStackField = (field: DyOrderFormField) => {
        if (field.control === 'colorMatrix') {
            return (
                <Form.Item key={field.id} label={t(field.label)} required>
                    {dataReady && (
                        <Form.Item name={field.id} noStyle>
                            <ColorSizeMatrix ref={colorSizeRef}/>
                        </Form.Item>
                    )}
                </Form.Item>
            );
        }
        if (field.control === 'sewItems') {
            return (
                <Form.Item key={field.id} label={t(field.label)}>
                    {dataReady && (
                        <Form.Item name={field.id} noStyle>
                            <SewItemsTable ref={sewItemsRef}/>
                        </Form.Item>
                    )}
                </Form.Item>
            );
        }
        if (field.control === 'imageUpload') {
            return (
                <Form.Item key={field.id} label={t(field.label)}>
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
                                void message.error(t("图片上传失败"));
                            }
                        }}
                    >
                        {imageUrl
                            ? <img src={imageUrl} alt={t('样品图')} style={{width: '100%'}}/>
                            : (
                                <div>
                                    <PlusOutlined/>
                                    <div style={{marginTop: 4, fontSize: 12}}>{t("上传")}</div>
                                </div>
                            )}
                    </Upload>
                </Form.Item>
            );
        }
        if (field.control === 'fileUpload') {
            return (
                <Form.Item key={field.id} label={t(field.label)}>
                    <div style={{color: '#cf1322', fontSize: 12, marginBottom: 6}}>
                        {t("友情提示：除打色筒布，颜色样，面料样，测试样不需要上传附件外，其余样品类别必须上传附件，保证打样单完整性记录。")}</div>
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
                                        void message.error(t("附件上传失败"));
                                    }
                                }
                            }}
                        >
                            <Button icon={<UploadOutlined/>}>{t("点击上传")}</Button>
                        </Upload>
                        {attachmentName ? <span style={{color: '#4b5563'}}>{attachmentName}</span> : null}
                    </Space>
                </Form.Item>
            );
        }
        if (field.control === 'hidden') {
            // hidden 只是加个 CSS class，字段照常注册 —— form.getFieldsValue 才读得到它
            return (
                <Form.Item key={field.id} name={field.id} hidden>
                    <Input/>
                </Form.Item>
            );
        }
        return (
            <Form.Item key={field.id} name={field.id} label={t(field.label)}>
                <Input.TextArea
                    rows={field.rows ?? 2}
                    placeholder={field.placeholder ? t(field.placeholder) : undefined}
                />
            </Form.Item>
        );
    };

    return (
        <Modal
            open={open}
            title={t(TITLES[mode])}
            width={1080}
            destroyOnHidden
            mask={{
                closable: false,
            }}
            onCancel={onCancel}
            footer={(
                <Space>
                    <Button onClick={onCancel}>{t("取消")}</Button>
                    <Button type="primary" loading={saving} onClick={() => void handleSave()}>{t("保存")}</Button>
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
                    {/*
                     * 顶部三列栅格：字段表里带 span 的那些，一行三个。
                     * 顺序、label、必填与提示语都来自 `DY_ORDER_GRID_FIELDS`，JSX 不另写一份。
                     */}
                    <Row gutter={16}>
                        {DY_ORDER_GRID_FIELDS.map((field) => (
                            <Col span={field.span ?? 8} key={field.id}>
                                <Form.Item
                                    name={field.id}
                                    label={t(field.label)}
                                    rules={field.required
                                        ? [{
                                            required: true,
                                            message: field.requiredMessage
                                                ? t(field.requiredMessage)
                                                : t('请填写{label}', {vars: {label: t(field.label)}}),
                                        }]
                                        : undefined}
                                >
                                    {renderControl(field)}
                                </Form.Item>
                            </Col>
                        ))}
                    </Row>

                    {/* 整行块：图片 / 两段要求 / 颜色矩阵 / 备注 / 辅料 / 附件 / 隐藏字段，顺序同字段表 */}
                    {DY_ORDER_STACK_FIELDS.map((field) => renderStackField(field))}

                </Form>
            </Spin>
        </Modal>
    );
};
