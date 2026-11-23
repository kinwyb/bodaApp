/**
 * 工艺包 BOM 矩阵编辑弹窗（C# Views/Dialog/V0375/BomMatrixForm）。
 *
 * 与 V0354 的编辑弹窗共用下半部分（`BomMatrixView isEditMode`）与选择控件，差别在上半部分：
 * 这里只有**一组产成品物料**（3 开头特征件），没有包装成品 / 产成品两组，也没有自动铺第 10 行。
 *
 * 打开时拿页面转出来的矩阵（record，已归一成 PackBomMatrix），按 C# SetBomMatrix 的顺序：
 * 回查物料档案补展示字段 → 按物料的颜色 / 尺码辅助属性重算配色 / 配码的列 → 逐行回查子项物料档案
 * 补规格 / 型号 / 版本 / 单位。保存：校验（./bomMatrixValidation）→ 装配（./bomMatrixPayload）→
 * plmBomMatrixApi.save → 按返回主键重取详情。复制：克隆当前内容、生效日期重置为今天、清掉身份，
 * 保存即新的一份。
 */

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Divider, Form, Input, Modal, Spin} from 'antd';
import {CopyOutlined, SaveOutlined} from '@ant-design/icons';
import {BomMatrixView, type BomMatrixViewApi} from '@/components/nc/bomMatrix';
import {type BomMatrixSection, DEFAULT_BOM_MATRIX_SECTION} from '@/components/nc/bomMatrix/sections.ts';
import {
    type BomMatrixCellIssueMap,
    cellIssueKey,
    toCellIssueMap,
} from '@/components/nc/bomMatrix/cellIssues.ts';
import {rebuildColorMatch, rebuildSizeMatch} from '@/components/nc/bomMatrix/match.ts';
import {BOMMATRIX_COLOR_VFREE_FIELD, BOMMATRIX_SIZE_VFREE_FIELD} from '@/components/nc/bomMatrix/common.ts';
import {primeUseVFrees} from '@/components/nc/bomMatrix/vfreeCache.ts';
import MaterialSelect from '@/components/nc/materialSelect.tsx';
import ProjectSelect from '@/components/nc/projectSelect.tsx';
import ConvertSelect from '@/components/nc/convertSelect.tsx';
import {putConverts} from '@/components/nc/convertCache.ts';
import type {NCMaterial, NCMaterialConvert, NCMaterialVFree} from '@/api/schemas/nc/NCMaterial.ts';
import type {NCProject} from '@/api/schemas/nc/NCBase.ts';
import type {PackBomMatrix, PackBomMatrixDetail} from '@/api/schemas/nc/bomMatrix.ts';
import {ncMaterialApi} from '@/api/modules/nc/material.ts';
import {plmBomMatrixApi} from '@/api/modules/plm/bomMatrix.ts';
import {ErrorMessage} from '@/api/request.ts';
import {isBlank, now, toStringOrEmpty} from '@/utils';
import {createPageTranslator} from '@/i18n';
import {useLocale} from '@/i18n/context';
import {useUIBridgeDialog} from '@/pages/agent/ui-bridge';
import {validateBomMatrix} from './bomMatrixValidation.ts';
import {buildBomMatrix} from './bomMatrixPayload.ts';
import {
    type BomMatrixEditBridgeContext,
    type BomMatrixFormField,
    createBomMatrixEditBridge,
    MATERIAL_FIELDS,
} from './bomMatrixEditBridge.ts';
import './bomMatrixEdit.css';

const t = createPageTranslator('V0277_V0375');

export type BomMatrixEditProps = {
    open: boolean;
    /** 所属页面的 view（弹窗桥按它找「这一页上打开的是哪个弹窗」） */
    view: string;
    /** 当前物料转出来的矩阵（页面的 focusedBom，已归一成 PackBomMatrix） */
    record: PackBomMatrix | null;
    /** 保存成功后的通知（参数是落库后的 BomMatrixID），页面拿它刷新矩阵 */
    onSaved?: (matrixID: string) => void;
    onClose: () => void;
};

/** 校验弹窗最多列几条，剩下的交给表格里的红格子 */
const MAX_SHOWN_MESSAGES = 8;

