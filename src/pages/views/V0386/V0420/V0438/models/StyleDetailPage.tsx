import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
    App,
    Button,
    Card,
    Empty,
    Form,
    Input,
    InputNumber,
    Select,
    Spin,
    Tabs,
    Tag,
    Upload,
} from 'antd';
import type {UploadFile} from 'antd';
import {PlusOutlined, SearchOutlined} from '@ant-design/icons';
import {
    DEFDOC_COLOR,
    DEFDOC_SIZE,
    defdocApi,
    employeeApi,
    getToken,
    resourceUrl,
    styleApi,
    UPLOAD_URL,
    type NCDefdoc,
    type Style,
    type StyleExtendFile,
    type StyleInfo,
} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import type {EditableTableApi} from '@/components/editable-table';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {EmployeeQuickSelect} from '@/components/quick-select';
import {usePageI18n} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {resolveViewPath} from '@/pages/registry';
import type {ViewPageProps} from '@/pages/types';
import {useAuth} from '@/store/auth-context';
import {usePermission} from '@/store/permission-context';
import {usePageTitle} from '@/store/tab-title-context';
import {useTabs} from '@/store/tabs';
import {toNumberOrNull, toStringOrEmpty} from '@/utils';
import {useStyleDetailCommands} from '../command';
import {createStyleDetailBridge, type StyleDetailBridgeContext} from '../detailBridge';
import type {StyleDetailCommandContext} from '../command';
import {
    nextRowKey,
    PLMStyleEditPowerID,
    SIZE_DICT_EDITOR,
    STYLE_SEASONS,
    STYLE_TYPES,
    stripColorSizeRow,
    toColorSizeRow,
    toStyleFormValues,
    type ColorSizeRow,
    type StyleFormValues,
    type StyleViewParams,
} from '../types';
import {ColorSizeTable} from './ColorSizeTable';
import {DefdocPickerModal, NCDefdocPickerEditor} from '@/components/nc/defdocPickerModal';
import {CustomerPickerModal} from './CustomerPickerModal';
import {StyleClassPickerModal} from './StyleClassPickerModal';

/**
 * 款式详情（旧站 `#/bangliPLM/styleLibrary/styledetail/:StyleID/:type`）。
 *
 * 一个组件覆盖三种形态：
 * - `look`：只读展示（NC 编码 / 业务组 / 创建修改信息只在只读态出现，同旧站）；
 * - `edit`：打开即编辑；
 * - `add`：空白表单（创建款式），业务员默认当前登录人。
 *
 * 保存是整单提交：基本信息 + 图片 + 客户资料包 + 颜色 / 尺码一起走
 * `POST /plm/base/style/save`（StyleID 为空即新增，响应 data 是新 ID）。
 * 旧站的「复制」在这里 = 清掉 StyleID 与明细身份字段后进入编辑态，保存生成新款式。
 */

export type StyleDetailPageProps = ViewPageProps & {params: StyleViewParams};

/**
 * 分组标题栏：浅蓝底 + 加粗标题，与 V0387_V0427 报价详情同款。
 * 灰底会和只读单元格的 #fafafa 撞色，白底又没有分区感。
 */
const CARD_STYLES = {
    header: {background: '#e8f1fd', minHeight: 40},
    title: {fontSize: 14, fontWeight: 600, color: '#1d3b63'},
    body: {padding: 12},
};

