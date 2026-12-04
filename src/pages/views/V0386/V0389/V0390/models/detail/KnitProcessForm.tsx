import React, {useCallback, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {App, Card, Col, Empty, Form, Input, InputNumber, Row, Select} from 'antd';
import {MACHINE_SIZES, MACHINE_TYPES, machinePinOf, ND_LIST, RATIO_OPTIONS, SP_PROCESS_LIST,} from '../../constants';
import type {KnitProcess, KnitProcessMaterial, KnitProcessSizeSpec} from '@/api';
import {knitProcessApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {isBlankExcept, toStringOrEmpty} from '@/utils';
import {API_BASE_URL} from '@/utils/runtime-config';
import {usePageI18n} from '@/i18n/context';
import type {KnitProcessFormApi, MaterialRow, SizeSpecRow} from '../../types';
import {MaterialTable, type MaterialTableApi} from './MaterialTable';
import {SizeSpecTable, type SizeSpecTableApi} from './SizeSpecTable';
import type {DetailRowBase} from './EditableDetailTable';
import {createMaterialRow, createSizeSpecRow} from './rows';
import {stripRowIdentity} from './rowIdentity';

type Props = {
    view: string;
    detail: KnitProcess;
    /** 命令条的「编辑」按钮控制：只读时表单与两张明细表都不给改 */
    editing: boolean;
    onSaved?: () => void;
};

const toSizeSpecRows = (rows: KnitProcessSizeSpec[] | null | undefined): SizeSpecRow[] =>
    (rows ?? []).map((row, index) => ({...createSizeSpecRow(`si${index}`), ...row}));

const toMaterialRows = (rows: KnitProcessMaterial[] | null | undefined): MaterialRow[] =>
    (rows ?? []).map((row, index) => ({...createMaterialRow(`mi${index}`), ...row}));

const hasContent = <TRow extends DetailRowBase>(row: TRow) =>
    !isBlankExcept(row, ['__key', SEQUENCE_FIELD]);

const stripKeys = <TRow extends DetailRowBase>(rows: TRow[]): Array<Omit<TRow, '__key'>> => rows
    .filter(hasContent)
    .map(({__key: _key, ...rest}) => rest as Omit<TRow, '__key'>);

/** 只在编辑态调用：末尾补一行可输入的空白行；只读态不补 */
const ensureTail = <TRow extends DetailRowBase>(rows: TRow[], blank: () => TRow): TRow[] => {
    if (rows.length === 0) return [blank()];
    return hasContent(rows[rows.length - 1]) ? [...rows, blank()] : rows;
};

/** 尾行只存在于界面上，但 key 必须全局唯一：从行数推导会在增删后复用旧 key */
const nextTailKey = (prefix: string, revision: number): string => {
    const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    return `${prefix}-tail-${revision}-${random}`;
};

/** 分组标题底色：整页白底太单调，给 Card 头一层浅灰 */
const CARD_STYLES = {header: {background: '#f5f5f5'}};
/** 序号列由明细表按行序重排，判空时要忽略它，否则自动序号会让空白行被当成真实数据 */
const SEQUENCE_FIELD = 'SortNo';

/** 旧站保存前做的数字收敛（字符串表单值 → 数字提交） */
function numericPayload(values: Record<string, unknown>): Record<string, unknown> {
    const next = {...values};
    (['Num', 'Dishu', 'MachineSize', 'MachinePin'] as const).forEach((key) => {
        if (next[key] !== undefined && next[key] !== '') next[key] = parseInt(String(next[key]), 10);
    });
    (['OffMachineTimeVal', 'OutMachineWeight', 'DebugProgramWeight'] as const).forEach((key) => {
        if (next[key] !== undefined && next[key] !== '') next[key] = Number(next[key]);
    });
    return next;
}

/**
 * 织造工艺详情表单。
 *
 * 三个区块照旧站 85ca 模块：基本信息 / 尺寸规格 / BOM / 织造参数；
 * 「复制工艺」用旧站同样的规则：按款号查工艺，复制时保留 Ident 类字段（款号、款名、
 * 部件、尺码、工艺名、ID）不覆盖，其余字段整段套用来源工艺。
 *
 * 表单初值走 `initialValues`：父级用 `key={processID:formVersion}` 保证数据到了才挂载、
 * 取消编辑时能整页重铺，
 * 避免首帧空值 + 后面 effect 灌值带来的闪烁与校验抖动。
 */
export const KnitProcessForm = React.forwardRef<KnitProcessFormApi, Props>(function KnitProcessForm(
    {view, detail, editing, onSaved},
    ref,
) {
    const {t} = usePageI18n(view);
    const {message} = App.useApp();
    const [form] = Form.useForm<Record<string, unknown>>();
    const sizeRef = useRef<SizeSpecTableApi | null>(null);
    const matRef = useRef<MaterialTableApi | null>(null);
    /** 编辑期删掉但还没保存的明细主键：保存时先调删除接口，再提交主单 */
    const deletedSizeSpecIDs = useRef(new Set<string>());
    const deletedMaterialIDs = useRef(new Set<string>());

    // state 里只存真实行；空白行是编辑态的辅助显示，交给下面的 useMemo 补
    const [sizeSpecs, setSizeSpecs] = useState<SizeSpecRow[]>(() => toSizeSpecRows(detail.SizeSpecs));
    const [materials, setMaterials] = useState<MaterialRow[]>(() => toMaterialRows(detail.Materials));

    /** 编辑态才在末尾补空白行，用户点它就能直接新增；只读态保持原样 */
    const sizeTailKey = useMemo(() => nextTailKey('s', sizeSpecs.length), [sizeSpecs.length]);
    const materialTailKey = useMemo(() => nextTailKey('m', materials.length), [materials.length]);
    const sizeRows = useMemo(
        () => (editing
            ? ensureTail(sizeSpecs, () => createSizeSpecRow(sizeTailKey))
            : sizeSpecs),
        [editing, sizeSpecs, sizeTailKey],
    );
    const materialRows = useMemo(
        () => (editing
            ? ensureTail(materials, () => createMaterialRow(materialTailKey))
            : materials),
        [editing, materials, materialTailKey],
    );

    /** 表格回传的行可能含空白尾行，存回 state 前剥掉，避免只读态留下空行 */
    const updateSizeSpecs = useCallback((rows: SizeSpecRow[]) => setSizeSpecs(rows.filter(hasContent)), []);
    const onSizeSpecDelete = useCallback(async (row: SizeSpecRow): Promise<boolean> => {
        const id = toStringOrEmpty(row.KnitProcessSizeSpecID);
        if (id) deletedSizeSpecIDs.current.add(id);
        return true;
    }, []);
    const updateMaterials = useCallback((rows: MaterialRow[]) => setMaterials(rows.filter(hasContent)), []);
    const onMaterialDelete = useCallback(async (row: MaterialRow): Promise<boolean> => {
        const id = toStringOrEmpty(row.KnitProcessMaterialID);
        if (id) deletedMaterialIDs.current.add(id);
        return true;
    }, []);

    /** 复制工艺：弹窗选中的工艺 ID 由页面传进来，身份字段保留当前单的 */
    const copyFrom = useCallback(async (sourceID: string) => {
        if (!sourceID) return;
        if (sourceID === detail.KnitProcessID) {
            void message.error(t('相同工艺不可复制'));
            return;
        }
        try {
            const source = await knitProcessApi.info(sourceID);
            const keep = [
                'DesignStyleKnitQuestID', 'DesignStyleID', 'DesignTypeName',
                'KnitProcessID', 'KnitProcessName', 'PartID', 'PartName',
                'ProductName', 'StyleCode', 'Size', 'KnitImage',
            ] as const;
            const current = form.getFieldsValue();
            const next: Record<string, unknown> = {...current};
            Object.entries(source).forEach(([key, value]) => {
                if (!(keep as readonly string[]).includes(key)) next[key] = value;
            });
            form.setFieldsValue(next);

            // 来源明细的主键不能跟着复制过来：否则删除 / 保存会作用到来源工艺
            const srcSizes = toSizeSpecRows(source.SizeSpecs).map(stripRowIdentity);
            const srcMats = toMaterialRows(source.Materials).map(stripRowIdentity);
            setSizeSpecs(srcSizes);
            setMaterials(srcMats);
            void message.success(t('复制成功'));
        } catch (error) {
            void message.error(ErrorMessage(error, t('复制失败')));
        }
    }, [detail.KnitProcessID, form, message, t]);

    const handleMachineSize = (value: number | string) => {
        form.setFieldValue('MachinePin', machinePinOf(value));
    };

    const save = useCallback(async () => {
        try {
            const values = await form.validateFields();
            const payload = {
                ...detail,
                ...numericPayload(values),
                Materials: stripKeys(matRef.current?.getRows() ?? []) as KnitProcessMaterial[],
                SizeSpecs: stripKeys(sizeRef.current?.getRows() ?? []) as KnitProcessSizeSpec[],
            };
            // 先删明细、再存主单：删除接口是独立调用，顺序反了会先把已删行的数据又存回去
            for (const id of [...deletedSizeSpecIDs.current]) {
                await knitProcessApi.delSizeSpec(id);
                deletedSizeSpecIDs.current.delete(id);
            }
            for (const id of [...deletedMaterialIDs.current]) {
                await knitProcessApi.delMaterial(id);
                deletedMaterialIDs.current.delete(id);
            }
            await knitProcessApi.save(payload);
            void message.success(t('保存成功'));
            onSaved?.();
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            throw new Error(text);
        }
    }, [detail, form, message, onSaved, t]);

    useImperativeHandle(ref, () => ({
        save,
        copyFrom,
        materials: () => matRef.current?.getRows() ?? [],
        sizeSpecs: () => sizeRef.current?.getRows() ?? [],
        materialTable: () => matRef.current,
        sizeSpecTable: () => sizeRef.current,
    }));

    const selectProps = {showSearch: true, optionFilterProp: 'label', allowClear: true};
    // 与 V0388 等表单一致：label 在输入框左侧同一行，不用上下占两行。
    // 基本信息一排 4 个，织造参数的小输入一排 5 个；label 收窄给输入留位置。
    const BASIC_FIELD_SPAN = 6;
    const BASIC_LABEL_FLEX = '96px';
    const WEAVE_FIELD_FLEX = '20%';
    const WEAVE_LABEL_FLEX = '92px';

    const imageUrl = detail.KnitImage
        ? /^https?:\/\//i.test(detail.KnitImage)
            ? detail.KnitImage
            : `${API_BASE_URL}/res/read?filename=${encodeURIComponent(detail.KnitImage)}`
        : '';

    return (
        <Form
            form={form}
            layout="horizontal"
            labelCol={{flex: '110px'}}
            labelWrap
            colon={false}
            initialValues={detail as Record<string, unknown>}
            disabled={!editing}
            requiredMark={false}
        >
            <Card size="small" title={t('基本信息')} styles={CARD_STYLES} style={{marginBottom: 12}}>
                <div style={{display: 'flex', gap: 16, alignItems: 'flex-start', marginBottom: 8}}>
                    <div style={{width: 180, flexShrink: 0, minHeight: 120}}>
                        {imageUrl
                            ? (
                                <img
                                    src={imageUrl}
                                    alt={t('款式图')}
                                    style={{
                                        width: 180,
                                        height: 120,
                                        objectFit: 'contain',
                                        border: '1px solid #f0f0f0',
                                        borderRadius: 4,
                                        background: '#fafafa',
                                    }}
                                />
                            )
                            : (
                                <Empty
                                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                                    description={t('暂无图片')}
                                    style={{
                                        margin: 0,
                                        height: 120,
                                        display: 'flex',
                                        flexDirection: 'column',
                                        justifyContent: 'center'
                                    }}
                                />
                            )}
                    </div>
                    <div style={{flex: 1, minWidth: 0}}>
                        <Row gutter={[12, 0]}>
                            {([
                                ['StyleCode', t('款号'), true],
                                ['ProductName', t('款式名称'), true],
                                ['PartName', t('部件'), true],
                                ['PartSize', t('尺码'), true],
                                ['KnitProcessName', t('工艺名称'), true],
                            ] as const).map(([name, label, disabled]) => (
                                <Col span={BASIC_FIELD_SPAN} key={name}>
                                    <Form.Item name={name} label={label} labelCol={{flex: BASIC_LABEL_FLEX}}>
                                        <Input disabled={disabled}/>
                                    </Form.Item>
                                </Col>
                            ))}
                            <Col span={BASIC_FIELD_SPAN}>
                                <Form.Item name="ProgramName" label={t('程序名')} labelCol={{flex: BASIC_LABEL_FLEX}}>
                                    <Input/>
                                </Form.Item>
                            </Col>
                            <Col span={BASIC_FIELD_SPAN}>
                                <Form.Item name="MachineType" label={t('机型')} labelCol={{flex: BASIC_LABEL_FLEX}}>
                                    <Select {...selectProps}
                                            options={MACHINE_TYPES.map((v) => ({label: v, value: v}))}/>
                                </Form.Item>
                            </Col>
                            <Col span={BASIC_FIELD_SPAN}>
                                <Form.Item name="MachineSize" label={t('筒径')} labelCol={{flex: BASIC_LABEL_FLEX}}>
                                    <Select
                                        {...selectProps}
                                        onChange={handleMachineSize}
                                        options={MACHINE_SIZES.map((v) => ({label: String(v), value: v}))}
                                    />
                                </Form.Item>
                            </Col>
                            <Col span={BASIC_FIELD_SPAN}>
                                <Form.Item name="MachinePin" label={t('针数')} labelCol={{flex: BASIC_LABEL_FLEX}}>
                                    <Input/>
                                </Form.Item>
                            </Col>
                            <Col span={BASIC_FIELD_SPAN}>
                                <Form.Item name="YLRatio" label={t('原料配比')} labelCol={{flex: BASIC_LABEL_FLEX}}>
                                    <Select {...selectProps} options={RATIO_OPTIONS}/>
                                </Form.Item>
                            </Col>
                            {([
                                ['OutMachineWeight', t('下机克重')],
                                ['WeightAllowance', t('克重公差值')],
                                ['Colors', t('几种颜色')],
                                ['CustomerProductCode', t('客款号')],
                            ] as const).map(([name, label]) => (
                                <Col span={BASIC_FIELD_SPAN} key={name}>
                                    <Form.Item name={name} label={label} labelCol={{flex: BASIC_LABEL_FLEX}}>
                                        <Input/>
                                    </Form.Item>
                                </Col>
                            ))}
                        </Row>
                    </div>
                </div>
            </Card>

            <Card
                size="small"
                title={t('尺寸规格')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <SizeSpecTable
                    ref={sizeRef}
                    value={sizeRows}
                    onChange={updateSizeSpecs}
                    onDelete={onSizeSpecDelete}
                    editable={editing}
                />
                <Row gutter={12} style={{marginTop: 12, padding: '0 12px 12px'}}>
                    <Col span={12}>
                        <Form.Item name="RouteMemo" label={t('穿线要求')} labelCol={{flex: '0 0 auto'}}>
                            <Input.TextArea rows={6}/>
                        </Form.Item>
                    </Col>
                    <Col span={12}>
                        <Form.Item name="WorkMemo" label={t('注意事项')} labelCol={{flex: '0 0 auto'}}>
                            <Input.TextArea rows={6}/>
                        </Form.Item>
                    </Col>
                </Row>
            </Card>

            <Card
                size="small"
                title="BOM"
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <MaterialTable
                    ref={matRef}
                    value={materialRows}
                    onChange={updateMaterials}
                    onDelete={onMaterialDelete}
                    editable={editing}
                />
            </Card>

            <Card size="small" title={t('织造参数')} styles={CARD_STYLES}>
                <Row gutter={[12, 0]}>
                    {([
                        ['DebugProgramName', t('调机程序'), 'text'],
                        ['DebugProgramWeight', t('调机克重'), 'number'],
                        ['OffMachineTimeVal', t('下机时间'), 'number'],
                        ['MachineRunSpeed', t('机器转速'), 'number'],
                        ['BoreSize', t('生克罩内径'), 'number'],
                        ['SquareWeight', t('平方克重'), 'number'],
                    ] as const).map(([name, label, kind]) => (
                        <Col flex={WEAVE_FIELD_FLEX} style={{minWidth: 0}} key={name}>
                            <Form.Item name={name} label={label} labelCol={{flex: WEAVE_LABEL_FLEX}}>
                                {kind === 'number' ? <InputNumber style={{width: '100%'}}/> : <Input/>}
                            </Form.Item>
                        </Col>
                    ))}
                    <Col flex={WEAVE_FIELD_FLEX} style={{minWidth: 0}}>
                        <Form.Item name="SPProcess" label={t('毛坯工艺')} labelCol={{flex: WEAVE_LABEL_FLEX}}>
                            <Select {...selectProps} options={SP_PROCESS_LIST.map((v) => ({label: v, value: v}))}/>
                        </Form.Item>
                    </Col>
                    <Col flex={WEAVE_FIELD_FLEX} style={{minWidth: 0}}>
                        <Form.Item name="ProductColor" label={t('大货颜色')} labelCol={{flex: WEAVE_LABEL_FLEX}}>
                            <Input/>
                        </Form.Item>
                    </Col>
                    <Col flex={WEAVE_FIELD_FLEX} style={{minWidth: 0}}>
                        <Form.Item name="Temperature" label={t('温度')} labelCol={{flex: WEAVE_LABEL_FLEX}}>
                            <Input/>
                        </Form.Item>
                    </Col>
                    <Col flex={WEAVE_FIELD_FLEX} style={{minWidth: 0}}>
                        <Form.Item name="Humidity" label={t('湿度')} labelCol={{flex: WEAVE_LABEL_FLEX}}>
                            <Input/>
                        </Form.Item>
                    </Col>
                    <Col flex={WEAVE_FIELD_FLEX} style={{minWidth: 0}}>
                        <Form.Item name="ProductLoss" label={t('产品损耗')} labelCol={{flex: WEAVE_LABEL_FLEX}}>
                            <Input/>
                        </Form.Item>
                    </Col>
                    <Col flex={WEAVE_FIELD_FLEX} style={{minWidth: 0}}>
                        <Form.Item name="ND" label={t('织造难度系数')} labelCol={{flex: WEAVE_LABEL_FLEX}}>
                            <Select {...selectProps} options={ND_LIST.map((v) => ({label: v, value: v}))}/>
                        </Form.Item>
                    </Col>
                    <Col span={24}>
                        <Form.Item name="Memo" label={t('备注')} labelCol={{flex: WEAVE_LABEL_FLEX}}>
                            <Input.TextArea rows={3}/>
                        </Form.Item>
                    </Col>
                </Row>
            </Card>
        </Form>
    );
});
