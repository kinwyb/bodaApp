/**
 * V0277_V0375 工艺包 BOM 矩阵（C# Views/V0277/V0375）。
 *
 * 布局照原系统：上方左右分栏（左工艺包表 / 右工艺包物料表），下方 BOM 矩阵视图
 * （子项物料 / 配色 / 配码 + 发布情况四个标签页）。两级从属：
 * 选工艺包 → 物料表换；选物料 → 按 MaterialType 调 convertBom（织造 / 染色 / 缝制）→ 矩阵换。
 *
 * 复用：矩阵三张表用共享 `BomMatrixView`，发布用 `MatrixPushModal` / `MatrixPushView`，
 * 选择控件用 MaterialSelect / ProjectSelect / ConvertSelect。PLM 接口在边界归一成
 * PackBomMatrix（见 api/modules/plm/bomMatrix.ts），所以这里与 V0354 用的是同一套形状。
 *
 * 界面桥声明全在 ./bridged.ts；本文件只把当前状态交出去。
 */

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Button, Form, Input, Spin, Splitter, type TabsProps} from 'antd';
import {SearchOutlined} from '@ant-design/icons';
import type {ViewPageProps} from '@/pages/types.ts';
import {PageBreadcrumb} from '@/components/PageBreadcrumb.tsx';
import {CommandBar} from '@/components/CommandBar';
import {
    FilterTable,
    type FilterTableApi,
    type GridTableMenuConfig,
    type GridTableSelectedRowChangeInfo,
} from '@/components/grid-table';
import {BomMatrixView, type BomMatrixViewApi} from '@/components/nc/bomMatrix';
import {type BomMatrixSection, DEFAULT_BOM_MATRIX_SECTION} from '@/components/nc/bomMatrix/sections.ts';
import MatrixPushModal, {type MatrixPushApi} from '@/components/nc/matrixPushModal.tsx';
import MatrixPushView from '@/components/nc/matrixPushView.tsx';
import type {PackBomMatrix, PackBomMatrixRule} from '@/api/schemas/nc/bomMatrix.ts';
import {type ProcessPack, type StyleMaterial} from '@/api/schemas/plm/processPack.ts';
import {processPackApi, type ProcessPackListReq} from '@/api/modules/plm/processPack.ts';
import {plmBomMatrixApi} from '@/api/modules/plm/bomMatrix.ts';
import {ErrorMessage} from '@/api/request.ts';
import {isBlank, toNumberOrZero, toStringOrEmpty} from '@/utils';
import {emitActiveUIEvent, useUIBridgeHost} from '@/pages/agent/ui-bridge';
import {MATERIAL_COLUMNS, PACK_COLUMNS} from './columns';
import {useProcessPackBomCommands, type ProcessPackBomCommandContext} from './command';
import {
    createProcessPackBomBridge,
    type PackListResult,
    type ProcessPackBomBridgeContext,
} from './bridged';
import BomMatrixEdit from './models/bomMatrixEdit';
import SettingNCMaterial from './models/settingNCMaterial';
import {createPageTranslator} from '@/i18n';
import './index.css';

const t = createPageTranslator('V0277_V0375');

/** 第四个标签页（发布情况）的 key：页面追加在共享三张表后面 */
const PUSH_RULE_SECTION = 'pushRules';
/** 等一次列表请求落地的兜底时长 */
const LIST_REQUEST_TIMEOUT_MS = 12000;

