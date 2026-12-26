import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {App, Checkbox, Form, Input, Spin, Splitter, Tree, TreeSelect, theme} from 'antd';
import {powerApi, type DesktopMenu, type DesktopMenuSaveRequest, type PowerMenu} from '@/api/modules/power';
import {ErrorMessage} from '@/api/request';
import {CommandBar} from '@/components/CommandBar';
import {PageBreadcrumb} from '@/components/PageBreadcrumb';
import {createPageTranslator} from '@/i18n';
import {useLocale} from '@/i18n/context';
import {useUIBridgeHost} from '@/pages/agent/ui-bridge';
import type {ViewPageProps} from '@/pages/types';
import {usePermission} from '@/store/permission-context';
import {toFlag, toNumberOrZero, toStringOrEmpty} from '@/utils';
import {createMenuBridge, type MenuBridgeContext} from './bridged';
import {useMenuCommands, type MenuActionResult, type MenuCommandContext} from './command';
import {
    ancestorKeys,
    buildTreeData,
    createMenuTreeTable,
    findMenu,
    flattenMenus,
    menuKey,
    moveDown,
    moveUp,
    removeMenu,
    ROOT_KEY,
    rootMenu,
    siblingsOf,
    type MenuTreeNode,
} from './menuTree';

const t = createPageTranslator('V0017_V0185');

/**
 * V0017_V0185 系统设置 > 功能（旧客户端 Caption「功能管理」）
 *
 * 与旧客户端 `Views/V0017/V0185.cs` 逐项对应：
 * - 命令条：新增 / 编辑 / 保存 / 删除 / 上移 / 下移 / 刷新（bar1 的顺序，无分隔线）；
 * - 左树：`TreeList`（发布 ViewID + 菜单 MenuName 两列，只读勾选框）→ antd `Tree` + `titleRender`；
 * - 右表单：父级功能 / 权限菜单 / 功能名称 / 视图名称 / 调试 / 发布 / 事件 / 功能ID；
 * - 两棵下拉树：`parentTreeList` / `powerMenuTree` → 两个 `TreeSelect` 的数据源。
 *
 * 旧客户端编辑态靠 `saveMenuData` + 一串按钮 Enabled 表达，这里收敛成 `EditorState`：
 * 选中节点 = view（全字段只读）、点编辑 = edit、点新增 = add，后两者才有未保存改动。
 * 界面桥声明在 `./bridged.ts`。
 */

/** 右侧表单字段值（字段名与接口 DTO 一致） */
type MenuFormValues = {
    ParentMenuCode: string;
    MenuID: number;
    MenuName: string;
    View: string;
    Debug: boolean;
    Release: boolean;
    IsAction: boolean;
    MenuCode: string;
};

/** 对应旧客户端 saveBtn.Enabled + 三个按钮的 Enabled 组合 */
type EditorState =
    | {kind: 'none'}
    | {kind: 'view'; key: string}
    | {kind: 'edit'; key: string}
    | {kind: 'add'; parentKey: string};

const EMPTY_EDITOR: EditorState = {kind: 'none'};

function editorKey(editor: EditorState): string | null {
    if (editor.kind === 'none') return null;
    return editor.kind === 'add' ? editor.parentKey : editor.key;
}

function valuesOf(node: DesktopMenu): MenuFormValues {
    return {
        ParentMenuCode: toStringOrEmpty(node.ParentMenuCode),
        MenuID: toNumberOrZero(node.MenuID),
        MenuName: toStringOrEmpty(node.MenuName),
        View: toStringOrEmpty(node.View),
        Debug: node.Debug === true,
        Release: node.Release === true,
        IsAction: node.IsAction === true,
        MenuCode: toStringOrEmpty(node.MenuCode),
    };
}

/** 旧客户端 `DesktopMenu.toSaveRequest()`：视图名称与 UseOrgs 不在请求里 */
function toSaveRequest(node: DesktopMenu): DesktopMenuSaveRequest {
    return {
        MenuCode: toStringOrEmpty(node.MenuCode),
        ParentMenuCode: toStringOrEmpty(node.ParentMenuCode),
        MenuID: toNumberOrZero(node.MenuID),
        MenuName: toStringOrEmpty(node.MenuName),
        Debug: node.Debug === true,
        Release: node.Release === true,
        SortIndex: toNumberOrZero(node.SortIndex),
        IsAction: node.IsAction === true,
    };
}

