import React, {useCallback, useImperativeHandle, useMemo, useState} from 'react';
import {App, Card, Descriptions, Empty, Image, Input, Upload} from 'antd';
import {UploadOutlined} from '@ant-design/icons';
import type {SewProcessWork, SewProcessWorkStep} from '@/api';
import {getToken, resourceUrl, sewProcessApi, UPLOAD_URL} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';
import {calcTestVal, calcWorkQty, STEP_GROUPS} from '../../constants';
import type {SewProcessWorkFormApi, StepGroup, StepRow} from '../../types';
import {createStepRow} from './rows';
import {StepTable, type StepGroupData} from './StepTable';

type Props = {
    view: string;
    detail: SewProcessWork;
    /** 命令条的「编辑」按钮控制：只读时工艺名称与四组工序表都不给改 */
    editing: boolean;
    /** 列表「复制」进来的新单：保存时清掉主键，交给后端新建 */
    copyMode: boolean;
};

const CARD_STYLES = {header: {background: '#f5f5f5'}};

/** 接口回来的工序行：Images 里可能有 null，先收敛掉；复制模式顺手清掉主键 */
const toStepRows = (
    rows: SewProcessWorkStep[] | null | undefined,
    prefix: string,
    clearIdentity: boolean,
): StepRow[] =>
    (rows ?? []).map((row, index) => ({
        ...row,
        __key: `${prefix}-${index}`,
        Images: (row.Images ?? []).filter((name): name is string => Boolean(name)),
        ...(clearIdentity ? {SewProcessWorkStepID: '', SewProcessWorkID: ''} : {}),
    }));

const strip = (rows: StepRow[]): Array<Omit<StepRow, '__key'>> =>
    rows.map(({__key: _key, ...rest}) => rest);