const ProcessPackBomMatrixPage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {message, modal} = App.useApp();

    // ---- 查询与工艺包主表 ----
    const [query, setQuery] = useState<ProcessPackListReq>({});
    const [form] = Form.useForm<{StyleCode?: string}>();
    const [packs, setPacks] = useState<ProcessPack[]>([]);
    const [packsLoading, setPacksLoading] = useState(false);
    const packsTableRef = useRef<FilterTableApi | null>(null);
    const selectedPackRef = useRef<ProcessPack | null>(null);

    // ---- 工艺包物料表 ----
    const [materials, setMaterials] = useState<StyleMaterial[]>([]);
    const [materialsLoading, setMaterialsLoading] = useState(false);
    const materialsTableRef = useRef<FilterTableApi | null>(null);
    const selectedMaterialRef = useRef<StyleMaterial | null>(null);
    const currentPackIDRef = useRef('');
    const loadingPackIDRef = useRef('');
    /** 物料表当前属于哪个工艺包（落地标记，桥的 packs.select 等它） */
    const materialsLandIDRef = useRef('');

    // ---- BOM 矩阵（下方视图）----
    const [focusedBom, setFocusedBom] = useState<PackBomMatrix | null>(null);
    const focusedBomRef = useRef<PackBomMatrix>({});
    const [matrixLoading, setMatrixLoading] = useState(false);
    const [rules, setRules] = useState<PackBomMatrixRule[]>([]);
    const matrixRef = useRef<BomMatrixViewApi | null>(null);
    const [activeKey, setActiveKey] = useState<string>(DEFAULT_BOM_MATRIX_SECTION);
    const currentMaterialKeyRef = useRef('');
    const loadingMaterialKeyRef = useRef('');
    /** 矩阵当前属于哪个物料（落地标记，桥的 materials.select 等它） */
    const matrixLandIDRef = useRef('');

    // ---- 弹窗 ----
    const [formOpen, setFormOpen] = useState(false);
    const [formKey, setFormKey] = useState(0);
    const [pushOpen, setPushOpen] = useState(false);
    const [pushMatrixID, setPushMatrixID] = useState('');
    const [pushLabel, setPushLabel] = useState('');
    const [settingOpen, setSettingOpen] = useState(false);
    const [settingMaterial, setSettingMaterial] = useState<StyleMaterial | null>(null);

    /** 一次列表请求的等待者（query.set 等请求落地再回执） */
    const pendingListRef = useRef<((result: PackListResult) => void) | null>(null);
    const loadedAtRef = useRef<number | undefined>(undefined);
    const settleList = useCallback((result: PackListResult) => {
        const settle = pendingListRef.current;
        pendingListRef.current = null;
        settle?.(result);
    }, []);

    /** 加载工艺包列表（query 驱动；款号为空不查，与原系统一致） */
    const loadPacks = useCallback(async () => {
        const styleCode = toStringOrEmpty(query.StyleCode).trim();
        if (!styleCode) {
            settleList({ok: false, rows: 0});
            return;
        }
        let snapshot: PackListResult = {ok: true, rows: 0};
        setPacksLoading(true);
        try {
            const result = await processPackApi.list({StyleCode: styleCode, AllVersion: true});
            const rows = result.data ?? [];
            snapshot = {ok: true, rows: rows.length};
            // 换了一批工艺包：下游物料 / 矩阵 / 选中全部清掉
            setMaterials([]);
            setFocusedBom(null);
            focusedBomRef.current = {};
            setRules([]);
            selectedPackRef.current = null;
            selectedMaterialRef.current = null;
            materialsLandIDRef.current = '';
            matrixLandIDRef.current = '';
            currentPackIDRef.current = '';
            currentMaterialKeyRef.current = '';
            setPacks(rows);
            // 工艺包列表真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
        } catch (err) {
            snapshot = {ok: false, rows: 0};
            void message.error(ErrorMessage(err, t('数据加载失败')));
        } finally {
            setPacksLoading(false);
            settleList(snapshot);
        }
    }, [query, message, settleList]);

    /*
     * oxlint 会为 `void loadPacks()` 报一条 set-state-in-effect：那是静态分析对
     * 「effect 里调 async 加载函数」的误判 —— setState 都在 await 之后（请求落地），
     * 不是渲染期的级联更新。与 V0354 的 loadData 同一情况。
     */
    useEffect(() => {
        void loadPacks();
    }, [loadPacks]);

    /** 工艺包数据落地后选中第一行（右侧物料跟着换） */
    useEffect(() => {
        const key = toStringOrEmpty(packs[0]?.ProcessPackID);
        if (!key) return;
        packsTableRef.current?.selectRowsByKeys([key]);
    }, [packs]);

    /** 加载某工艺包的物料（C# ProcessPackInfo；缝制行部件名补「成衣」） */
    const loadMaterials = useCallback(async (packID?: string) => {
        const id = toStringOrEmpty(packID);
        if (!id || id === currentPackIDRef.current || id === loadingPackIDRef.current) return;
        loadingPackIDRef.current = id;
        setMaterialsLoading(true);
        setFocusedBom(null);
        focusedBomRef.current = {};
        setRules([]);
        selectedMaterialRef.current = null;
        matrixLandIDRef.current = '';
        currentMaterialKeyRef.current = '';
        try {
            const result = await processPackApi.info(id);
            currentPackIDRef.current = id;
            const list = (result.data?.StyleMaterials ?? []).map((item) =>
                toNumberOrZero(item.MaterialType) === 3 ? {...item, Part: '成衣'} : item,
            );
            setMaterials(list);
            materialsLandIDRef.current = id;
        } catch (err) {
            void message.error(ErrorMessage(err, t('数据加载失败')));
        } finally {
            loadingPackIDRef.current = '';
            setMaterialsLoading(false);
        }
    }, [message]);

    /** 物料数据落地后选中第一行（下方矩阵跟着换） */
    useEffect(() => {
        const key = toStringOrEmpty(materials[0]?.StyleMaterialID);
        if (!key) return;
        materialsTableRef.current?.selectRowsByKeys([key]);
    }, [materials]);

    /** 加载某物料的 BOM 矩阵（按 MaterialType 调织造 / 染色 / 缝制 convertBom） */
    const loadMatrix = useCallback(async (material?: StyleMaterial | null) => {
        const packID = toStringOrEmpty(selectedPackRef.current?.ProcessPackID);
        const materialID = toStringOrEmpty(material?.StyleMaterialID);
        if (!packID || !materialID) return;
        const key = `${packID}|${materialID}`;
        if (key === currentMaterialKeyRef.current || key === loadingMaterialKeyRef.current) return;
        loadingMaterialKeyRef.current = key;
        setMatrixLoading(true);
        setRules([]);
        try {
            const type = toNumberOrZero(material?.MaterialType);
            const partID = toStringOrEmpty(material?.PartID);
            const result = type === 1
                ? await processPackApi.knitBomMatrix(packID, partID)
                : type === 2
                    ? await processPackApi.dyeBomMatrix(packID, partID)
                    : await processPackApi.sewBomMatrix(packID);
            currentMaterialKeyRef.current = key;
            const matrix = result.data ?? null;
            focusedBomRef.current = matrix ?? {};
            setFocusedBom(matrix);
            matrixLandIDRef.current = materialID;
            // 已保存的矩阵才有发布规则（C# buildBtn.Enabled 时才取 rule）
            const matrixID = toStringOrEmpty(matrix?.PackBomMatrixID);
            if (matrixID) {
                try {
                    const ruleResult = await plmBomMatrixApi.rule(matrixID);
                    setRules(ruleResult.data ?? []);
                } catch (err) {
                    void message.error(ErrorMessage(err, t('发布情况加载失败')));
                }
            }
        } catch (err) {
            void message.error(ErrorMessage(err, t('BOM矩阵加载失败')));
        } finally {
            loadingMaterialKeyRef.current = '';
            setMatrixLoading(false);
        }
    }, [message]);

    const handlePackSelected = useCallback((info: GridTableSelectedRowChangeInfo) => {
        const record = info.record ? (info.record as ProcessPack) : null;
        selectedPackRef.current = record;
        emitActiveUIEvent('selection.change', {table: 'packs', rowId: toStringOrEmpty(record?.ProcessPackID) || null});
        if (info.rowKey) void loadMaterials(info.rowKey);
    }, [loadMaterials]);

    const handleMaterialSelected = useCallback((info: GridTableSelectedRowChangeInfo) => {
        const record = info.record ? (info.record as StyleMaterial) : null;
        selectedMaterialRef.current = record;
        emitActiveUIEvent('selection.change', {table: 'materials', rowId: toStringOrEmpty(record?.StyleMaterialID) || null});
        if (record) {
            void loadMatrix(record);
        } else {
            setFocusedBom(null);
            focusedBomRef.current = {};
            setRules([]);
            matrixLandIDRef.current = '';
        }
    }, [loadMatrix]);

    const handleActiveKeyChange = useCallback((key: string) => {
        setActiveKey(key);
        emitActiveUIEvent('tab.change', {section: key});
    }, []);

    /** 编辑保存后：重跑 convertBom 刷新下方矩阵（C# 关弹窗后重发 FocusedRowObjectChanged） */
    const reloadMatrix = useCallback(() => {
        currentMaterialKeyRef.current = '';
        void loadMatrix(selectedMaterialRef.current);
    }, [loadMatrix]);

    /** 绑定 NC 物料后：刷新工艺包物料（C# 关弹窗后重取 ProcessPackInfo） */
    const reloadMaterials = useCallback(() => {
        currentPackIDRef.current = '';
        void loadMaterials(toStringOrEmpty(selectedPackRef.current?.ProcessPackID));
    }, [loadMaterials]);

    /** 发布状态变了：重拉发布情况 */
    const reloadRules = useCallback(async () => {
        const id = toStringOrEmpty(focusedBomRef.current?.PackBomMatrixID);
        if (!id) return;
        try {
            const result = await plmBomMatrixApi.rule(id);
            setRules(result.data ?? []);
        } catch (err) {
            void message.error(ErrorMessage(err, t('发布情况加载失败')));
        }
    }, [message]);

    const handleOpenEdit = useCallback(() => {
        if (isBlank(focusedBomRef.current?.PackMaterialVID)) {
            void message.error(t('物料ID异常'));
            return;
        }
        setFormKey((key) => key + 1);
        setFormOpen(true);
    }, [message]);

    const handleOpenPush = useCallback(() => {
        const matrix = focusedBomRef.current;
        setPushMatrixID(toStringOrEmpty(matrix?.PackBomMatrixID));
        setPushLabel([toStringOrEmpty(matrix?.PackMaterialCode), toStringOrEmpty(matrix?.PackMaterialName)]
            .filter((text) => text !== '').join(' '));
        setPushOpen(true);
    }, []);

    /** 发布弹窗的接口：push 要带当前矩阵主键，按它绑一层（其余三个与 NC 同形） */
    const pushApi = useMemo<MatrixPushApi>(() => ({
        rules: plmBomMatrixApi.rule,
        push: (ruleIDs) => plmBomMatrixApi.push(pushMatrixID, ruleIDs),
        cancelPush: plmBomMatrixApi.cancelPush,
        updatePush: plmBomMatrixApi.updatePush,
    }), [pushMatrixID]);

    /** 物料表右键菜单：设置NC物料（C# contextMenuStrip1） */
    const materialsMenu = useMemo<GridTableMenuConfig>(() => ({
        contextMenuItems: [{text: t('设置NC物料'), menuKey: 'settingNC'}],
        onClick: (info) => {
            if (info.menuKey !== 'settingNC') return;
            const record = info.record as StyleMaterial | undefined;
            if (!record) return;
            setSettingMaterial(record);
            setSettingOpen(true);
        },
    }), []);

    const commandContext = useMemo<ProcessPackBomCommandContext>(() => ({
        message,
        modal,
        tableRef: materialsTableRef,
        hasMatrix: !!focusedBom,
        canPublish: !isBlank(focusedBom?.PackBomMatrixID),
        openEdit: handleOpenEdit,
        openPush: handleOpenPush,
    }), [message, modal, focusedBom, handleOpenEdit, handleOpenPush]);

    const commands = useProcessPackBomCommands(commandContext);

    /** 按新款号重新查库（query.set 用），等请求落地再回执 */
    const reloadList = useCallback((next: ProcessPackListReq): Promise<PackListResult> =>
        new Promise<PackListResult>((resolve) => {
            pendingListRef.current = resolve;
            form.setFieldsValue({StyleCode: next.StyleCode ?? ''});
            setQuery({...next});
            window.setTimeout(() => {
                if (pendingListRef.current !== resolve) return;
                pendingListRef.current = null;
                resolve({ok: false, rows: 0});
            }, LIST_REQUEST_TIMEOUT_MS);
        }), [form]);

    const readTable = useCallback((section: BomMatrixSection) => matrixRef.current?.readTable(section) ?? null, []);

    const bridgeContext = useMemo<ProcessPackBomBridgeContext>(() => ({
        view,
        query,
        reloadList,
        readPacksTable: () => packsTableRef.current,
        readMaterialsTable: () => materialsTableRef.current,
        bomMatrix: focusedBom ?? {},
        readMatrix: () => focusedBomRef.current,
        activeKey,
        setActiveKey,
        readTable,
        materialsLandID: () => materialsLandIDRef.current,
        matrixLandID: () => matrixLandIDRef.current,
        loadedAt: () => loadedAtRef.current,
        commands,
    }), [view, query, reloadList, focusedBom, activeKey, readTable, commands]);

    const bridge = useMemo(() => createProcessPackBomBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    /** 第四个标签页：发布情况（规则行，与 V0354 同一张通用表） */
    const pushRuleTab = useMemo<TabsProps['items']>(() => [
        {
            key: PUSH_RULE_SECTION,
            label: t('发布情况'),
            children: <MatrixPushView Datas={rules} RowKeyField={'PackBomMatrixRuleID'}
                                      VersionField={'BomVersion'} VersionFieldName={t('Bom矩阵版本')}/>,
        },
    ], [rules]);

    /** ProcessPack 是递归生成的 interface（无隐式索引签名），铺成普通对象交给表格 */
    const packRows = useMemo(() => packs.map((item) => ({...item})), [packs]);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            {commands.length > 0 && <CommandBar view={view} items={commands}/>}
            <Form
                className="page-search"
                form={form}
                layout="inline"
                style={{marginTop: 20}}
                onFinish={(values: {StyleCode?: string}) => {
                    const code = toStringOrEmpty(values.StyleCode).trim();
                    if (!code) {
                        void message.error(t('款号不能为空'));
                        return;
                    }
                    setQuery({StyleCode: code});
                }}
            >
                <div className="preorder-form-toolbar">
                    <span className="pf-label">{t('款号:')}</span>
                    <Form.Item name="StyleCode">
                        <Input allowClear/>
                    </Form.Item>
                    <Form.Item>
                        <Button type="primary" htmlType="submit" icon={<SearchOutlined/>}>{t('查询')}</Button>
                    </Form.Item>
                </div>
            </Form>
            <div style={{
                flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column',
                padding: 5, border: '1px solid rgba(0, 0, 0, 0.1)', borderRadius: 10, overflow: 'hidden',
            }}>
                <Splitter vertical style={{flex: 1, minHeight: 0, height: 'auto'}}>
                    {/* 上方：左右分栏（工艺包 / 工艺包物料），对应 C# splitContainer2 */}
                    <Splitter.Panel className="splitter-pane-body" defaultSize="45%"
                                    style={{paddingBottom: 10, overflow: 'hidden'}}>
                        <Splitter style={{flex: 1, minHeight: 0, height: 'auto'}}>
                            <Splitter.Panel className="splitter-pane-body" defaultSize="55%"
                                            style={{paddingRight: 10, overflow: 'hidden'}}>
                                <div className="v0375-table-group">
                                    <div className="v0375-table-group-title">{t('工艺包')}</div>
                                    <div className="v0375-table-group-body">
                                        <FilterTable ref={packsTableRef} columns={PACK_COLUMNS} records={packRows}
                                                     rowKey={'ProcessPackID'} widthMode={'autoWidth'}
                                                     onSelectedChange={handlePackSelected} loading={packsLoading}
                                                     emptyTip={packsLoading ? t('加载中…') : t('按款号查询后显示工艺包')}/>
                                    </div>
                                </div>
                            </Splitter.Panel>
                            <Splitter.Panel className="splitter-pane-body" style={{overflow: 'hidden'}}>
                                <div className="v0375-table-group">
                                    <div className="v0375-table-group-title">{t('工艺包物料')}</div>
                                    <div className="v0375-table-group-body">
                                        <FilterTable ref={materialsTableRef} columns={MATERIAL_COLUMNS} records={materials}
                                                     rowKey={'StyleMaterialID'} widthMode={'autoWidth'}
                                                     onSelectedChange={handleMaterialSelected} menu={materialsMenu}
                                                     loading={materialsLoading}/>
                                    </div>
                                </div>
                            </Splitter.Panel>
                        </Splitter>
                    </Splitter.Panel>
                    {/* 下方：BOM 矩阵视图（三张表 + 发布情况），对应 C# bomMatrixSubView1 */}
                    <Splitter.Panel className="splitter-pane-body" style={{overflow: 'hidden', position: 'relative'}}>
                        <BomMatrixView ref={matrixRef} bomMatrix={focusedBom ?? {}}
                                       activeKey={activeKey} onActiveKeyChange={handleActiveKeyChange}
                                       tabs={pushRuleTab}/>
                        {matrixLoading && (
                            <div style={{
                                position: 'absolute', inset: 0, zIndex: 3,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                background: 'rgba(255, 255, 255, 0.6)',
                            }}>
                                <Spin/>
                            </div>
                        )}
                    </Splitter.Panel>
                </Splitter>
            </div>
            {/* 编辑弹窗：保存成功后刷新下方矩阵 */}
            <BomMatrixEdit key={formKey} open={formOpen} view={view} record={focusedBom}
                           onSaved={reloadMatrix} onClose={() => setFormOpen(false)}/>
            {/* 发布弹窗：发布 / 取消 / 更新后刷新发布情况标签页 */}
            <MatrixPushModal open={pushOpen} title={t('BOM矩阵明细')} matrixID={pushMatrixID}
                             matrixLabel={pushLabel} RuleKeyField={'PackBomMatrixRuleID'}
                             VersionField={'BomVersion'} VersionFieldName={t('BOM版本')}
                             api={pushApi} onChanged={() => void reloadRules()}
                             onClose={() => setPushOpen(false)}/>
            {/* 设置NC物料：绑定成功后刷新工艺包物料 */}
            <SettingNCMaterial open={settingOpen} view={view} material={settingMaterial}
                               onSaved={reloadMaterials} onClose={() => setSettingOpen(false)}/>
        </div>
    );
};

export default ProcessPackBomMatrixPage;