export const StyleDetailPage: React.FC<StyleDetailPageProps> = ({view, trail, params}) => {
    const {message, modal} = App.useApp();
    const {t} = usePageI18n(view);
    const {openView} = useTabs();
    const {userInfo} = useAuth();
    const {hasButton} = usePermission();

    const styleID = toStringOrEmpty(params.styleID);
    const baseView = useMemo(() => resolveViewPath(view) ?? view, [view]);
    /** 创建 / 编辑 / 复制 / 保存都归「款式编辑」这一个按钮权限管 */
    const canEdit = hasButton(PLMStyleEditPowerID);

    const [form] = Form.useForm<StyleFormValues>();
    const [detail, setDetail] = useState<Style | null>(null);
    /** 带 styleID 的详情页首屏就在加载；ready() 用它挡住「字段还没铺开」时的观察 */
    const [loading, setLoading] = useState(Boolean(styleID));
    const [saving, setSaving] = useState(false);
    const [editingState, setEditingState] = useState(params.type !== 'look');
    /**
     * 权限没加载完 `hasButton` 一律 false，详情页先按只读渲染，权限到位后有权用户自动放开。
     * 点卡片「编辑」时权限早已加载完，不会闪只读；从 sessionStorage 恢复的编辑页签
     * 则先只读，避免无编辑权的人先改本地字段 / 触发上传。
     */
    const editing = editingState && canEdit;
    /** 复制中：StyleID 已被清空，但页签标题与「取消」按钮仍按已有记录处理 */
    const [copied, setCopied] = useState(false);

    const [colors, setColors] = useState<ColorSizeRow[]>([]);
    const [sizes, setSizes] = useState<ColorSizeRow[]>([]);
    /** 桥通过 ref 操作颜色 / 尺码表；行数据仍以页面 state 为准 */
    const colorTableRef = useRef<EditableTableApi<ColorSizeRow> | null>(null);
    const sizeTableRef = useRef<EditableTableApi<ColorSizeRow> | null>(null);
    const [image, setImage] = useState('');
    const [files, setFiles] = useState<StyleExtendFile[]>([]);
    const [activeTab, setActiveTab] = useState<'color' | 'size'>('color');

    const [colorDict, setColorDict] = useState<NCDefdoc[]>([]);
    const [sizeDict, setSizeDict] = useState<NCDefdoc[]>([]);

    const [classOpen, setClassOpen] = useState(false);
    const [customerOpen, setCustomerOpen] = useState(false);
    const [employeeOpen, setEmployeeOpen] = useState(false);
    const [archive, setArchive] = useState<{open: boolean; kind: 'color' | 'size'}>({open: false, kind: 'color'});

    const pushDetail = useCallback((data: Style | null) => {
        setDetail(data);
        setColors(((data?.Colors ?? []) as StyleInfo[]).map((row) => toColorSizeRow(row as Record<string, unknown>)));
        setSizes(((data?.Sizes ?? []) as StyleInfo[]).map((row) => toColorSizeRow(row as Record<string, unknown>)));
        setImage(toStringOrEmpty(data?.Image));
        setFiles((data?.ExtendFiles ?? []) as StyleExtendFile[]);
    }, []);

    const load = useCallback(async () => {
        if (!styleID) return;
        setLoading(true);
        try {
            const res = await styleApi.info({styleID});
            pushDetail(res.data ?? null);
        } catch (error) {
            pushDetail(null);
            void message.error(ErrorMessage(error, t('加载款式详情失败')));
        } finally {
            setLoading(false);
        }
    }, [message, pushDetail, styleID, t]);

    useEffect(() => {
        void load();
    }, [load]);

    /**
     * 详情是异步取的：Form 在 detail 有值之后才渲染，`initialValues` 只在挂载那一刻生效，
     * 而 `form` 实例是复用的 —— 重挂 key 也不会重新铺值（字段全空就是这个原因）。
     * 所以数据落地后必须显式写一次（包括保存 / 取消编辑后的回读）。
     */
    useEffect(() => {
        if (detail) form.setFieldsValue(toStyleFormValues(detail));
    }, [detail, form]);

    /** 颜色 / 尺码档案：只用于「编码↔名称」回填，取不到不阻塞详情 */
    useEffect(() => {
        void (async () => {
            try {
                const [color, size] = await Promise.all([
                    defdocApi.list(DEFDOC_COLOR),
                    defdocApi.list(DEFDOC_SIZE),
                ]);
                setColorDict(color.data ?? []);
                setSizeDict(size.data ?? []);
            } catch {
                setColorDict([]);
                setSizeDict([]);
            }
        })();
    }, []);

    const title = copied
        ? t('复制款式')
        : styleID
            ? (toStringOrEmpty(detail?.StyleCode) || t('款式详情'))
            : t('创建款式');
    usePageTitle(title);

    const initialValues = useMemo<StyleFormValues>(() => {
        if (detail) return toStyleFormValues(detail);
        return {
            ...toStyleFormValues(null),
            Measdoc: '件',
            Ywy: toStringOrEmpty(userInfo?.EmpName),
            YwyNo: toStringOrEmpty(userInfo?.EmpID),
        };
    }, [detail, userInfo?.EmpID, userInfo?.EmpName]);

    const back = useCallback(() => openView(baseView), [baseView, openView]);

    const startEdit = useCallback(() => setEditingState(true), []);

    const cancelEdit = useCallback(() => {
        if (styleID) {
            void load();
        } else {
            form.resetFields();
            setColors([]);
            setSizes([]);
            setImage('');
            setFiles([]);
        }
        setEditingState(false);
    }, [form, load, styleID]);

    /** 复制：清 StyleID 与明细身份字段，保存即生成新款式 */
    const copy = useCallback(() => {
        setDetail((prev) => (prev ? {...prev, StyleID: ''} : prev));
        setColors((prev) => prev.map((row) => ({...row, StyleID: '', StyleInfoID: ''})));
        setSizes((prev) => prev.map((row) => ({...row, StyleID: '', StyleInfoID: ''})));
        setCopied(true);
        setEditingState(true);
    }, []);

    const save = useCallback(async () => {
        let values: StyleFormValues;
        try {
            values = await form.validateFields();
        } catch {
            throw new Error(t('请先补全必填字段'));
        }
        const styleCode = toStringOrEmpty(values.StyleCode).trim();
        if (/[\u4e00-\u9fa5]/.test(styleCode)) throw new Error(t('款号不可以包含中文字符'));
        if (!toStringOrEmpty(values.Customer).trim()) throw new Error(t('客户简称不能为空'));

        const payload = {
            ...(detail ?? {}),
            ...values,
            StyleCode: styleCode,
            StyleType: styleCode.includes('AFS') ? 'OBM' : toStringOrEmpty(values.StyleType),
            CostPrice: toNumberOrNull(values.CostPrice) ?? 0,
            CustMinPrice: toNumberOrNull(values.CustMinPrice) ?? 0,
            Image: image,
            ExtendFiles: files,
            Colors: colors.map(stripColorSizeRow) as unknown as StyleInfo[],
            Sizes: sizes.map(stripColorSizeRow) as unknown as StyleInfo[],
            StyleID: copied ? '' : toStringOrEmpty(detail?.StyleID),
        } as Style;

        setSaving(true);
        try {
            const res = await styleApi.save(payload);
            const newID = toStringOrEmpty(res.data);
            void message.success(t('保存成功'));
            setEditingState(false);
            setCopied(false);
            if (!payload.StyleID && newID) {
                // 新建 / 复制：切到新记录的详情页签（当前页签留作用户回看）
                openView(`${baseView}_${newID}`, {styleID: newID, type: 'look'}, {title: styleCode});
            } else {
                await load();
            }
        } finally {
            setSaving(false);
        }
    }, [baseView, colors, copied, detail, files, form, image, load, message, openView, sizes, t]);

    /** 业务员失焦：按姓名反查工号（旧站 blurEmployee） */
    const resolveEmployee = useCallback(async (name: string) => {
        const text = name.trim();
        if (!text) return;
        try {
            const res = await employeeApi.list({isWork: 1, isAll: 1, employee: text});
            const first = (res.data ?? [])[0];
            if (first?.EmployeeNo) {
                form.setFieldsValue({YwyNo: toStringOrEmpty(first.EmployeeNo)});
            } else {
                form.setFieldsValue({YwyNo: ''});
                void message.error(t('姓名错误或者不存在'));
            }
        } catch (error) {
            void message.error(ErrorMessage(error, t('员工查询失败')));
        }
    }, [form, message, t]);

    const addRows = useCallback((target: 'color' | 'size', rows: NCDefdoc[]) => {
        const list = target === 'color' ? colors : sizes;
        const existing = new Set(list.map((row) => toStringOrEmpty(row.Code)));
        const add: ColorSizeRow[] = rows
            .filter((row) => !existing.has(toStringOrEmpty(row.code)))
            .map((row) => ({
                __key: nextRowKey(),
                Code: toStringOrEmpty(row.code),
                CodeID: toStringOrEmpty(row.pk_defdoc),
                Name: toStringOrEmpty(row.name),
                Enable: true,
                StyleID: '',
                StyleInfoID: '',
                // 从档案选中的行：NC 名称 / ID 一律回填该档案的名称与主键（颜色、尺码同规则）
                NCID: toStringOrEmpty(row.pk_defdoc),
                NCName: toStringOrEmpty(row.name),
            }));
        if (target === 'color') setColors([...colors, ...add]);
        else setSizes([...sizes, ...add]);
    }, [colors, sizes]);

    const appendBlank = useCallback((target: 'color' | 'size') => {
        const blank: ColorSizeRow = {
            __key: nextRowKey(),
            Code: '',
            CodeID: '',
            Name: '',
            Enable: true,
            StyleID: '',
            StyleInfoID: '',
            NCID: '',
            NCName: '',
        };
        if (target === 'color') setColors([...colors, blank]);
        else setSizes([...sizes, blank]);
    }, [colors, sizes]);

    const downloadFile = useCallback((fileID: string, fileName?: string) => {
        const link = document.createElement('a');
        link.href = resourceUrl(fileID);
        link.download = fileName ?? '';
        link.target = '_blank';
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }, []);

    const uploadFiles: UploadFile[] = useMemo(
        () => files.map((file, index) => ({
            uid: toStringOrEmpty(file.FileID) || `file-${index}`,
            name: toStringOrEmpty(file.FileName),
            status: 'done',
        })),
        [files],
    );

    const commandContext = useMemo<StyleDetailCommandContext>(() => ({
        message,
        modal,
        tableRef: {current: null},
        editing,
        saving,
        hasStyleID: Boolean(styleID) || copied,
        back,
        startEdit,
        cancelEdit,
        save,
        copy,
    }), [back, cancelEdit, copy, copied, editing, message, modal, save, saving, startEdit, styleID]);

    const commands = useStyleDetailCommands(commandContext);
    /**
     * 屏幕上真正渲染出来的命令：CommandBar 会按 `menuCode` 判权限，
     * 桥的动作表（含 editSave 的审批与回执）必须同口径，否则无权用户能被 agent 绕过按钮保存。
     */
    const visibleCommands = useMemo(
        () => commands.filter((item) => !item.menuCode || hasButton(item.menuCode)),
        [commands, hasButton],
    );
    const readTables = useCallback(() => ({
        colors: colorTableRef.current,
        sizes: sizeTableRef.current,
    }), []);

    const bridgeContext = useMemo<StyleDetailBridgeContext>(() => ({
        view,
        detail,
        loading,
        editing,
        saving,
        commands: visibleCommands,
        colors,
        sizes,
        colorDict,
        sizeDict,
        readTables,
        activeTab,
        setActiveTab,
        readValues: () => form.getFieldsValue(true) as StyleFormValues,
        setField: (patch: Partial<StyleFormValues>) => form.setFieldsValue(patch),
        startEdit,
        save,
        back,
    }), [activeTab, back, colorDict, colors, detail, editing, form, loading, readTables, save, saving,
        sizeDict, sizes, startEdit, view, visibleCommands]);
    const bridge = useMemo(() => createStyleDetailBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    const breadcrumb = useMemo(
        () => [...(trail ?? []), {view, name: title}],
        [title, trail, view],
    );

    const imageBox = (
        <div className="v0438-detail-image">
            {image
                ? <img src={resourceUrl(image)} alt={t('款式图')}/>
                : <span>{editing ? t('点击上传图片') : t('暂无图片')}</span>}
        </div>
    );

    const body = loading && !detail
        ? <Spin style={{display: 'block', marginTop: 48}}/>
        : (
            <div className="v0438-detail-scroll">
                <Card size="small" title={t('款式基本信息')} styles={CARD_STYLES} style={{marginBottom: 12}}>
                    <div className="v0438-detail-head">
                        {editing
                            ? (
                                <Upload
                                    name="file"
                                    action={UPLOAD_URL}
                                    headers={{token: getToken() ?? ''}}
                                    accept="image/jpg,image/jpeg,image/png"
                                    showUploadList={false}
                                    beforeUpload={(file) => {
                                        if (!/^image\/(jpe?g|png)$/i.test(file.type)) {
                                            void message.error(t('只支持 jpg / jpeg / png 图片'));
                                            return Upload.LIST_IGNORE;
                                        }
                                        return true;
                                    }}
                                    onChange={(info) => {
                                        if (info.file.status !== 'done') return;
                                        const response = info.file.response as {code?: number; data?: string; errmsg?: string} | undefined;
                                        if (response?.code !== 0 || !response.data) {
                                            void message.error(response?.errmsg || t('图片上传失败'));
                                            return;
                                        }
                                        setImage(response.data);
                                    }}
                                >
                                    <div style={{cursor: 'pointer'}}>{imageBox}</div>
                                </Upload>
                            )
                            : imageBox}
                        <div style={{flex: 1, minWidth: 0}}>
                            {!editing && (detail?.Customer || detail?.StyleType || detail?.StyleTag)
                                ? (
                                    <div style={{marginBottom: 8, display: 'flex', gap: 8, flexWrap: 'wrap'}}>
                                        {detail?.Customer
                                            ? <Tag color="success" disabled={false}>{detail.Customer}</Tag>
                                            : null}
                                        {detail?.StyleType
                                            ? <Tag color="error" disabled={false}>{detail.StyleType}</Tag>
                                            : null}
                                        {detail?.StyleTag
                                            ? <Tag color="warning" disabled={false}>{detail.StyleTag}</Tag>
                                            : null}
                                    </div>
                                )
                                : null}
                            <Form
                                className="v0438-detail-form"
                                form={form}
                                layout="horizontal"
                                labelCol={{flex: '0 0 auto'}}
                                labelWrap
                                disabled={!editing}
                                requiredMark={false}
                                initialValues={initialValues}
                            >
                                <div className="v0438-field-flow">
                                    {!editing && styleID
                                        ? (
                                            <>
                                                <Form.Item label={t('NC编码')}>
                                                    <span>{toStringOrEmpty(detail?.MaterialCode)}</span>
                                                </Form.Item>
                                            </>
                                        )
                                        : null}
                                    <>
                                        <Form.Item
                                            name="StyleCode"
                                            label={t('款号')}
                                            rules={[{required: true, message: t('请输入款号')}]}
                                        >
                                            <Input placeholder={t('款号')} allowClear/>
                                        </Form.Item>
                                    </>
                                    <>
                                        <Form.Item name="StyleName" label={t('款式名称')}>
                                            <Input placeholder={t('款式名称')} allowClear/>
                                        </Form.Item>
                                    </>
                                    <>
                                        <Form.Item
                                            name="MaterialClassName"
                                            label={t('款式分类')}
                                            // 分类主键随名称一起由树弹窗写入：注册成隐藏字段才会进 validateFields 的返回值
                                        >
                                            <Input
                                                readOnly
                                                placeholder={t('请选择款式分类')}
                                                suffix={
                                                    <SearchOutlined
                                                        style={{cursor: editing ? 'pointer' : 'not-allowed', color: 'rgba(0,0,0,0.45)'}}
                                                        onClick={() => {
                                                            if (editing) setClassOpen(true);
                                                        }}
                                                    />
                                                }
                                            />
                                        </Form.Item>
                                        <Form.Item name="MaterialClass" hidden><Input/></Form.Item>
                                    </>
                                    <>
                                        <Form.Item
                                            name="Customer"
                                            label={t('客户简称')}
                                            rules={[{required: true, message: t('请选择客户')}]}
                                        >
                                            {/* 文本框带框内放大镜：可直接输入，也可点放大镜查 NC 客户档案 */}
                                            <Input
                                                allowClear
                                                placeholder={t('请输入客户简称')}
                                                style={{width: 240}}
                                                suffix={
                                                    <SearchOutlined
                                                        style={{
                                                            cursor: editing ? 'pointer' : 'not-allowed',
                                                            color: 'rgba(0,0,0,0.45)',
                                                        }}
                                                        onClick={() => {
                                                            if (editing) setCustomerOpen(true);
                                                        }}
                                                    />
                                                }
                                            />
                                        </Form.Item>
                                    </>
                                    <>
                                        <Form.Item name="StyleType" label={t('产品类型')}>
                                            <Select
                                                allowClear
                                                placeholder={t('请选择')}
                                                options={STYLE_TYPES.map((value) => ({value, label: value}))}
                                            />
                                        </Form.Item>
                                    </>
                                    <>
                                        <Form.Item name="StyleTag" label={t('季节')}>
                                            <Select
                                                allowClear
                                                placeholder={t('请选择')}
                                                options={STYLE_SEASONS.map((value) => ({value, label: t(value)}))}
                                            />
                                        </Form.Item>
                                    </>
                                    <>
                                        <Form.Item name="Measdoc" label={t('计量单位')}>
                                            <Input placeholder={t('计量单位')} allowClear/>
                                        </Form.Item>
                                    </>
                                    <>
                                        <Form.Item name="Ywy" label={t('业务员')}>
                                            {/* 与「客户简称」同款：框内放大镜查员工，失焦按姓名反查工号 */}
                                            <Input
                                                allowClear
                                                placeholder={t('业务员')}
                                                style={{width: 240}}
                                                onBlur={(event) => void resolveEmployee(event.target.value)}
                                                suffix={
                                                    <SearchOutlined
                                                        style={{
                                                            cursor: editing ? 'pointer' : 'not-allowed',
                                                            color: 'rgba(0,0,0,0.45)',
                                                        }}
                                                        onClick={() => {
                                                            if (editing) setEmployeeOpen(true);
                                                        }}
                                                    />
                                                }
                                            />
                                        </Form.Item>
                                        <Form.Item name="YwyNo" hidden><Input/></Form.Item>
                                    </>
                                    {!editing && styleID
                                        ? (
                                            <>
                                                <Form.Item label={t('业务组')}>
                                                    <span>{toStringOrEmpty(detail?.Department)}</span>
                                                </Form.Item>
                                            </>
                                        )
                                        : null}
                                    <>
                                        <Form.Item name="CostPrice" label={t('参考成本')}>
                                            <InputNumber
                                                style={{width: 180}}
                                                prefix="￥"
                                                min={0}
                                                precision={2}
                                                placeholder={t('参考成本')}
                                            />
                                        </Form.Item>
                                    </>
                                    <>
                                        <Form.Item name="CustMinPrice" label={t('客户底价')}>
                                            <InputNumber
                                                style={{width: 180}}
                                                prefix="￥"
                                                min={0}
                                                precision={2}
                                                placeholder={t('客户底价')}
                                            />
                                        </Form.Item>
                                    </>
                                    {!editing && styleID
                                        ? (
                                            <>
                                                <>
                                                    <Form.Item label={t('创建人')}>
                                                        <span>{toStringOrEmpty(detail?.CreateUser)}</span>
                                                    </Form.Item>
                                                </>
                                                <>
                                                    <Form.Item label={t('创建时间')}>
                                                        <span>{toStringOrEmpty(detail?.CreateTime)}</span>
                                                    </Form.Item>
                                                </>
                                                <>
                                                    <Form.Item label={t('修改人')}>
                                                        <span>{toStringOrEmpty(detail?.UpdateUser)}</span>
                                                    </Form.Item>
                                                </>
                                                <>
                                                    <Form.Item label={t('修改时间')}>
                                                        <span>{toStringOrEmpty(detail?.UpdateTime)}</span>
                                                    </Form.Item>
                                                </>
                                            </>
                                        )
                                        : null}
                                </div>
                            </Form>
                        </div>
                    </div>
                </Card>

                <Card
                    size="small"
                    title={t('客户资料包')}
                    styles={CARD_STYLES}
                    style={{marginBottom: 12}}
                    extra={editing
                        ? (
                            <Upload
                                action={UPLOAD_URL}
                                headers={{token: getToken() ?? ''}}
                                multiple
                                showUploadList={false}
                                onChange={(info) => {
                                    if (info.file.status !== 'done') return;
                                    const response = info.file.response as {code?: number; data?: string; errmsg?: string} | undefined;
                                    if (response?.code !== 0 || !response.data) {
                                        void message.error(response?.errmsg || t('文件上传失败'));
                                        return;
                                    }
                                    setFiles((prev) => [...prev, {
                                        FileID: response.data,
                                        FileName: info.file.name,
                                        StyleInfoID: '',
                                    }]);
                                }}
                            >
                                <Button size="small" icon={<PlusOutlined/>}>{t('点击上传')}</Button>
                            </Upload>
                        )
                        : null}
                >
                    <Upload
                        fileList={uploadFiles}
                        showUploadList={{showRemoveIcon: editing, showDownloadIcon: false}}
                        onRemove={(file) => {
                            setFiles((prev) => prev.filter((item) => toStringOrEmpty(item.FileID) !== String(file.uid)));
                            return true;
                        }}
                        onPreview={(file) => downloadFile(String(file.uid), file.name)}
                    >
                        {files.length === 0 ? <span style={{color: 'rgba(0,0,0,0.45)'}}>{t('未上传客户资料')}</span> : null}
                    </Upload>
                </Card>

                <Card
                    size="small"
                    title={t('颜色 / 尺码')}
                    styles={{...CARD_STYLES, body: {padding: '0 12px 12px'}}}
                >
                    <Tabs
                        activeKey={activeTab}
                        onChange={(key) => setActiveTab(key as 'color' | 'size')}
                        tabBarExtraContent={editing
                            ? (
                                <div style={{display: 'flex', gap: 8}}>
                                    <Button size="small" icon={<PlusOutlined/>} onClick={() => appendBlank(activeTab)}>
                                        {t('增加行')}
                                    </Button>
                                    <Button
                                        size="small"
                                        onClick={() => setArchive({open: true, kind: activeTab})}
                                    >
                                        {t('从档案选择')}
                                    </Button>
                                </div>
                            )
                            : null}
                        items={[
                            {
                                key: 'color',
                                label: `${t('颜色')}（${colors.length}）`,
                                children: (
                                    <ColorSizeTable
                                        ref={colorTableRef}
                                        kind="color"
                                        value={colors}
                                        onChange={setColors}
                                        editable={editing}
                                        dictionary={colorDict}
                                    />
                                ),
                            },
                            {
                                key: 'size',
                                label: `${t('尺码')}（${sizes.length}）`,
                                children: (
                                    <ColorSizeTable
                                        ref={sizeTableRef}
                                        kind="size"
                                        value={sizes}
                                        onChange={setSizes}
                                        editable={editing}
                                        dictionary={sizeDict}
                                    />
                                ),
                            },
                        ]}
                    />
                    {colors.length === 0 && sizes.length === 0 && editing
                        ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('还没有颜色 / 尺码，可用上方按钮增加')}/>
                        : null}
                </Card>
            </div>
        );

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={breadcrumb}/>
            <CommandBar view={view} items={visibleCommands}/>
            {body}
            <StyleClassPickerModal
                open={classOpen}
                onCancel={() => setClassOpen(false)}
                onSelect={(node) => {
                    form.setFieldsValue({
                        MaterialClassName: toStringOrEmpty(node.Name),
                        MaterialClass: toStringOrEmpty(node.ID),
                    });
                    setClassOpen(false);
                }}
            />
            <CustomerPickerModal
                open={customerOpen}
                onCancel={() => setCustomerOpen(false)}
                onSelect={(customer) => {
                    form.setFieldsValue({Customer: toStringOrEmpty(customer.shortname)});
                    setCustomerOpen(false);
                }}
            />
            <EmployeeQuickSelect
                open={employeeOpen}
                loadData={async () => (await employeeApi.list({isWork: 1, isAll: 1})).data ?? []}
                onSelect={(employee) => {
                    form.setFieldsValue({
                        Ywy: toStringOrEmpty(employee.Employee),
                        YwyNo: toStringOrEmpty(employee.EmployeeNo),
                    });
                    setEmployeeOpen(false);
                }}
                onCancel={() => setEmployeeOpen(false)}
            />
            {/* 颜色表的 NC 颜色列：公共档案编辑器，常驻即可（点格子放大镜打开单选弹窗） */}
            <NCDefdocPickerEditor kind="color" nameField="NCName" idField="NCID"/>
            {/* 尺码表编码列：选中尺码档案后回填 Code / Name / CodeID */}
            <NCDefdocPickerEditor
                editorKey={SIZE_DICT_EDITOR}
                kind="size"
                title={t('尺码档案')}
                codeField="Code"
                nameField="Name"
                idField="CodeID"
            />
            <DefdocPickerModal
                open={archive.open}
                kind={archive.kind}
                onCancel={() => setArchive({open: false, kind: archive.kind})}
                onOk={(rows) => {
                    addRows(archive.kind, rows);
                    setArchive({open: false, kind: archive.kind});
                }}
            />
        </div>
    );
};