const newStepKey = (): string => {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
    return `step-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
};

/**
 * 缝制工序详情表单。
 *
 * 版式照旧站 b9f7：基本信息（工艺名称 / 订单号 / 款号 / 款名称 / 创建日期 + 图片）
 * → 分检 / 修剪 / 缝制 / 检验四组工序 → 底部工时 / 基础工价合计。
 */
export const SewProcessWorkForm = React.forwardRef<SewProcessWorkFormApi, Props>(function SewProcessWorkForm(
    {view, detail, editing, copyMode},
    ref,
) {
    const {t} = usePageI18n(view);
    const {message} = App.useApp();

    const [name, setName] = useState(() => toStringOrEmpty(detail.SewProcessWorkName));
    const [image, setImage] = useState(() => toStringOrEmpty(detail.SewImage));
    const [steps, setSteps] = useState<Record<StepGroup, StepRow[]>>(() => ({
        FJStep: toStepRows(detail.FJStep, 'fj', copyMode),
        XJStep: toStepRows(detail.XJStep, 'xj', copyMode),
        SewStep: toStepRows(detail.SewStep, 'sew', copyMode),
        JYStep: toStepRows(detail.JYStep, 'jy', copyMode),
    }));

    /** 四组工序的序号跨组连续：任何一组增删后都重排一遍（旧站 getSortData） */
    const changeGroup = useCallback((field: StepGroup, rows: StepRow[]) => {
        setSteps((prev) => {
            const next: Record<StepGroup, StepRow[]> = {...prev, [field]: rows};
            let rowNo = 0;
            STEP_GROUPS.forEach((group) => {
                next[group.field] = next[group.field].map((row) => {
                    rowNo += 1;
                    return {...row, RowNo: rowNo};
                });
            });
            return next;
        });
    }, []);

    const deleteStepRow = useCallback(async (row: StepRow): Promise<boolean> => {
        const id = toStringOrEmpty(row.SewProcessWorkStepID);
        if (!id) return true;
        try {
            await sewProcessApi.delWorkStep(id);
            return true;
        } catch (error) {
            void message.error(ErrorMessage(error, t('删除工序失败')));
            return false;
        }
    }, [message, t]);

    const findStep = useCallback((rowId: string): {group: StepGroup; row: StepRow} | null => {
        for (const group of STEP_GROUPS) {
            const row = steps[group.field].find((item) => item.__key === rowId);
            if (row) return {group: group.field, row};
        }
        return null;
    }, [steps]);

    const updateStep = useCallback((rowId: string, values: Partial<StepRow>): StepRow | null => {
        const hit = findStep(rowId);
        if (!hit) return null;
        const merged = {...hit.row, ...values};
        if ('ND' in values || 'GJ' in values) {
            const testVal = calcTestVal(merged.ND, merged.GJ);
            if (testVal !== null) {
                merged.TestVal = testVal;
                merged.WorkQty = String(calcWorkQty(testVal));
            }
        }
        const rows = steps[hit.group].map((row) => (
            row.__key === rowId ? merged : row
        ));
        changeGroup(hit.group, rows);
        return merged;
    }, [changeGroup, findStep, steps]);

    const addStep = useCallback((group: StepGroup, afterRowId?: string): string | null => {
        const groupMeta = STEP_GROUPS.find((item) => item.field === group);
        if (!groupMeta) return null;
        const row = {...createStepRow(newStepKey()), SewProcessWorkID: copyMode ? '' : toStringOrEmpty(detail.SewProcessWorkID)};
        const rows = [...steps[group]];
        const anchor = afterRowId ? rows.findIndex((item) => item.__key === afterRowId) : -1;
        rows.splice(anchor >= 0 ? anchor + 1 : rows.length, 0, row);
        changeGroup(group, rows);
        return row.__key;
    }, [changeGroup, copyMode, detail.SewProcessWorkID, steps]);

    const removeStep = useCallback(async (rowId: string): Promise<boolean> => {
        const hit = findStep(rowId);
        if (!hit) return false;
        if (!(await deleteStepRow(hit.row))) return false;
        changeGroup(hit.group, steps[hit.group].filter((row) => row.__key !== rowId));
        return true;
    }, [changeGroup, deleteStepRow, findStep, steps]);

    /** 粘贴工序：按单据编码把另一条工序的四组明细搬过来（清主键） */
    const copyFrom = useCallback(async (sourceID: string) => {
        if (!sourceID) return;
        try {
            const source = await sewProcessApi.workInfo(sourceID);
            setSteps({
                FJStep: toStepRows(source.FJStep, 'fj-copy', true),
                XJStep: toStepRows(source.XJStep, 'xj-copy', true),
                SewStep: toStepRows(source.SewStep, 'sew-copy', true),
                JYStep: toStepRows(source.JYStep, 'jy-copy', true),
            });
            void message.success(t('复制成功'));
        } catch (error) {
            void message.error(ErrorMessage(error, t('复制失败')));
            throw new Error(ErrorMessage(error, t('复制失败')));
        }
    }, [message, t]);

    const totals = useMemo(() => {
        const all = [...steps.FJStep, ...steps.XJStep, ...steps.SewStep, ...steps.JYStep];
        const gs = all.reduce((sum, row) => sum + (Number(row.TestVal) || 0), 0);
        const gj = all.reduce((sum, row) => sum + (Number(row.GJ) || 0), 0);
        return {gs: gs.toFixed(2), gj: gj.toFixed(2)};
    }, [steps]);

    /** 单表分组的入参：四组按固定顺序排好，标题由分组行自己画 */
    const groups = useMemo<StepGroupData[]>(
        () => STEP_GROUPS.map((group) => ({
            field: group.field,
            label: group.label,
            rows: steps[group.field],
        })),
        [steps],
    );

    const save = useCallback(async () => {
        try {
            /** 标准产量由测试值反算，保存前统一写回；序号也在这里重排一次 */
            const normalize = (rows: StepRow[]): StepRow[] => rows.map((row) => ({
                ...row,
                WorkQty: String(calcWorkQty(row.TestVal)),
            }));
            const payload: SewProcessWork = {
                ...detail,
                SewProcessWorkName: name,
                SewImage: image,
                TotalGs: Number(totals.gs),
                TotalGj: Number(totals.gj),
                ...(copyMode ? {SewProcessWorkID: ''} : {}),
                FJStep: strip(normalize(steps.FJStep)),
                XJStep: strip(normalize(steps.XJStep)),
                SewStep: strip(normalize(steps.SewStep)),
                JYStep: strip(normalize(steps.JYStep)),
            };
            await sewProcessApi.workSave(payload);
            void message.success(t('保存成功'));
        } catch (error) {
            const text = ErrorMessage(error, t('保存失败'));
            void message.error(text);
            throw new Error(text);
        }
    }, [copyMode, detail, image, message, name, steps, t, totals]);

    useImperativeHandle(ref, () => ({
        save,
        copyFrom,
        allRows: () => [...steps.FJStep, ...steps.XJStep, ...steps.SewStep, ...steps.JYStep],
        state: () => ({name, image, steps}),
        setName,
        updateStep,
        addStep,
        removeStep,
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
        {key: 'OrderCode', label: t('订单号'), children: toStringOrEmpty(detail.OrderCode)},
        {key: 'StyleCode', label: t('款号'), children: toStringOrEmpty(detail.StyleCode)},
        {key: 'ProductName', label: t('款名称'), children: toStringOrEmpty(detail.ProductName)},
        {key: 'CreateTime', label: t('创建日期'), children: toStringOrEmpty(detail.CreateTime)},
    ], [detail, t]);

    return (
        <div>
            <Card size="small" title={t('基本信息')} styles={CARD_STYLES} style={{marginBottom: 12}}>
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
                        <div style={{display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8}}>
                            <span style={{flexShrink: 0}}>{t('工艺名称')}：</span>
                            <Input
                                style={{width: 360}}
                                disabled={!editing}
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                            />
                        </div>
                        <Descriptions
                            size="small"
                            column={{xs: 1, sm: 2, md: 2, lg: 4}}
                            colon={false}
                            items={infoItems}
                        />
                    </div>
                </div>
            </Card>

            <Card
                size="small"
                title={t('工序明细')}
                styles={{...CARD_STYLES, body: {padding: 0}}}
                style={{marginBottom: 12, overflow: 'hidden'}}
            >
                <StepTable
                    groups={groups}
                    onChange={changeGroup}
                    onDelete={deleteStepRow}
                    editable={editing}
                />
                <div style={{color: 'red', textAlign: 'center', padding: '8px 0'}}>
                    {t('工时合计')}：{totals.gs} {t('基础工价合计')}：{totals.gj}
                </div>
            </Card>
        </div>
    );
});