function renderNodeTitle(node: MenuTreeNode, mutedColor: string): React.ReactNode {
    const menu = node.menu;
    return (
        <span style={{display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0}}>
            {/* 旧客户端 CheckBoxFieldName = Release，但 BeforeCheckNode 禁止勾选 —— 只读勾选框 */}
            <Checkbox
                checked={menu.Release === true}
                onChange={() => undefined}
                disabled
                style={{marginInlineEnd: 0}}
            />
            <span style={{flex: '0 0 44px', color: mutedColor, fontVariantNumeric: 'tabular-nums'}}>
                {menu.ViewID ? String(menu.ViewID) : ''}
            </span>
            <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                {toStringOrEmpty(menu.MenuName)}
            </span>
        </span>
    );
}

/** TreeSelect 选项（两个下拉树共用：value + title + children） */
type TreeOption = {value: string | number; title: string; children?: TreeOption[]};

const FunctionManagePage: React.FC<ViewPageProps> = ({view, trail}) => {
    const {locale} = useLocale();
    const {message, modal} = App.useApp();
    const {token} = theme.useToken();
    const [form] = Form.useForm<MenuFormValues>();

    const [menus, setMenus] = useState<DesktopMenu[]>([]);
    const [powerMenus, setPowerMenus] = useState<PowerMenu[]>([]);
    const [editor, setEditor] = useState<EditorState>(EMPTY_EDITOR);
    const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([ROOT_KEY]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    /*
     * 命令与界面桥的 handler 会在 await 中途读状态，那时闭包里的 state 是旧的。
     * 写入一律走下面的 apply*，保证 ref 与 state 同一时刻更新。
     */
    const menusRef = useRef<DesktopMenu[]>([]);
    const editorRef = useRef<EditorState>(EMPTY_EDITOR);
    const savingRef = useRef(false);
    const loadedAtRef = useRef<number | undefined>(undefined);

    const applyMenus = useCallback((list: DesktopMenu[]) => {
        menusRef.current = list;
        setMenus(list);
    }, []);

    const applyEditor = useCallback((next: EditorState) => {
        editorRef.current = next;
        setEditor(next);
    }, []);

    const applySaving = useCallback((value: boolean) => {
        savingRef.current = value;
        setSaving(value);
    }, []);

    const selectedKey = editorKey(editor);
    const isRootSelected = selectedKey === ROOT_KEY;
    const adding = editor.kind === 'add';
    const editing = editor.kind === 'edit';
    const dirty = adding || editing;
    const activeNode = useMemo(
        () => (selectedKey ? findMenu(menus, selectedKey) : null),
        [menus, selectedKey],
    );

    const treeData = useMemo(() => buildTreeData(menus), [menus]);
    // 摊平逻辑与 menuTree.ts 的界面桥共用同一份（先序、含虚拟根）
    const rows = useMemo(() => flattenMenus(menus), [menus]);

    const parentOptions = useMemo<TreeOption[]>(() => {
        const convert = (node: DesktopMenu): TreeOption => ({
            value: menuKey(node),
            title: toStringOrEmpty(node.MenuName),
            children: (node.Children ?? []).map(convert),
        });
        return [convert(rootMenu(menus))];
    }, [menus]);

    const powerOptions = useMemo<TreeOption[]>(() => {
        const convert = (node: PowerMenu): TreeOption => ({
            value: toNumberOrZero(node.id),
            title: toStringOrEmpty(node.label),
            children: (node.children ?? []).map(convert),
        });
        // 旧客户端 LoadMenu：列表头插入一条 ID=0 的「无」
        return [{value: 0, title: '无'}, ...powerMenus.map(convert)];
    }, [powerMenus]);

    const clearEditor = useCallback(() => {
        applyEditor(EMPTY_EDITOR);
        form.resetFields();
    }, [applyEditor, form]);

    /** 选中节点：带出表单值、展开到它、回到未改动态（旧客户端 FocusedNodeChanged） */
    const selectNode = useCallback((key: string): boolean => {
        const node = findMenu(menusRef.current, key);
        if (!node) return false;
        applyEditor({kind: 'view', key});
        form.setFieldsValue(valuesOf(node));
        setExpandedKeys((keys) => Array.from(new Set([...keys, ...ancestorKeys(menusRef.current, key)])));
        return true;
    }, [applyEditor, form]);

    const loadData = useCallback(async (): Promise<DesktopMenu[]> => {
        setLoading(true);
        try {
            const res = await powerApi.desktopMenu();
            const list = res.data ?? [];
            applyMenus(list);
            // 数据真正提交到表格之后才记加载时刻（失败不更新），供桥判定 stale
            loadedAtRef.current = Date.now();
            return list;
        } catch (error) {
            void message.error(ErrorMessage(error, '功能列表加载失败'));
            return menusRef.current;
        } finally {
            setLoading(false);
        }
    }, [applyMenus, message]);

    const loadPowerMenus = useCallback(async (): Promise<void> => {
        try {
            const res = await powerApi.powerTree();
            // 后端可能给 null；下拉至少保留「无」那一项由 powerOptions 补
            setPowerMenus(res.data ?? []);
        } catch (error) {
            void message.error(ErrorMessage(error, '菜单加载失败'));
        }
    }, [message]);

    const reload = useCallback(async (): Promise<void> => {
        const list = await loadData();
        const key = editorKey(editorRef.current);
        if (key && key !== ROOT_KEY && !findMenu(list, key)) clearEditor();
    }, [clearEditor, loadData]);

    useEffect(() => {
        void reload();
        void loadPowerMenus();
    }, [reload, loadPowerMenus]);

    /** 保存核心：校验 → 请求 → 重新取整棵树（不弹确认框，切换节点时可复用） */
    const commitSave = useCallback(async (): Promise<MenuActionResult> => {
        const state = editorRef.current;
        const key = editorKey(state);
        if (!key) return {ok: false, message: t('请先在树上选中一个功能，或执行新增')};
        const isAdd = state.kind === 'add';
        const target = isAdd
            ? findMenu(menusRef.current, (state as {kind: 'add'; parentKey: string}).parentKey)
            : findMenu(menusRef.current, key);
        if (!target) return {ok: false, message: t('选中的功能已不存在，请刷新后重试')};

        let values: MenuFormValues;
        try {
            values = await form.validateFields();
        } catch {
            return {ok: false, message: t('功能名称不能为空')};
        }
        const name = toStringOrEmpty(values.MenuName).trim();
        if (!name) return {ok: false, message: t('功能名称不能为空')};

        const request: DesktopMenuSaveRequest = {
            MenuCode: isAdd ? '' : toStringOrEmpty(target.MenuCode),
            ParentMenuCode: isAdd ? toStringOrEmpty(target.MenuCode) : toStringOrEmpty(values.ParentMenuCode),
            MenuID: toNumberOrZero(values.MenuID),
            MenuName: name,
            Debug: toFlag(values.Debug),
            Release: toFlag(values.Release),
            SortIndex: isAdd ? 0 : toNumberOrZero(target.SortIndex),
            IsAction: toFlag(values.IsAction),
        };

        applySaving(true);
        try {
            await powerApi.saveDesktopMenu(request);
            const list = await loadData();
            // 新增的主键由后端生成：按名称 + 父级找回，而不是把草稿塞进本地树
            const saved = isAdd
                ? findMenuByName(list, name, request.ParentMenuCode)
                : findMenu(list, request.MenuCode);
            if (saved) selectNode(menuKey(saved));
            else clearEditor();
            return {ok: true, message: isAdd ? `已新增功能 ${name}` : `已保存功能 ${name}`};
        } catch (error) {
            return {ok: false, message: ErrorMessage(error, isAdd ? '功能新增失败' : '功能保存失败')};
        } finally {
            applySaving(false);
        }
    }, [applySaving, clearEditor, form, loadData, selectNode]);

    /** 保存按钮 / 界面桥走这里：统一弹成功 / 失败提示 */
    const save = useCallback(async (): Promise<MenuActionResult> => {
        if (savingRef.current) return {ok: false, message: t('正在保存，请等待本次保存结果')};
        const result = await commitSave();
        if (result.ok) void message.success(result.message);
        else void message.error(result.message);
        return result;
    }, [commitSave, message]);

    /** 切换节点前处理未保存改动：旧客户端 `menuTree_BeforeFocusNode` → saveMenu() 的确认框 */
    const switchNode = useCallback((nextKey: string): void => {
        if (nextKey === editorKey(editorRef.current)) return;
        if (!dirtyRef(editorRef.current)) {
            selectNode(nextKey);
            return;
        }
        modal.confirm({
            title: t('是否保存修改?'),
            okText: t('保存'),
            cancelText: t('放弃修改'),
            onOk: async () => {
                await commitSave();
                // 旧客户端无论保存成功还是校验失败，焦点都已经切过去了
                selectNode(nextKey);
            },
            onCancel: () => {
                selectNode(nextKey);
            },
        });
    }, [commitSave, modal, selectNode]);

    const startAdd = useCallback(() => {
        const key = editorKey(editorRef.current);
        if (!key) {
            void message.warning(t('请先在树上选中一个父级功能'));
            return;
        }
        const parent = findMenu(menusRef.current, key);
        if (!parent) return;
        applyEditor({kind: 'add', parentKey: key});
        form.setFieldsValue({
            ParentMenuCode: key === ROOT_KEY ? '' : toStringOrEmpty(parent.MenuCode),
            MenuID: 0,
            MenuName: '',
            View: '',
            Debug: false,
            Release: false,
            IsAction: false,
            MenuCode: '',
        });
    }, [applyEditor, form, message]);

    const startEdit = useCallback(() => {
        const key = editorKey(editorRef.current);
        if (!key || key === ROOT_KEY) return;
        // 旧客户端把 focusedRow 转成草稿，字段值不变；这里只把 editor 从 view 切到 edit
        applyEditor({kind: 'edit', key});
    }, [applyEditor]);

    const remove = useCallback(async (): Promise<MenuActionResult> => {
        const key = editorKey(editorRef.current);
        if (!key || key === ROOT_KEY) return {ok: false, message: t('请先在树上选中一个要删除的功能')};
        const node = findMenu(menusRef.current, key);
        if (!node) return {ok: false, message: t('选中的功能已不存在，请刷新后重试')};
        const name = toStringOrEmpty(node.MenuName);
        applySaving(true);
        try {
            await powerApi.deleteDesktopMenu(toStringOrEmpty(node.MenuCode));
            applyMenus(removeMenu(menusRef.current, key));
            clearEditor();
            const text = `已删除功能 ${name}`;
            void message.success(text);
            return {ok: true, message: text};
        } catch (error) {
            const reason = ErrorMessage(error, '功能删除失败');
            void message.error(reason);
            return {ok: false, message: reason};
        } finally {
            applySaving(false);
        }
    }, [applyMenus, applySaving, clearEditor, message]);

    const move = useCallback(async (direction: 'up' | 'down'): Promise<MenuActionResult> => {
        const key = editorKey(editorRef.current);
        if (!key || key === ROOT_KEY) return {ok: false, message: t('请先在树上选中一个功能')};
        const node = findMenu(menusRef.current, key);
        if (!node) return {ok: false, message: t('选中的功能已不存在，请刷新后重试')};
        const {prev, next} = siblingsOf(menusRef.current, key);
        const name = toStringOrEmpty(node.MenuName);
        let request: DesktopMenuSaveRequest;
        if (direction === 'up') {
            if (!prev || !menuKey(prev)) return {ok: false, message: t('没有可上移的同级功能')};
            request = toSaveRequest(node);
            request.SortIndex = toNumberOrZero(prev.SortIndex) + 1;
        } else {
            if (!next) return {ok: false, message: t('没有可下移的同级功能')};
            // 旧客户端 nextBtn 改的是 nextMenu 的 SortIndex，照原样搬
            request = toSaveRequest(next);
            request.SortIndex = toNumberOrZero(node.SortIndex) + 1;
        }
        applySaving(true);
        try {
            await powerApi.saveDesktopMenu(request);
            applyMenus(direction === 'up' ? moveUp(menusRef.current, key) : moveDown(menusRef.current, key));
            const text = `已将 ${name} ${direction === 'up' ? '上移' : '下移'}`;
            void message.success(text);
            return {ok: true, message: text};
        } catch (error) {
            const reason = ErrorMessage(error, '移动失败');
            void message.error(reason);
            return {ok: false, message: reason};
        } finally {
            applySaving(false);
        }
    }, [applyMenus, applySaving, message]);

    const {prev, next} = selectedKey ? siblingsOf(menus, selectedKey) : {prev: null, next: null};
    const canAdd = Boolean(selectedKey) && !dirty && !saving;
    const canEdit = Boolean(selectedKey) && !isRootSelected && !dirty && !saving;
    const canSave = dirty && !saving;
    const canDelete = Boolean(selectedKey) && !isRootSelected && !dirty && !saving;
    // 旧客户端 pre/next 的 Enabled 在 focusedRowChange 里算一次，编辑态不重算
    const canMoveUp = Boolean(selectedKey) && !isRootSelected && Boolean(prev && menuKey(prev)) && !saving;
    const canMoveDown = Boolean(selectedKey) && !isRootSelected && Boolean(next) && !saving;

    const commandContext = useMemo<MenuCommandContext>(() => ({
        message,
        modal,
        activeNode,
        isRootSelected,
        canAdd,
        canEdit,
        canSave,
        canDelete,
        canMoveUp,
        canMoveDown,
        startAdd,
        startEdit,
        save,
        remove,
        move,
        reload,
    }), [
        activeNode, canAdd, canDelete, canEdit, canMoveDown, canMoveUp, canSave, isRootSelected,
        message, modal, move, reload, remove, save, startAdd, startEdit,
    ]);

    const commands = useMenuCommands(commandContext);

    // 桥的动作表只列屏幕上真正渲染出来的按钮（本页命令暂不声明 permission，仍保留同一套过滤）
    const {actions, hasButton} = usePermission();
    const bridgeCommands = useMemo(() => commands.filter((item) => {
        if (!item.permission) return true;
        const action = (actions.get(view) ?? []).find((entry) => entry.name === item.permission);
        return action ? hasButton(action.menuCode) : false;
    }), [actions, commands, hasButton, view]);

    const selectFromBridge = useCallback((keys: string[]): number => {
        const key = keys[keys.length - 1];
        if (!key) return 0;
        return selectNode(key) ? 1 : 0;
    }, [selectNode]);

    /** 字段锁：只回答「此刻有没有一个可编辑的功能」，单个字段的只读由桥的字段表声明 */
    const fieldLock = useCallback((): string | null => {
        const key = editorKey(editorRef.current);
        if (!key) return '右侧还没有功能：先用 data.select 选中一个节点，或执行 add 新增';
        if (key === ROOT_KEY && editorRef.current.kind !== 'add') {
            return '「顶级功能」是虚拟根，不是真实功能：要新建顶级功能请执行 add';
        }
        if (editorRef.current.kind === 'view') return '当前是只读态：先执行 edit 或 add 才能改字段';
        return null;
    }, []);

    const writeForm = useCallback((patch: Record<string, unknown>) => {
        const next = {...patch};
        if ('Debug' in next) next.Debug = toFlag(next.Debug);
        if ('Release' in next) next.Release = toFlag(next.Release);
        if ('IsAction' in next) next.IsAction = toFlag(next.IsAction);
        if ('MenuID' in next) next.MenuID = toNumberOrZero(next.MenuID);
        form.setFieldsValue(next);
    }, [form]);

    const bridgeContext = useMemo<MenuBridgeContext>(() => {
        const treeTable = createMenuTreeTable(() => ({
            rows,
            activeKey: selectedKey,
            select: selectFromBridge,
        }));
        return {
            view,
            commands: bridgeCommands,
            rows,
            activeKey: selectedKey,
            activeNode,
            isRootSelected,
            adding,
            editing,
            dirty,
            loading,
            saving,
            readTable: () => treeTable,
            readFormValues: () => form.getFieldsValue() as Record<string, unknown>,
            fieldLock,
            writeForm,
            save,
            move,
            reload,
            loadedAt: () => loadedAtRef.current,
        };
    }, [
        activeNode, adding, bridgeCommands, dirty, editing, fieldLock, form, isRootSelected,
        loading, move, reload, rows, save, saving, selectFromBridge, selectedKey, view, writeForm,
    ]);

    const bridge = useMemo(() => createMenuBridge(() => bridgeContext), [bridgeContext]);
    useUIBridgeHost(view, bridge);

    return (
        <div className="page-container page-fill">
            <PageBreadcrumb trail={trail}/>
            <CommandBar view={view} items={commands}/>
            <div style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                marginTop: 12,
                padding: 5,
                border: '1px solid rgba(0, 0, 0, 0.1)',
                borderRadius: 8,
                overflow: 'hidden',
            }}>
                <Splitter style={{flex: 1, minHeight: 0, height: 'auto'}}>
                    <Splitter.Panel className="splitter-pane-body" defaultSize="35%" min="24%" max="55%"
                                    style={{overflow: 'hidden'}}>
                        <div style={{flex: 1, minHeight: 0, overflow: 'auto', padding: '8px 4px'}}>
                            <Spin spinning={loading}>
                                <Tree
                                    blockNode
                                    treeData={treeData}
                                    expandedKeys={expandedKeys}
                                    selectedKeys={selectedKey ? [selectedKey] : []}
                                    onExpand={(keys) => setExpandedKeys(keys)}
                                    onSelect={(keys) => {
                                        // 再点一次已选中节点时 antd 回空数组；旧客户端焦点不会消失
                                        const key = keys.length > 0 ? String(keys[0]) : '';
                                        if (key) switchNode(key);
                                    }}
                                    titleRender={(node) => renderNodeTitle(node as MenuTreeNode, token.colorTextTertiary)}
                                    style={{userSelect: 'none'}}
                                />
                            </Spin>
                        </div>
                    </Splitter.Panel>
                    <Splitter.Panel className="splitter-pane-body" style={{overflow: 'auto'}}>
                        <div style={{padding: '20px 24px', maxWidth: 520}}>
                            <Form
                                form={form}
                                disabled={!dirty}
                                layout={locale === 'zh-CN' ? 'horizontal' : 'vertical'}
                                labelCol={locale === 'zh-CN' ? {flex: '0 0 88px'} : undefined}
                                wrapperCol={locale === 'zh-CN' ? {flex: '1 1 auto'} : undefined}
                                labelAlign="right"
                            >
                                <Form.Item label={t('父级功能')} name="ParentMenuCode">
                                    <TreeSelect
                                        treeData={parentOptions}
                                        fieldNames={{value: 'value', label: 'title', children: 'children'}}
                                        treeDefaultExpandAll
                                        allowClear={false}
                                    />
                                </Form.Item>
                                <Form.Item label={t('权限菜单')} name="MenuID">
                                    <TreeSelect
                                        treeData={powerOptions}
                                        fieldNames={{value: 'value', label: 'title', children: 'children'}}
                                        treeDefaultExpandAll
                                        allowClear={false}
                                    />
                                </Form.Item>
                                <Form.Item label={t('功能名称')} name="MenuName"
                                           rules={[{required: true, whitespace: true, message: t('功能名称不能为空')}]}>
                                    <Input allowClear maxLength={100}/>
                                </Form.Item>
                                <Form.Item label={t('视图名称')} name="View">
                                    <Input readOnly variant="borderless"/>
                                </Form.Item>
                                <Form.Item label={t('调试')} name="Debug" valuePropName="checked">
                                    <Checkbox/>
                                </Form.Item>
                                <Form.Item label={t('发布')} name="Release" valuePropName="checked">
                                    <Checkbox/>
                                </Form.Item>
                                <Form.Item label={t('事件')} name="IsAction" valuePropName="checked">
                                    <Checkbox/>
                                </Form.Item>
                                <Form.Item label={t('功能ID')} name="MenuCode">
                                    <Input readOnly variant="borderless"/>
                                </Form.Item>
                            </Form>
                        </div>
                    </Splitter.Panel>
                </Splitter>
            </div>
        </div>
    );
};

function findMenuByName(menus: DesktopMenu[], name: string, parentCode: string): DesktopMenu | null {
    const walk = (nodes: DesktopMenu[]): DesktopMenu | null => {
        for (const node of nodes) {
            if (menuKey(node)
                && toStringOrEmpty(node.MenuName) === name
                && toStringOrEmpty(node.ParentMenuCode) === parentCode) return node;
            const hit = walk(node.Children ?? []);
            if (hit) return hit;
        }
        return null;
    };
    return walk(menus);
}

function dirtyRef(editor: EditorState): boolean {
    return editor.kind === 'edit' || editor.kind === 'add';
}

export default FunctionManagePage;
