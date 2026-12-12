import React, {useCallback, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {App, Button, Card, Empty, Form, Image, Input, InputNumber, Select, Tag} from 'antd';
import type {QuotationMode, SaleCost} from '@/api';
import {quotationApi, resourceUrl} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {isBlank, toNumberOrZero, toStringOrEmpty} from '@/utils';
import {formatCost, ND_LIST} from './constants';
import {
    dayNumOf,
    dyeCostOf,
    knitCostOf,
    knitQtyOf,
    knitWageOf,
    laborCostOf,
    machineSumOf,
    managerCostChainOf,
    manufactureCostOf,
    materialCostOf,
    orderRateOf,
    produceCostOf,
} from './costMath';
import {
    createDyeRow,
    createKnitRow,
    createManagerRow,
    createOtherRow,
    createPackRow,
    createRunRow,
    createSewRow,
    createWorkerRow,
} from './rows';
import {BLANK_FIELDS} from './tableSupport';
import type {
    DyeRow,
    KnitRow,
    ManagerRow,
    OtherRow,
    PackRow,
    QuotationFormApi,
    QuotationRows,
    QuotationTables,
    RunRow,
    SewRow,
    WorkerRow,
} from './types';
import {DyeCostTable, type DyeCostTableApi} from './tables/DyeCostTable';
import {KnitCostTable, type KnitCostTableApi} from './tables/KnitCostTable';
import {ManagerCostTable, type ManagerCostTableApi} from './tables/ManagerCostTable';
import {MaterialUseTable, type MaterialUseTableApi} from './tables/MaterialUseTable';
import {OtherCostTable, type OtherCostTableApi} from './tables/OtherCostTable';
import {RunCostTable, type RunCostTableApi} from './tables/RunCostTable';
import {WorkerCostTable, type WorkerCostTableApi} from './tables/WorkerCostTable';

type Props = {
    mode: QuotationMode;
    view: string;
    detail: SaleCost;
    /** 命令条的「编辑」按钮控制：只读时表单与所有明细表都不给改 */
    editing: boolean;
};

/**
 * 分组标题：浅蓝底（主色 1 阶）+ 加粗标题，与内容靠 1px 下边框分隔。
 *
 * 三件事一起考虑：
 * - 不用灰：原来 `#f5f5f5` 和表格只读单元格的 `#fafafa` 撞色，边界看不出来，
 *   而且「灰」在页面上应该只有一个含义——这格不能改；
 * - 不用白：详情页整屏都是卡片，全白一片没有分区感；
 * - 浅蓝带一点色相，既不抢表格里的数据，又能一眼看出这是分组标题。
 */
const CARD_STYLES = {
    header: {background: '#e8f1fd', minHeight: 40},
    title: {fontSize: 14, fontWeight: 600, color: '#1d3b63'},
};

/**
 * 基本信息是浮动排版：每个字段的宽度由 label + 内容自身决定，不设固定基准。
 * 固定基准会把「创建日期」这类长值挤成两行，短字段又会留出大片空白。
 */
const fieldStyle: React.CSSProperties = {
    flex: '0 0 auto',
    marginBottom: 0,
};

/** 卡片标题：左边标题、右边操作（包装表的「复制 / 粘贴」挂在这里） */
const CardTitle: React.FC<{ title: string; extra?: React.ReactNode }> = ({title, extra}) => (
    <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
        <span>{title}</span>
        {extra ? <span style={{display: 'flex', gap: 8}}>{extra}</span> : null}
    </div>
);

/** 明细行的本表主键（保存时剥掉；后端自己分配） */
const stripKey = <TRow extends { __key: string }>(row: TRow): Omit<TRow, '__key'> => {
    const {__key: _key, ...rest} = row;
    return rest;
};

const withKey = <TRow, >(rows: TRow[] | null | undefined, make: (key: string) => TRow): Array<TRow & {
    __key: string
}> =>
    (rows ?? []).map((row, index) => ({...make(`i${index}`), ...row} as TRow & { __key: string }));

/**
 * 详情 → 表单行。
 *
 * 制造费用 / 工序工资有一段「旧站打开时按机型与难度系数补初值」的逻辑：
 * 每天产量、织造工资、小计为空时才补，已有值不覆盖。
 */
const toRows = (detail: SaleCost): QuotationRows => {
    const run = {...createRunRow('r0'), ...(detail.RunCost ?? {})} as RunRow;
    const worker = {...createWorkerRow('w0'), ...(detail.WorkerCost ?? {})} as WorkerRow;
    const dayNum = dayNumOf(detail.Gs, detail.KnitND);
    const knitWage = knitWageOf(detail.Gs, detail.KnitND);
    const machineSum = machineSumOf(detail.MachineSizes, detail.MLMemo);
    if (!toStringOrEmpty(run.DayNum) && dayNum > 0) run.DayNum = String(dayNum);
    if (!toStringOrEmpty(run.Sum) && machineSum > 0) run.Sum = String(machineSum);
    if (!toStringOrEmpty(worker.Knit) && knitWage > 0) worker.Knit = String(knitWage);
    return {
        KnitCost: withKey(detail.KnitCost, createKnitRow) as KnitRow[],
        SewCost: withKey(detail.SewCost, createSewRow) as SewRow[],
        PackCost: withKey(detail.PackCost, createPackRow) as PackRow[],
        DyeCost: withKey(detail.DyeCost, createDyeRow).map((row) => ({
            ...row,
            Weight: toStringOrEmpty(detail.Weight),
        })) as DyeRow[],
        OtherCost: withKey(detail.OtherCost, createOtherRow) as OtherRow[],
        WorkerCost: worker,
        RunCost: run,
        ManagerCost: withKey(detail.ManagerCost, createManagerRow) as ManagerRow[],
    };
};

/** 去掉空白尾行：编辑态末尾补的那一行只该活在界面上 */
const dropBlank = <TRow extends { __key: string }>(rows: TRow[], fields: readonly string[]): TRow[] =>
    rows.filter((row) => fields.some((field) => !isBlank((row as unknown as Record<string, unknown>)[field])));

/**
 * 销售 / 财务报价详情表单。
 *
 * 界面照旧站 `salesQuotationDetail`：上部基本信息，下部 8 张成本表。
 * 成本列（材料成本 / 工资成本 / 制造成本 / 费用合计）在**显示时算**、保存时写回，
 * 状态里只存用户录入的字段 —— 这样改一行不会把其他行算好的值冲掉。
 */
export const QuotationForm = React.forwardRef<QuotationFormApi, Props>(function QuotationForm(
    {mode, view, detail, editing},
    ref,
) {
    const {t} = usePageI18n(view);
    const {message} = App.useApp();
    const [form] = Form.useForm<Record<string, unknown>>();

    const knitRef = useRef<KnitCostTableApi | null>(null);
    const sewRef = useRef<MaterialUseTableApi | null>(null);
    const packRef = useRef<MaterialUseTableApi | null>(null);
    const dyeRef = useRef<DyeCostTableApi | null>(null);
    const otherRef = useRef<OtherCostTableApi | null>(null);
    const workerRef = useRef<WorkerCostTableApi | null>(null);
    const runRef = useRef<RunCostTableApi | null>(null);
    const managerRef = useRef<ManagerCostTableApi | null>(null);

    const [rows, setRows] = useState<QuotationRows>(() => toRows(detail));

    // 表单还没连上时 useWatch 才是 undefined；用户清空后是 null，不能回退到 detail.Weight
    const watchedWeight = Form.useWatch('Weight', form);
    const weightField = watchedWeight === undefined ? detail.Weight : watchedWeight;
    const weight = toNumberOrZero(weightField);
    const weightText = toStringOrEmpty(weightField);
    const gsValue = toNumberOrZero(Form.useWatch('Gs', form) ?? detail.Gs);
    const knitND = toStringOrEmpty(Form.useWatch('KnitND', form) ?? detail.KnitND);
    const fromStyle = Boolean(toStringOrEmpty(detail.DesignStyleID));

    /** 明细合计：材料 + 工资 + 制造，经营费用第 1 行要用 */
    const totals = useMemo(() => {
        const knit = rows.KnitCost.reduce(
            (sum, row) => sum + knitCostOf(fromStyle ? {...row, Qty: knitQtyOf(row, weight)} : row),
            0,
        );
        const sew = rows.SewCost.reduce((sum, row) => sum + materialCostOf(row), 0);
        const pack = rows.PackCost.reduce((sum, row) => sum + materialCostOf(row), 0);
        const dye = rows.DyeCost.reduce((sum, row) => sum + dyeCostOf(row), 0);
        const other = rows.OtherCost.reduce((sum, row) => sum + toNumberOrZero(row.Cost), 0);
        const labor = laborCostOf(rows.WorkerCost);
        const manufacture = manufactureCostOf(rows.RunCost);
        return {
            knit,
            sew,
            pack,
            dye,
            other,
            labor,
            manufacture,
            // 生产成本合计只走一处公式，别再就地写一遍加法
            produce: produceCostOf({knit, sew, pack, dye, other, labor, manufacture}),
        };
    }, [fromStyle, rows, weight]);

    /** 下机克重变化：染色所有行的克重跟着走（只读列，旧站 getWeightVal） */
    const applyWeight = useCallback((value: unknown) => {
        const nextWeight = toStringOrEmpty(value);
        setRows((prev) => {
            if (prev.DyeCost.every((row) => toStringOrEmpty(row.Weight) === nextWeight)) return prev;
            return {...prev, DyeCost: prev.DyeCost.map((row) => ({...row, Weight: nextWeight}))};
        });
    }, []);

    /**
     * 下机工时 / 难度系数变化：算每天产量与织造工资。
     *
     * 旧站 `getdayNum`：每天产量 = 3600 × 工时 / 下机工时（截断），
     * 织造工资 = 难度价格 / (3600 × 工时 / 下机工时)。
     */
    const applyWorkTime = useCallback((nextGs: unknown, nextND: unknown) => {
        const dayNum = dayNumOf(nextGs, nextND);
        const knitWage = knitWageOf(nextGs, nextND);
        setRows((prev) => ({
            ...prev,
            RunCost: dayNum > 0 ? {...prev.RunCost, DayNum: String(dayNum)} : prev.RunCost,
            WorkerCost: knitWage > 0 ? {...prev.WorkerCost, Knit: String(knitWage)} : prev.WorkerCost,
        }));
    }, []);

    /** 订单总数变化：织造每行的损耗 = 订单量基准比例 + 原始损耗（旧站 getOrderNumVal） */
    const applyOrderQty = useCallback((value: unknown) => {
        const qty = toNumberOrZero(value);
        if (qty <= 0) return;
        const rate = orderRateOf(qty);
        setRows((prev) => ({
            ...prev,
            KnitCost: prev.KnitCost.map((row) => ({...row, Sunhao: rate + toNumberOrZero(row.SrcSunhao)})),
        }));
    }, []);

    /** 工序工资变化：有缝制原价时，缝制 = 原价 × 倍率（旧站 getchangeSewVal） */
    const onWorkerChange = useCallback((next: WorkerRow) => {
        const srcSew = toNumberOrZero(next.SrcSew);
        const power = toNumberOrZero(next.SewPower);
        const sew = srcSew > 0 && power > 0 ? String(Number((srcSew * power).toFixed(4))) : toStringOrEmpty(next.Sew);
        setRows((prev) => ({...prev, WorkerCost: {...next, Sew: sew}}));
    }, []);

    /**
     * 界面桥改基本信息：写表单值，并触发与手工输入一致的联动。
     *
     * 只按传入的字段算，没传的沿用表单当前值 —— 这样 agent 改 Gs 不会把 KnitND 冲掉。
     */
    const setOrder = useCallback((patch: Record<string, unknown>): boolean => {
        const next: Record<string, unknown> = {};
        (['OrderCode', 'Weight', 'Gs', 'KnitND', 'OrderQty'] as const).forEach((field) => {
            if (patch[field] !== undefined) next[field] = patch[field];
        });
        if (Object.keys(next).length === 0) return false;
        form.setFieldsValue(next);
        if ('Weight' in next) applyWeight(next.Weight);
        if ('Gs' in next || 'KnitND' in next) {
            applyWorkTime(
                'Gs' in next ? next.Gs : form.getFieldValue('Gs'),
                'KnitND' in next ? next.KnitND : form.getFieldValue('KnitND'),
            );
        }
        if ('OrderQty' in next) applyOrderQty(next.OrderQty);
        return true;
    }, [applyOrderQty, applyWeight, applyWorkTime, form]);

    /** 包装表复制 / 粘贴（旧站用 localStorage 存一份，跨单复用同样的包装配置） */
    const copyPack = useCallback(() => {
        const current = rows.PackCost.filter((row) => toStringOrEmpty(row.MaterialName) || toStringOrEmpty(row.MaterialCode));
        if (current.length === 0) {
            void message.warning(t('包装明细为空，没有可复制的内容'));
            return;
        }
        window.localStorage.setItem('quotation.packCost', JSON.stringify(current));
        void message.success(t('复制成功'));
    }, [message, rows.PackCost, t]);

    const pastePack = useCallback(() => {
        const raw = window.localStorage.getItem('quotation.packCost');
        if (!raw) {
            void message.warning(t('还没有复制过包装明细'));
            return;
        }
        try {
            const list = JSON.parse(raw) as PackRow[];
            // 主键不能跟着过来：否则保存时会作用到来源单
            setRows((prev) => ({
                ...prev,
                PackCost: list.map((row, index) => ({
                    ...createPackRow(`paste-${index}-${Date.now()}`),
                    ...row,
                    CostMaterialID: '',
                })),
            }));
            void message.success(t('粘贴成功'));
        } catch (error) {
            void message.error(ErrorMessage(error, t('粘贴失败')));
        }
    }, [message, t]);

    /**
     * 保存整单。
     *
     * 明细的 Cost 在这里统一算好写回 payload（state 里不存计算值），
     * 后端拿到的是与界面显示一致的数。
     */
    const save = useCallback(async () => {
        // 只有销售报价有「提交后锁定」：财务报价是从销售单生成的，IsCheck 往往一开始就是 true
        if (mode === 'sale' && detail.IsCheck) throw new Error(t('已提交，不可以编辑保存'));
        const values = await form.validateFields();
        const weightValue = toNumberOrZero(values.Weight);
        // 经营费用整条链一次算完，写回 Cost —— 否则提交的是加载时的旧值
        const managerCosts = managerCostChainOf(rows.ManagerCost, totals.produce);
        const payload: SaleCost = {
            ...detail,
            OrderCode: toStringOrEmpty(values.OrderCode),
            Weight: weightValue,
            Gs: toNumberOrZero(values.Gs),
            KnitND: toStringOrEmpty(values.KnitND),
            OrderQty: Math.trunc(toNumberOrZero(values.OrderQty)),
            KnitCost: dropBlank(rows.KnitCost, BLANK_FIELDS.KnitCost).map((row) => ({
                ...stripKey(row),
                Qty: fromStyle ? knitQtyOf(row, weightValue) : toNumberOrZero(row.Qty),
                Cost: knitCostOf(fromStyle ? {...row, Qty: knitQtyOf(row, weightValue)} : row),
            })),
            SewCost: dropBlank(rows.SewCost, BLANK_FIELDS.SewCost).map((row) => ({
                ...stripKey(row),
                Cost: materialCostOf(row),
            })),
            PackCost: dropBlank(rows.PackCost, BLANK_FIELDS.PackCost).map((row) => ({
                ...stripKey(row),
                Cost: materialCostOf(row),
            })),
            DyeCost: dropBlank(rows.DyeCost, BLANK_FIELDS.DyeCost).map((row) => ({
                ...stripKey(row),
                Weight: weightText,
                Cost: String(dyeCostOf({...row, Weight: weightText})),
            })),
            OtherCost: dropBlank(rows.OtherCost, BLANK_FIELDS.OtherCost).map((row) => ({
                ...stripKey(row),
                Cost: toStringOrEmpty(row.Cost),
            })),
            WorkerCost: {...stripKey(rows.WorkerCost), Cost: formatCost(laborCostOf(rows.WorkerCost))},
            RunCost: {...stripKey(rows.RunCost), Cost: formatCost(manufactureCostOf(rows.RunCost))},
            ManagerCost: rows.ManagerCost.map((row, index) => ({
                ...stripKey(row),
                // 第 1 行「生产成本合计」展示的就是 totals.produce，别把它写成 0
                Cost: String(index === 0 ? totals.produce : managerCosts[index] ?? 0),
            })),
        };
        await quotationApi.save(mode, payload);
        void message.success(t('保存成功'));
    }, [detail, form, fromStyle, message, mode, rows, t, totals, weightText]);

    useImperativeHandle(ref, () => ({
        save,
        setOrder,
        rows: () => rows,
        tables: (): QuotationTables => ({
            KnitCost: knitRef.current,
            SewCost: sewRef.current,
            PackCost: packRef.current,
            DyeCost: dyeRef.current,
            OtherCost: otherRef.current,
            ManagerCost: managerRef.current,
            WorkerCost: workerRef.current,
            RunCost: runRef.current,
        }),
    }));

    return (
        <Form
            form={form}
            layout="horizontal"
            labelCol={{flex: '0 0 auto'}}
            styles={{label: {color: '#8c8c8c', fontSize: 13}}}
            labelWrap
            initialValues={detail as Record<string, unknown>}
            disabled={!editing}
            requiredMark={false}
        >
            <Card size="small" title={t('基本信息')} styles={CARD_STYLES} style={{marginBottom: 12}}>
                <div style={{display: 'flex', gap: 16, alignItems: 'flex-start'}}>
                    <div style={{
                        width: 180,
                        flexShrink: 0,
                        minHeight: 150,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                    }}>
                        {detail.Image
                            ? (
                                <Image
                                    src={resourceUrl(detail.Image)}
                                    alt={t('款式图')}
                                    width={180}
                                    height={120}
                                    style={{objectFit: 'contain', background: '#fafafa'}}
                                />
                            )
                            : (
                                <Empty
                                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                                    description={t('暂无图片')}
                                    style={{margin: 0}}
                                />
                            )}
                    </div>
                    <div style={{flex: 1, minWidth: 0}}>
                        <div style={{marginBottom: 8, display: 'flex', gap: 8}}>
                            {/*
                             * 显式关闭 disabled：antd 6 的 Form disabled 会传染给 Tag，
                             * 禁用态样式会把预设底色压成灰色，标签不是表单控件，不该跟着变灰。
                             */}
                            {detail.DesignTypeName
                                ? <Tag color="blue" disabled={false}>{detail.DesignTypeName}</Tag>
                                : null}
                            {detail.ProductType
                                ? <Tag color="purple" disabled={false}>{detail.ProductType}</Tag>
                                : null}
                        </div>
                        <div style={{display: 'flex', flexWrap: 'wrap', gap: '12px 24px', whiteSpace: 'nowrap'}}>
                            <Form.Item
                                style={fieldStyle}
                                label={toStringOrEmpty(detail.DesignStyleID) ? t('打样单号') : t('单据类型')}>
                                <span>{toStringOrEmpty(detail.DesignStyleID) || t('自制报价')}</span>
                            </Form.Item>
                            <Form.Item style={fieldStyle} label={t('客户')}>
                                <span>{toStringOrEmpty(detail.Customer)}</span>
                            </Form.Item>
                            <Form.Item style={fieldStyle} name="OrderCode" label={t('订单号')}>
                                {/* 显式 disabled 会盖掉 Form 上的 disabled，两个条件必须合起来写 */}
                                <Input style={{width: 180}} disabled={!editing || Boolean(detail.IsCheck)}/>
                            </Form.Item>
                            <Form.Item style={fieldStyle} label={t('款号')}>
                                <span>{toStringOrEmpty(detail.StyleCode)}</span>
                            </Form.Item>
                            <Form.Item style={fieldStyle} label={t('款式名称')}>
                                <span>{toStringOrEmpty(detail.ProductName)}</span>
                            </Form.Item>
                            <Form.Item style={fieldStyle} label={t('颜色')}>
                                <span>{toStringOrEmpty(detail.Color)}</span>
                            </Form.Item>
                            <Form.Item style={fieldStyle} label={t('报价尺码')}>
                                <span>{toStringOrEmpty(detail.Size)}</span>
                            </Form.Item>
                            <Form.Item style={fieldStyle} label={t('生产基地')}>
                                <span>{toStringOrEmpty(detail.WorkPlace)}</span>
                            </Form.Item>
                            <Form.Item style={fieldStyle} name="KnitND" label={t('难度系数')}>
                                <Select
                                    allowClear
                                    style={{width: 100}}
                                    options={ND_LIST.map((value) => ({value, label: value}))}
                                    onChange={(value) => applyWorkTime(gsValue, value)}
                                />
                            </Form.Item>
                            <Form.Item style={fieldStyle} name="OrderQty" label={t('订单总数')}>
                                <InputNumber
                                    style={{width: 100}}
                                    disabled={!editing || Boolean(detail.IsCheck)}
                                    onChange={applyOrderQty}
                                />
                            </Form.Item>
                            <Form.Item style={fieldStyle} name="Weight" label={t('下机克重')}>
                                <InputNumber style={{width: 100}} onChange={applyWeight}/>
                            </Form.Item>
                            <Form.Item style={fieldStyle} name="Gs" label={t('下机时间')}>
                                <InputNumber
                                    style={{width: 100}}
                                    onChange={(value) => applyWorkTime(value, knitND)}
                                />
                            </Form.Item>
                            <Form.Item style={fieldStyle} label={t('创建人')}>
                                <span>{toStringOrEmpty(detail.CreateUser)}</span>
                            </Form.Item>
                            <Form.Item style={fieldStyle} label={t('创建日期')}>
                                <span>{toStringOrEmpty(detail.CreateTime)}</span>
                            </Form.Item>
                        </div>
                    </div>
                </div>
            </Card>

            <Card
                size="small"
                title={t('织造BOM成本')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <KnitCostTable
                    ref={knitRef}
                    value={rows.KnitCost}
                    weight={weight}
                    fromStyle={fromStyle}
                    onChange={(next) => setRows((prev) => ({
                        ...prev,
                        KnitCost: dropBlank(next, BLANK_FIELDS.KnitCost)
                    }))}
                    editable={editing}
                />
            </Card>

            <Card
                size="small"
                title={t('缝制BOM成本')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <MaterialUseTable
                    ref={sewRef}
                    variant="sew"
                    value={rows.SewCost}
                    onChange={(next) => setRows((prev) => ({...prev, SewCost: dropBlank(next, BLANK_FIELDS.SewCost)}))}
                    editable={editing}
                />
            </Card>

            <Card
                size="small"
                title={(
                    <CardTitle
                        title={t('包装BOM成本')}
                        extra={editing && (
                            <>
                                <Button size="small" onClick={copyPack}>{t('复制')}</Button>
                                <Button size="small" danger onClick={pastePack}>{t('粘贴')}</Button>
                            </>
                        )}
                    />
                )}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <MaterialUseTable
                    ref={packRef}
                    variant="pack"
                    value={rows.PackCost}
                    onChange={(next) => setRows((prev) => ({
                        ...prev,
                        PackCost: dropBlank(next, BLANK_FIELDS.PackCost)
                    }))}
                    editable={editing}
                />
            </Card>

            <Card
                size="small"
                title={t('染色成本')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <DyeCostTable
                    ref={dyeRef}
                    value={rows.DyeCost}
                    weight={weightText}
                    onChange={(next) => setRows((prev) => ({...prev, DyeCost: dropBlank(next, BLANK_FIELDS.DyeCost)}))}
                    editable={editing}
                />
            </Card>

            <Card
                size="small"
                title={t('其他费用')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <OtherCostTable
                    ref={otherRef}
                    value={rows.OtherCost}
                    onChange={(next) => setRows((prev) => ({
                        ...prev,
                        OtherCost: dropBlank(next, BLANK_FIELDS.OtherCost)
                    }))}
                    editable={editing}
                />
            </Card>

            <Card
                size="small"
                title={t('工序工资')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <WorkerCostTable
                    ref={workerRef}
                    value={rows.WorkerCost}
                    onChange={onWorkerChange}
                    editable={editing}
                />
            </Card>

            <Card
                size="small"
                title={t('制造费用')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <RunCostTable
                    ref={runRef}
                    value={rows.RunCost}
                    onChange={(next) => setRows((prev) => ({...prev, RunCost: next}))}
                    editable={editing}
                />
            </Card>

            <Card size="small" title={t('经营费用')} styles={{...CARD_STYLES, body: {padding: 0}}}>
                <ManagerCostTable
                    ref={managerRef}
                    value={rows.ManagerCost}
                    totalCost={totals.produce}
                    onChange={(next) => setRows((prev) => ({...prev, ManagerCost: next}))}
                    editable={editing}
                />
            </Card>
        </Form>
    );
});