/** 字典项 → 列名（去空去重，与 V0354 同一口径） */
function toSortNames(items: NCMaterialVFree[] | undefined): string[] {
    const names: string[] = [];
    (items ?? []).forEach((item) => {
        const name = toStringOrEmpty(item.name).trim();
        if (!name || names.includes(name)) return;
        names.push(name);
    });
    return names;
}

/** 按物料取颜色 / 尺码字典（配色 / 配码的列） */
async function fetchSorts(materialVID: string): Promise<{
    colors: string[]; sizes: string[]; colorItems: NCMaterialVFree[]; sizeItems: NCMaterialVFree[];
}> {
    const [colors, sizes] = await Promise.all([
        ncMaterialApi.vfree({fieldName: BOMMATRIX_COLOR_VFREE_FIELD, pkMaterial: materialVID}),
        ncMaterialApi.vfree({fieldName: BOMMATRIX_SIZE_VFREE_FIELD, pkMaterial: materialVID}),
    ]);
    return {
        colors: toSortNames(colors.data),
        sizes: toSortNames(sizes.data),
        colorItems: colors.data ?? [],
        sizeItems: sizes.data ?? [],
    };
}

const BomMatrixEdit: React.FC<BomMatrixEditProps> = ({open, view, record, onSaved, onClose}) => {
    const {message, modal} = App.useApp();
    const {locale} = useLocale();
    const [form] = Form.useForm<Record<string, unknown>>();
    const [activeKey, setActiveKey] = useState<string>(DEFAULT_BOM_MATRIX_SECTION);
    const matrixRef = useRef<BomMatrixViewApi | null>(null);

    /** 这份矩阵在库里的主键：编辑打开时来自 record，保存成功后换成接口返回的 */
    const [recordID, setRecordID] = useState<string>(toStringOrEmpty(record?.PackBomMatrixID));
    /** 复制态：复制后到下一次保存成功之前，身份是空的（保存即新的一份），复制按钮禁用 */
    const [copied, setCopied] = useState(false);

    /** 弹窗用的底稿（record + 档案回填 + 重算的颜色尺码列）；null = 还没就绪 */
    const [baseMatrix, setBaseMatrix] = useState<PackBomMatrix | null>(null);
    /** 换底稿（打开 / 复制 / 保存后重取）时换 key，让三张表按新底稿重铺 */
    const [matrixKey, setMatrixKey] = useState(0);
    const [loadingBase, setLoadingBase] = useState(true);
    const [baseFailed, setBaseFailed] = useState(false);
    const [saving, setSaving] = useState(false);
    const [cellIssues, setCellIssues] = useState<BomMatrixCellIssueMap>({});
    /** 颜色 / 尺码字典原项（名称 → 编码）：桥写色号 / 尺码系数时按名查编码 */
    const [sortDict, setSortDict] = useState<{colorItems: NCMaterialVFree[]; sizeItems: NCMaterialVFree[]} | null>(null);
    const baseSeqRef = useRef(0);

    const packMaterialVID = Form.useWatch('PackMaterialVID', form);
    const packMaterialCode = Form.useWatch('PackMaterialCode', form);
    const hasMaterial = !isBlank(packMaterialVID) || !isBlank(packMaterialCode);
    const canEditMatrix = hasMaterial;

    const handleCellChange = useCallback((section: BomMatrixSection, rowKey: string, field: string) => {
        setCellIssues((prev) => {
            const key = cellIssueKey(section, rowKey, field);
            if (!(key in prev)) return prev;
            const next = {...prev};
            delete next[key];
            return next;
        });
    }, []);

    /** 物料属性 → 表单字段（与 itemView 的 applyMaterial 同一口径） */
    const applyMaterialFields = useCallback((material: NCMaterial, options?: {keepUnits?: boolean}) => {
        const convert = material.materialconvert?.[0];
        putConverts(toStringOrEmpty(material.pk_material), material.materialconvert);
        const fields: Record<string, unknown> = {
            PackMaterialVID: material.pk_material,
            PackMaterialCode: material.code,
            PackMaterialName: material.name,
            PackMaterialVersion: toStringOrEmpty(material.version),
            PackMaterialSpec: material.materialspec,
            PackMaterialModel: material.materialtype,
            CMeasure: material.measdoc,
            CMeasureid: material.pk_measdoc,
        };
        if (!options?.keepUnits) {
            fields.Cassmeasure = convert?.measdoc ?? material.measdoc;
            fields.Cassmeasureid = convert?.pk_measdoc ?? material.pk_measdoc;
            fields.VChangerate = convert?.measrate ?? '1/1';
        }
        form.setFieldsValue(fields);
    }, [form]);

    /**
     * 铺底稿：回查物料档案 + 重算颜色尺码列 + 逐行回查子项物料档案。
     * 对应 C# SetBomMatrix → setMaterial → subView.SetBomMatrix(matrix, true)。
     */
    const loadBase = useCallback(async (source: PackBomMatrix, quiet = false) => {
        const seq = ++baseSeqRef.current;
        if (!quiet) setLoadingBase(true);
        setBaseFailed(false);
        try {
            const materialVID = toStringOrEmpty(source.PackMaterialVID).trim();
            // ① 物料档案（补版本 / 规格 / 型号 / 主单位，登记换算单位与辅助属性缓存）
            let material: NCMaterial | undefined;
            if (materialVID) {
                const list = (await ncMaterialApi.query({materialPK: materialVID})).data ?? [];
                material = list.find((item) => toStringOrEmpty(item.pk_material) === materialVID) ?? list[0];
                if (material) {
                    applyMaterialFields(material, {keepUnits: true});
                    primeUseVFrees([materialVID]);
                }
            }
            if (seq !== baseSeqRef.current) return;
            // 记录里的单位 / 项目优先（C# SetBomMatrix 用 bomMatrix 的值覆盖档案带出的）
            form.setFieldsValue({
                PackMaterialVID: source.PackMaterialVID,
                PackMaterialCode: source.PackMaterialCode,
                PackMaterialName: source.PackMaterialName,
                CMeasure: source.CMeasure ?? material?.measdoc,
                CMeasureid: source.CMeasureid ?? material?.pk_measdoc,
                Cassmeasure: source.Cassmeasure,
                Cassmeasureid: source.Cassmeasureid,
                VChangerate: source.VChangerate,
                ProjectCode: source.ProjectCode,
                ProjectID: source.ProjectID,
            });

            // ② 颜色 / 尺码列（按物料辅助属性重算，C# edit=true 总是重算）
            let sorts = {colors: [] as string[], sizes: [] as string[], colorItems: [] as NCMaterialVFree[], sizeItems: [] as NCMaterialVFree[]};
            if (materialVID) {
                sorts = await fetchSorts(materialVID);
                if (seq !== baseSeqRef.current) return;
                setSortDict({colorItems: sorts.colorItems, sizeItems: sorts.sizeItems});
                if (sorts.colors.length === 0) void message.warning(t('产成品颜色属性获取异常'));
                if (sorts.sizes.length === 0) void message.warning(t('产成品尺码属性获取异常'));
            }

            // ③ 逐行回查子项物料档案，补规格 / 型号 / 版本 / 单位 / 换算率
            const detail = source.Detail ?? [];
            const vids = [...new Set(detail.map((row) => toStringOrEmpty(row.MaterialVID).trim()).filter((v) => v !== ''))];
            const archives = await Promise.all(vids.map(async (vid) => {
                const list = (await ncMaterialApi.query({materialPK: vid})).data ?? [];
                const hit = list.find((item) => toStringOrEmpty(item.pk_material) === vid) ?? list[0];
                if (hit) putConverts(vid, hit.materialconvert);
                return [vid, hit] as const;
            }));
            if (seq !== baseSeqRef.current) return;
            primeUseVFrees(vids);
            const archiveByVID = new Map(archives);
            const enriched = detail.map((row) => {
                const archive = archiveByVID.get(toStringOrEmpty(row.MaterialVID).trim());
                if (!archive) return row;
                const convert = (archive.materialconvert ?? []).find(
                    (item) => toStringOrEmpty(item.pk_measdoc) === toStringOrEmpty(row.Cassmeasureid),
                );
                return {
                    ...row,
                    MaterialSpec: archive.materialspec,
                    MaterialType: archive.materialtype,
                    MaterialVersion: toStringOrEmpty(archive.version),
                    CMeasureid: archive.pk_measdoc,
                    CMeasure: archive.measdoc,
                    ...(convert ? {
                        VChangerate: convert.measrate,
                        Cassmeasureid: convert.pk_measdoc,
                        Cassmeasure: convert.measdoc,
                    } : {}),
                } as PackBomMatrixDetail;
            });

            setBaseMatrix({...source, Detail: enriched, ColorSort: sorts.colors, SizeSort: sorts.sizes});
            setRecordID(toStringOrEmpty(source.PackBomMatrixID));
            setMatrixKey((key) => key + 1);
        } catch (err) {
            if (seq !== baseSeqRef.current) return;
            setBaseFailed(true);
            void message.error(ErrorMessage(err, t('矩阵底稿加载失败')));
        } finally {
            if (seq === baseSeqRef.current) setLoadingBase(false);
        }
    }, [applyMaterialFields, form, message]);

    /*
     * 加载放在 effect 里，只有「打开」这一个触发点（弹窗由页面用 key 重挂载）。
     * oxlint 的 set-state-in-effect 是对「effect 里调 async 加载函数」的误判：
     * setState 都在 await 之后（请求落地），与 V0354 的 loadDetail 同一情况。
     */
    useEffect(() => {
        if (!open) {
            baseSeqRef.current += 1;
            return;
        }
        if (!record) return;
        void loadBase(record);
    }, [open, record, loadBase]);

    const retryBase = useCallback(() => {
        if (record) void loadBase(record);
    }, [record, loadBase]);

    /** 界面上选物料：只认特征件（C# FilterMaterial），选中后重算颜色尺码列 */
    const applyMaterialFromSelect = useCallback((material: NCMaterial) => {
        if (!material.IsFeature) {
            void message.error(t('请选择特征件'));
            return;
        }
        const materialVID = toStringOrEmpty(material.pk_material);
        if (materialVID && materialVID === toStringOrEmpty(form.getFieldValue('PackMaterialVID'))) return;
        applyMaterialFields(material);
        void (async () => {
            try {
                const sorts = await fetchSorts(materialVID);
                setSortDict({colorItems: sorts.colorItems, sizeItems: sorts.sizeItems});
                // 换物料只换列，不动明细行（用户填的行保留）
                setBaseMatrix((prev) => (prev ? {...prev, ColorSort: sorts.colors, SizeSort: sorts.sizes} : prev));
                if (sorts.colors.length === 0) void message.warning(t('产成品颜色属性获取异常'));
                if (sorts.sizes.length === 0) void message.warning(t('产成品尺码属性获取异常'));
            } catch (err) {
                void message.error(ErrorMessage(err, t('产成品的颜色 / 尺码清单加载失败')));
            }
        })();
    }, [applyMaterialFields, form, message]);

    const clearMaterial = useCallback(() => {
        form.setFieldsValue({
            PackMaterialVID: undefined, PackMaterialName: undefined, PackMaterialVersion: undefined,
            PackMaterialSpec: undefined, PackMaterialModel: undefined,
            CMeasure: undefined, CMeasureid: undefined,
            Cassmeasure: undefined, Cassmeasureid: undefined, VChangerate: undefined,
        });
        setSortDict(null);
        setBaseMatrix((prev) => (prev ? {...prev, ColorSort: [], SizeSort: []} : prev));
    }, [form]);

    const applyConvert = useCallback((convert: NCMaterialConvert) => {
        form.setFieldsValue({
            Cassmeasure: convert.measdoc,
            Cassmeasureid: convert.pk_measdoc,
            VChangerate: convert.measrate,
        });
    }, [form]);

    const applyProject = useCallback((project: NCProject) => {
        form.setFieldsValue({ProjectID: project.pk_project, ProjectCode: project.project_name});
    }, [form]);

    const clearProject = useCallback(() => {
        form.setFieldsValue({ProjectID: undefined, ProjectCode: undefined});
    }, [form]);

    const matrix = useMemo<PackBomMatrix>(() => baseMatrix ?? {}, [baseMatrix]);

    const readMatrixRows = useCallback((section: BomMatrixSection) => matrixRef.current?.readRows(section) ?? [], []);
    const readMatrixGrid = useCallback((section: BomMatrixSection) => matrixRef.current?.readGrid(section) ?? null, []);

    const detailReady = useCallback(() => !loadingBase && !baseFailed, [loadingBase, baseFailed]);

    const fieldLock = useCallback((): string | null => {
        if (loadingBase) return '矩阵底稿还在加载：加载完会整体覆盖一次，改了也留不住';
        if (baseFailed) return '矩阵底稿没加载出来：先点表格位置的「重试」，否则改了会被覆盖';
        return null;
    }, [loadingBase, baseFailed]);

    const matrixEditLock = useCallback((): string | null => {
        if (!hasMaterial) return '还没选物料：先 form.set PackMaterialCode（它决定下方三张表能不能编）';
        return fieldLock();
    }, [hasMaterial, fieldLock]);

    const readValueOptions = useCallback((kind: 'color' | 'size'): Array<{name: string; id: string}> => {
        const dict = new Map<string, string>();
        const items = kind === 'color' ? sortDict?.colorItems : sortDict?.sizeItems;
        (items ?? []).forEach((item) => {
            const name = toStringOrEmpty(item.name).trim();
            if (name) dict.set(name, toStringOrEmpty(item.pk_defdoc));
        });
        if (dict.size === 0) {
            const matches = kind === 'color' ? matrix.ColorMatch : matrix.SizeMatch;
            Object.values(matches ?? {}).forEach((cells) => {
                Object.values(cells ?? {}).forEach((cell) => {
                    const c = cell as Record<string, unknown>;
                    const name = toStringOrEmpty(kind === 'color' ? c.VFree6Name : c.VFree7Name).trim();
                    if (name) dict.set(name, toStringOrEmpty(kind === 'color' ? c.VFree6 : c.VFree7));
                });
            });
        }
        return [...dict.entries()].map(([name, id]) => ({name, id}));
    }, [sortDict, matrix]);

    /** 保存前准备：校验 → 装配（顺序照 C# saveBtn） */
    const prepareSave = useCallback(async (): Promise<
        {kind: 'invalid'; messages: string[]} | {kind: 'ready'; payload: PackBomMatrix}
    > => {
        const blocked = fieldLock();
        if (blocked) return {kind: 'invalid', messages: [blocked]};
        const values = form.getFieldsValue();
        const detailRows = readMatrixRows('items');
        const check = await validateBomMatrix({values, detail: detailRows});
        if (!check.ok) {
            setCellIssues(toCellIssueMap(check.issues));
            return {kind: 'invalid', messages: check.messages};
        }
        setCellIssues({});
        const payload = buildBomMatrix({
            base: matrix,
            values,
            detail: detailRows,
            colorRows: readMatrixRows('colors'),
            sizeRows: readMatrixRows('sizes'),
            colorSort: matrix.ColorSort,
            sizeSort: matrix.SizeSort,
            matrixID: recordID,
            keepIdentity: !isBlank(recordID),
        });
        return {kind: 'ready', payload};
    }, [fieldLock, form, readMatrixRows, matrix, recordID]);

    /** 落库：拿回 BomMatrixID（C# 返回后 ToUpper） */
    const persist = useCallback(async (payload: PackBomMatrix): Promise<{ok: true; id: string} | {ok: false; message: string}> => {
        try {
            const result = await plmBomMatrixApi.save(payload);
            const id = toStringOrEmpty(result.data).trim().toUpperCase();
            if (!id) return {ok: false, message: '保存已提交，但接口没有返回 BomMatrixID，无法重新载入这份矩阵（请刷新确认）'};
            return {ok: true, id};
        } catch (err) {
            return {ok: false, message: ErrorMessage(err, '矩阵保存失败')};
        }
    }, []);

    /** 保存成功后：记主键 → 按新主键重取详情（补明细主键 / 版本） */
    const acceptSaved = useCallback(async (id: string) => {
        setRecordID(id);
        setCopied(false);
        setCellIssues({});
        try {
            const fresh = await plmBomMatrixApi.info(id);
            if (fresh.data) await loadBase(fresh.data, true);
        } catch {
            // 重取失败不拦保存成功：主键已拿到，下次打开会重新取
        }
        onSaved?.(id);
    }, [loadBase, onSaved]);

    const handleSave = useCallback(async () => {
        if (saving) return;
        setSaving(true);
        try {
            const prepared = await prepareSave();
            if (prepared.kind === 'invalid') {
                const rest = prepared.messages.length - MAX_SHOWN_MESSAGES;
                modal.warning({
                    title: t('保存校验没通过'),
                    width: 560,
                    okText: t('知道了'),
                    content: (
                        <div>
                            <ul className="bom-matrix-edit-errors">
                                {prepared.messages.slice(0, MAX_SHOWN_MESSAGES).map((item) => <li key={item}>{item}</li>)}
                            </ul>
                            {rest > 0 && (
                                <div className="bom-matrix-edit-errors-more">
                                    {t('还有')} {rest} {t('处没列出来，见表格里标红的格子')}
                                </div>
                            )}
                        </div>
                    ),
                });
                return;
            }
            const saved = await persist(prepared.payload);
            if (!saved.ok) {
                void message.error(t(saved.message));
                return;
            }
            await acceptSaved(saved.id);
            void message.success(t('保存成功'));
        } finally {
            setSaving(false);
        }
    }, [saving, prepareSave, modal, persist, acceptSaved, message]);

    /** 复制：克隆当前内容（含未保存编辑），生效日期重置为今天，清掉身份（C# CopyBomMatrix） */
    const handleCopy = useCallback(() => {
        const items = readMatrixRows('items') as PackBomMatrixDetail[];
        const colorRows = readMatrixRows('colors');
        const sizeRows = readMatrixRows('sizes');
        const clone: PackBomMatrix = {
            ...matrix,
            PackBomMatrixID: undefined,
            MatrixVersion: undefined,
            Detail: items.map((row) => ({...row, BeginDate: now()})),
            ColorMatch: rebuildColorMatch(colorRows, matrix.ColorSort ?? []),
            SizeMatch: rebuildSizeMatch(sizeRows, matrix.SizeSort ?? []),
        };
        setBaseMatrix(clone);
        setRecordID('');
        setCopied(true);
        setCellIssues({});
        setMatrixKey((key) => key + 1);
        void message.info(t('已复制为新矩阵：保存后才会入库'));
    }, [matrix, readMatrixRows, message]);

    /** 保存（界面桥 form.submit 走这里，与界面保存同一条路，不弹确认框） */
    const submit = useCallback(async (): Promise<{ok: boolean; message: string}> => {
        const prepared = await prepareSave();
        if (prepared.kind === 'invalid') return {ok: false, message: prepared.messages.join('；')};
        const saved = await persist(prepared.payload);
        if (!saved.ok) return {ok: false, message: saved.message};
        await acceptSaved(saved.id);
        const {payload} = prepared;
        return {
            ok: true,
            message: `已保存（BomMatrixID ${saved.id}；明细 ${payload.Detail?.length ?? 0} 行、` +
                `颜色 ${Object.keys(payload.ColorMatch ?? {}).length} 个、尺码 ${Object.keys(payload.SizeMatch ?? {}).length} 个），弹窗已按新主键重新载入`,
        };
    }, [prepareSave, persist, acceptSaved]);

    const formErrors = useCallback(() => (baseFailed ? ['矩阵底稿没加载出来，下方三张表当前不可用（让用户点「重试」）'] : []), [baseFailed]);

    const bridgeContext = useMemo<BomMatrixEditBridgeContext>(() => ({
        title: 'BOM矩阵',
        recordId: recordID || null,
        form,
        isReady: detailReady,
        fieldLock,
        applyMaterial: applyMaterialFromSelect,
        applyConvert,
        applyProject,
        matrixReadable: detailReady,
        matrix,
        activeKey,
        setActiveKey,
        readRows: readMatrixRows,
        readGrid: readMatrixGrid,
        matrixEditLock,
        readValueOptions,
        formErrors,
        submit,
        close: onClose,
    }), [
        recordID, form, detailReady, fieldLock, applyMaterialFromSelect, applyConvert, applyProject,
        matrix, activeKey, readMatrixRows, readMatrixGrid, matrixEditLock, readValueOptions, formErrors, submit, onClose,
    ]);

    const dialogBridge = useMemo(() => createBomMatrixEditBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeDialog(view, dialogBridge, open);

    const renderControl = useCallback((field: BomMatrixFormField) => {
        if (field.material) {
            return <MaterialSelect onSelect={applyMaterialFromSelect} onClear={clearMaterial} filter={['3']}/>;
        }
        if (field.convert) {
            return <ConvertSelect materialVID={toStringOrEmpty(packMaterialVID)} onSelect={applyConvert}/>;
        }
        if (field.project) {
            return <ProjectSelect onSelect={applyProject} onClear={clearProject}/>;
        }
        return <Input disabled={field.readOnly}/>;
    }, [applyMaterialFromSelect, clearMaterial, applyConvert, packMaterialVID, applyProject, clearProject]);

    return (
        <Modal
            open={open}
            title={t('BOM矩阵')}
            width={'80%'}
            onCancel={onClose}
            footer={null}
            destroyOnHidden
            className="bom-matrix-edit"
            mask={{closable: false, blur: true}}
        >
            <div className="bom-matrix-edit-toolbar">
                <Button type="text" className="bom-matrix-edit-action" icon={<SaveOutlined/>}
                        loading={saving} disabled={saving}
                        onClick={() => void handleSave()}>{t('保存')}</Button>
                <Divider orientation="vertical" className="bom-matrix-edit-divider"/>
                <Button type="text" className="bom-matrix-edit-action" icon={<CopyOutlined/>}
                        disabled={!hasMaterial || copied}
                        title={copied ? t('复制后保存成功才可用') : undefined}
                        onClick={handleCopy}>{t('复制')}</Button>
            </div>

            <Form
                form={form}
                initialValues={(record ?? {}) as Record<string, unknown>}
                layout="horizontal"
                labelCol={{flex: locale === 'zh-CN' ? '72px' : '120px'}}
                colon={false}
                size="small"
                className="bom-matrix-edit-form"
            >
                <section className="bom-matrix-group">
                    <div className="bom-matrix-group-title">{t('产成品物料')}</div>
                    <div className="bom-matrix-fields">
                        {/* 隐藏关联键：必须注册成 Form.Item，Form.useWatch / getFieldsValue 才读得到 */}
                        <Form.Item name="PackMaterialVID" hidden><Input/></Form.Item>
                        <Form.Item name="CMeasureid" hidden><Input/></Form.Item>
                        <Form.Item name="Cassmeasureid" hidden><Input/></Form.Item>
                        <Form.Item name="ProjectID" hidden><Input/></Form.Item>
                        {MATERIAL_FIELDS.map((field) => (
                            <Form.Item key={field.id} name={field.id} label={t(field.label)}>
                                {renderControl(field)}
                            </Form.Item>
                        ))}
                    </div>
                </section>
            </Form>

            <div className="bom-matrix-edit-table">
                {loadingBase ? (
                    <div className="bom-matrix-edit-loading">
                        <Spin/>
                        <span>{t('正在加载矩阵底稿…')}</span>
                    </div>
                ) : baseFailed ? (
                    <div className="bom-matrix-edit-loading">
                        <span>{t('矩阵底稿没加载出来，表格暂时不可用')}</span>
                        <Button size="small" onClick={retryBase}>{t('重试')}</Button>
                    </div>
                ) : (
                    <>
                        <BomMatrixView
                            key={matrixKey}
                            ref={matrixRef}
                            bomMatrix={matrix}
                            isEditMode={canEditMatrix}
                            activeKey={activeKey}
                            onActiveKeyChange={setActiveKey}
                            cellIssues={cellIssues}
                            onCellChange={handleCellChange}
                        />
                        {!canEditMatrix && (
                            <div className="bom-matrix-edit-mask">{t('请先选择产成品的物料，再编辑子项明细')}</div>
                        )}
                    </>
                )}
            </div>
        </Modal>
    );
};

export default BomMatrixEdit;
