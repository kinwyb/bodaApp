import React, {useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {App, Button, Card, Descriptions, Empty, Image, Select, Spin, Upload} from 'antd';
import {UploadOutlined} from '@ant-design/icons';
import {getToken, sewProcessApi, UPLOAD_URL} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import type {SewProcessMaterial, SewProcessWorkStep} from '@/api';
import {resourceUrl, STEP_GROUPS} from '../../constants';
import type {BomRow, SewProcessDetail, SewProcessFormApi, StepGroup, StepRow} from '../../types';
import {BomTable, type BomTableApi} from './BomTable';
/**
 * 工序表组件由缝制工序页面（V0392）维护，工艺页只引用、只读展示。
 * 不要在本页再复制一份列定义 —— 四组工序的列/分组/滚动样式统一由那边负责。
 */
import {StepTable, type StepGroupData} from '../../../V0392/models/detail/StepTable';
import {createBomRow} from './rows';

type Props = {
    view: string;
    detail: SewProcessDetail;
    /** 命令条的「编辑」按钮控制：只读时基本信息与 BOM 不给改；工序表恒为只读 */
    editing: boolean;
};

const CARD_STYLES = {header: {background: '#f5f5f5'}};

/** 接口回来的工序行：Images 里可能有 null，先收敛掉；__key 只在本页用 */
const toStepRows = (
    rows: SewProcessWorkStep[] | null | undefined,
    prefix = 'step',
): StepRow[] =>
    (rows ?? []).map((row, index) => ({
        ...row,
        __key: `${prefix}-${index}`,
        Images: (row.Images ?? []).filter((name): name is string => Boolean(name)),
    }));

const toBomRows = (rows: SewProcessMaterial[] | null | undefined): BomRow[] =>
    (rows ?? []).map((row, index) => ({...createBomRow(`bom-${index}`), ...row}));

/** 工艺自身保存的四组工序（清空工艺路线时回退到这份快照） */
const storedSteps = (detail: SewProcessDetail): Record<StepGroup, StepRow[]> => ({
    FJStep: toStepRows(detail.FJStep, 'stored-fj'),
    XJStep: toStepRows(detail.XJStep, 'stored-xj'),
    SewStep: toStepRows(detail.SewStep, 'stored-sew'),
    JYStep: toStepRows(detail.JYStep, 'stored-jy'),
});

const strip = <TRow extends {__key: string}>(rows: TRow[]): Array<Omit<TRow, '__key'>> =>
    rows.map(({__key: _key, ...rest}) => rest as Omit<TRow, '__key'>);

/**
 * 缝制工艺详情表单。
 *
 * 版式照旧站 c0ba：基本信息（左图右字段 + 工艺路线）→ 缝制bom → 分检 / 修剪 / 缝制 / 检验四组工序。
 * 基本信息在旧站也是只读文本；可改的只有缝制图片、工艺路线与 BOM。工序表只读，
 * 内容跟随所选工艺路线变化（工序明细统一在 V0392 维护）。
 */
export const SewProcessForm = React.forwardRef<SewProcessFormApi, Props>(function SewProcessForm(
    {view, detail, editing},
    ref,
) {
    const {t} = usePageI18n(view);
    const {message} = App.useApp();
    const bomRef = useRef<BomTableApi | null>(null);

    const [image, setImage] = useState(() => toStringOrEmpty(detail.SewImage));
    const [workID, setWorkID] = useState(() => toStringOrEmpty(detail.SewProcessWorkID));
    const [bomRows, setBomRows] = useState<BomRow[]>(() => toBomRows(detail.Materials));

    /** 工艺路线候选：按款号查；详情里的旧名称先放进 options，避免下拉显示成 ID */
    const [workOptions, setWorkOptions] = useState<Array<{label: string; value: string}>>(
        () => (detail.SewProcessWorkID
            ? [{label: toStringOrEmpty(detail.SewProcessWorkName) || String(detail.SewProcessWorkID), value: String(detail.SewProcessWorkID)}]
            : []),
    );
    useEffect(() => {
        const styleCode = toStringOrEmpty(detail.StyleCode);
        if (!styleCode) return;
        void sewProcessApi.workList({StyleCode: styleCode})
            .then((rows) => {
                const options = rows.map((row) => ({
                    label: toStringOrEmpty(row.SewProcessWorkName) || String(row.SewProcessWorkID ?? ''),
                    value: String(row.SewProcessWorkID ?? ''),
                }));
                // 当前工艺路线可能不在候选里（名单变了），补一条，别让下拉显示成裸 ID
                const currentID = toStringOrEmpty(detail.SewProcessWorkID);
                if (currentID && !options.some((item) => item.value === currentID)) {
                    options.unshift({
                        label: toStringOrEmpty(detail.SewProcessWorkName) || currentID,
                        value: currentID,
                    });
                }
                setWorkOptions(options);
            })
            .catch(() => {
                // 拉不到候选就保留当前这一条，至少能看见名字
            });
    }, [detail.SewProcessWorkID, detail.SewProcessWorkName, detail.StyleCode]);

    /**
     * 四组工序：跟随「工艺路线」选择。
     *
     * 选哪条路线就显示哪条路线当前的工序内容，用户在编辑 BOM / 基本信息时
     * 能直接看到这一单实际用到的工序；清空选择则回退到工艺自身保存的快照。
     */
    const [steps, setSteps] = useState<Record<StepGroup, StepRow[]>>(() => storedSteps(detail));
    const [routeLoading, setRouteLoading] = useState(false);
    /** 快速连续切换路线时，只认最后一次请求的结果 */
    const stepsToken = useRef(0);

    const loadRouteSteps = useCallback(async (id: string) => {
        const token = stepsToken.current + 1;
        stepsToken.current = token;
        setRouteLoading(true);
        try {
            const route = await sewProcessApi.workInfo(id);
            if (token !== stepsToken.current) return;
            setSteps({
                FJStep: toStepRows(route.FJStep, 'route-fj'),
                XJStep: toStepRows(route.XJStep, 'route-xj'),
                SewStep: toStepRows(route.SewStep, 'route-sew'),
                JYStep: toStepRows(route.JYStep, 'route-jy'),
            });
        } catch (error) {
            if (token !== stepsToken.current) return;
            void message.error(ErrorMessage(error, t('加载工序数据失败')));
        } finally {
            if (token === stepsToken.current) setRouteLoading(false);
        }
    }, [message, t]);

    /** 打开详情时如果已选工艺路线，先显示它当前的工序内容 */
    const loadedRouteRef = useRef('');
    useEffect(() => {
        const id = toStringOrEmpty(detail.SewProcessWorkID);
        if (!id || loadedRouteRef.current === id) return;
        loadedRouteRef.current = id;
        void loadRouteSteps(id);
    }, [detail.SewProcessWorkID, loadRouteSteps]);

    /** 选工艺路线 → 下面的工序明细跟着换成该路线的数据 */
    const changeWork = useCallback((next: string) => {
        setWorkID(next);
        loadedRouteRef.current = next;
        if (!next) {
            // 清空选择：回退到工艺自身保存的四组工序
            stepsToken.current += 1;
            setRouteLoading(false);
            setSteps(storedSteps(detail));
            return;
        }
        void loadRouteSteps(next);
    }, [detail, loadRouteSteps]);

    const groups = useMemo<StepGroupData[]>(
        () => STEP_GROUPS.map((group) => ({
            field: group.field,
            label: group.label,
            rows: steps[group.field],
        })),
        [steps],
    );

    const deleteBomRow = useCallback(async (row: BomRow): Promise<boolean> => {
        const id = toStringOrEmpty(row.SewProcessMaterialID);
        if (!id) return true;
        try {
            await sewProcessApi.delMaterial(id);
            return true;
        } catch (error) {
            void message.error(ErrorMessage(error, t('删除物料失败')));
            return false;
        }
    }, [message, t]);

    /** 复制工艺：旧站只复制 BOM（不含工序表），并清掉来源行的主键与工艺 ID */
    const copyMaterialsFrom = useCallback(async (sourceID: string) => {
        if (!sourceID) return;
        if (sourceID === detail.SewProcessID) {
            throw new Error(t('相同工艺不可复制'));
        }
        try {
            const source = await sewProcessApi.info(sourceID);
            const copied = (source.Materials ?? []).map((row, index) => ({
                ...createBomRow(`copy-${index}`),
                ...row,
                SewProcessID: '',
                SewProcessMaterialID: '',
            }));
            setBomRows(copied);
            void message.success(t('复制成功'));
        } catch (error) {
            void message.error(ErrorMessage(error, t('复制失败')));
            throw new Error(ErrorMessage(error, t('复制失败')));
        }
    }, [detail.SewProcessID, message, t]);

    const save = useCallback(async () => {
        try {
            const materials = (bomRef.current?.getRows() ?? bomRows).map((row, index) => ({
                ...row,
                SortNo: index + 1,
            }));
            const payload = {
                ...detail,
                SewImage: image,
                SewProcessWorkID: workID,
                SewProcessWorkName: workID
                    ? (workOptions.find((item) => item.value === workID)?.label ?? detail.SewProcessWorkName)
                    : '',
                Materials: strip(materials),
                // 工序明细只用于展示当前所选工艺路线的内容，不往工艺里回写：
                // 工艺的工序行有自己的主键，直接搬路线的行会改到路线本身
            };
            await sewProcessApi.save(payload);
            void message.success(t('保存成功'));
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            throw new Error(text);
        }
    }, [bomRows, detail, image, message, t, workID, workOptions]);

    useImperativeHandle(ref, () => ({
        save,
        copyMaterialsFrom,
        state: () => ({
            workID,
            workOptions,
            materials: bomRef.current?.getRows() ?? bomRows,
            steps: STEP_GROUPS.flatMap((group) => steps[group.field].map((row) => ({
                ...row,
                __group: group.label,
            }))),
        }),
        bomTable: () => bomRef.current,
        setWorkID: changeWork,
    }));

    const imageUrl = resourceUrl(image);

    const uploadImage = (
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
            {imageUrl
                ? (
                    <img
                        src={imageUrl}
                        alt={t('缝制图片')}
                        style={{width: 150, height: 100, objectFit: 'contain', border: '1px solid #f0f0f0', borderRadius: 4, cursor: 'pointer'}}
                    />
                )
                : (
                    <div style={{
                        width: 150,
                        height: 100,
                        border: '1px dashed #d9d9d9',
                        borderRadius: 4,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                        color: '#8c8c8c',
                        cursor: 'pointer',
                    }}>
                        <UploadOutlined/>
                        <span style={{fontSize: 12}}>{t('上传图片')}</span>
                    </div>
                )}
        </Upload>
    );

    const infoItems = useMemo(() => [
        {key: 'Customer', label: t('客户'), children: toStringOrEmpty(detail.Customer)},
        {key: 'OrderCode', label: t('订单号'), children: toStringOrEmpty(detail.OrderCode)},
        {key: 'StyleCode', label: t('款号'), children: toStringOrEmpty(detail.StyleCode)},
        {key: 'ProductName', label: t('款式名称'), children: toStringOrEmpty(detail.ProductName)},
        {key: 'Color', label: t('颜色'), children: toStringOrEmpty(detail.Color)},
        {key: 'Size', label: t('尺码'), children: toStringOrEmpty(detail.Size)},
        {key: 'WorkPlace', label: t('生产基地'), children: toStringOrEmpty(detail.WorkPlace)},
        {key: 'PlanEndDate', label: t('样品交期'), children: toStringOrEmpty(detail.PlanEndDate)},
        {key: 'CreateTime', label: t('创建日期'), children: toStringOrEmpty(detail.CreateTime)},
        {key: 'SewMemo', label: t('缝制备注'), children: toStringOrEmpty(detail.SewMemo), span: 5},
    ], [detail, t]);

    return (
        <div>
            <Card size="small" title={t('打样单基本信息')} styles={CARD_STYLES} style={{marginBottom: 12}}>
                <div style={{display: 'flex', gap: 16, alignItems: 'flex-start'}}>
                    <div style={{width: 150, flexShrink: 0}}>
                        {editing ? uploadImage : (imageUrl
                            ? <Image
                                src={imageUrl}
                                alt={t('缝制图片')}
                                width={150}
                                height={100}
                                style={{objectFit: 'contain', border: '1px solid #f0f0f0', borderRadius: 4}}
                            />
                            : (
                                <Empty
                                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                                    description={t('暂无图片')}
                                    style={{margin: 0, height: 100}}
                                />
                            ))}
                    </div>
                    <div style={{flex: 1, minWidth: 0}}>
                        <Descriptions
                            size="small"
                            column={{xs: 1, sm: 2, md: 3, lg: 4, xl: 5}}
                            colon={false}
                            items={infoItems}
                        />
                    </div>
                </div>
                {/* 工艺路线单独占一行：从缝制bom里挪到基本信息，和 BOM 明细分开看 */}
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 8,
                    paddingTop: 8,
                    borderTop: '1px solid #f0f0f0',
                }}>
                    <span style={{flexShrink: 0}}>{t('工艺路线')}：</span>
                    <Select
                        style={{width: 320}}
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        placeholder={t('请选择工艺路线')}
                        disabled={!editing}
                        value={workID || undefined}
                        options={workOptions}
                        onChange={(value) => changeWork(value ?? '')}
                    />
                </div>
            </Card>

            <Card
                size="small"
                title={t('缝制bom')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
                extra={editing
                    ? (
                        <Button size="small" type="primary" onClick={() => bomRef.current?.addRow()}>
                            {t('添加')}
                        </Button>
                    )
                    : null}
            >
                <BomTable
                    ref={bomRef}
                    value={bomRows}
                    onChange={setBomRows}
                    onDelete={deleteBomRow}
                    editable={editing}
                />
            </Card>

            <Card
                size="small"
                title={t('工序明细')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
                extra={(
                    <span style={{fontWeight: 400, color: '#8c8c8c'}}>
                        {t('当前工艺路线')}：{workOptions.find((item) => item.value === workID)?.label || '-'}
                    </span>
                )}
            >
                <Spin spinning={routeLoading}>
                    <StepTable variant="process" groups={groups} editable={false}/>
                </Spin>
            </Card>
        </div>
    );
});
