import React, {
    Suspense,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore
} from 'react';
import type {MenuProps} from 'antd';
import {Avatar, Badge, Button, Dropdown, Input, Layout, Menu, Spin, Tag, theme, Tooltip, Typography} from 'antd';
import {
    ApiOutlined,
    AppstoreOutlined,
    BarChartOutlined,
    BugOutlined,
    ClusterOutlined,
    CodeOutlined,
    ControlOutlined,
    DatabaseOutlined,
    DeploymentUnitOutlined,
    DesktopOutlined,
    FileOutlined,
    FolderOpenOutlined,
    FolderOutlined,
    FundOutlined,
    HomeOutlined,
    LogoutOutlined,
    MenuFoldOutlined,
    MenuUnfoldOutlined,
    ScheduleOutlined,
    SearchOutlined,
    SettingOutlined,
    ShopOutlined,
    ToolOutlined,
    UserOutlined,
} from '@ant-design/icons';
import {useNavigate} from 'react-router-dom';
import {useAuth} from '../store/auth-context';
import {usePermission} from '../store/permission-context';
import {useOrgEpoch, useServiceOrg} from '../store/service-org';
import {ORG_NAME} from '../store/orgs';
import {type TabsApi, TabsContext} from '../store/tabs';
import ContextTabs, {type ContextTabsHandle} from '../components/context-tabs';
import WorkbenchFilePanel from './WorkbenchFilePanel';
import {useFilesDock} from '../store/files-dock-context';
import {buildTabKey, instanceOfParams, sameParams} from '../store/tab-key';
import {tabsToRecycle} from '../store/tab-limit';
import {TabActiveContext} from '../store/tab-active-context';
import {TabTitleContext, type TabTitleScope} from '../store/tab-title-context';
import {clearTabSnapshot, readTabSnapshot, type TabSnapshotMeta, writeTabSnapshot,} from '../store/tab-snapshot';
import type {DesktopMenu} from '../api';
import {getHttpTraceEnabled, setActiveView, subscribeHttpTrace} from '../api/http-trace';
import {filterAvailableMenuTree} from '../services';
import Dashboard from '../pages/Dashboard';
import {hasRegisteredView, pageDescription, resolveView, resolveViewPath} from '../pages/registry';
import {isBridgedView, useWorkbenchBridge} from '../pages/agent/ui-bridge';
import type {UINavItem} from '../pages/agent/protocol';
import type {ViewTrailItem} from '../pages/types';
import {isDebugEnv} from "@/utils";
import MenuLabel from './MenuLabel';
import LanguageSwitcher from '@/i18n/LanguageSwitcher';
import {PageLocaleProvider} from '@/i18n/provider';
import {useI18n} from '@/i18n/context';
import type {Translate} from '@/i18n';

const {Header, Sider, Content} = Layout;
const {Text} = Typography;

type AntdMenuItems = NonNullable<MenuProps['items']>;

/**
 * 菜单节点的基础信息：标签名与面包屑层级。
 * 不含页签 key —— key 是「运行时」的，见 tab-key.ts。
 */
interface MenuMeta {
    label: string;
    trail: ViewTrailItem[];
}

/** 页签完整信息；字段定义与刷新恢复的序列化规则见 store/tab-snapshot.ts */
type TabMeta = TabSnapshotMeta;

/** 页签上显示的文字：页面自定义过就用自定义的 */
function displayTitle(meta: TabMeta, t: Translate): string {
    return meta.customTitle ?? t(meta.label, {scope: 'menu'});
}

/** sessionStorage 在隐私模式/受限环境可能抛异常；拿不到就退化为不持久化 */
function sessionStore(): Storage | null {
    try {
        return window.sessionStorage;
    } catch {
        return null;
    }
}

/** 菜单重命名或组织切换后，用当前菜单同步页签标题与面包屑 */
function sameTrail(a: ViewTrailItem[], b: ViewTrailItem[]): boolean {
    return a.length === b.length
        && a.every((item, index) => item.view === b[index]?.view && item.name === b[index]?.name);
}

/*
 * 请求日志抽屉按需加载。
 *
 * 它用了 GridTable（背后是 @visactor/vtable，单库 2.2MB）和一批只在抽屉里出现的
 * antd 组件；静态引入会把它们拉进首屏依赖图（实测 vendor-vtable 2186 → 2233kB）。
 * 绝大多数会话根本不会打开这个面板，所以第一次点按钮时才加载那个 chunk。
 */
const HttpLogPanel = React.lazy(() => import('./HttpLogPanel'));

const HOME_TAB: TabMeta = {key: 'dashboard', view: '', label: '工作台', trail: []};
/** 文件浏览：主界面内置页签（不在菜单树里）；可被工作台固定到右栏 */
const FILES_TAB: TabMeta = {key: 'files', view: '__files__', label: '文件浏览', trail: []};

/** 固定页签不参与页签上限计数，也不可关闭 */
const isClosableTab = (tab: TabMeta): boolean =>
    tab.key !== HOME_TAB.key && tab.key !== FILES_TAB.key;

/**
 * 主界面变窄时自动收起左侧菜单（220px → 80px），把空间让给内容区。
 *
 * 两个阈值留 120px 回差：拖拽分隔条停在临界点时，不会在收起/展开之间来回闪。
 */
const SIDER_AUTO_COLLAPSE_WIDTH = 1080;
const SIDER_AUTO_EXPAND_WIDTH = 1200;


const iconByMenuName: Record<string, React.ReactNode> = {
    基础资料: <DatabaseOutlined/>,
    工艺管理: <ToolOutlined/>,
    计划管理: <ScheduleOutlined/>,
    生产管理: <ClusterOutlined/>,
    报表管理: <BarChartOutlined/>,
    MIS管理: <DesktopOutlined/>,
    NC: <ApiOutlined/>,
    APS: <DeploymentUnitOutlined/>,
    系统设置: <SettingOutlined/>,
    销售治理: <ShopOutlined/>,
    生产治理: <ControlOutlined/>,
    经营治理: <FundOutlined/>,
    PLM: <CodeOutlined/>
};

/** 按关键字过滤菜单树，命中的节点保留整棵子树，否则只保留匹配的孩子 */
function filterMenuTree(
    nodes: DesktopMenu[],
    keyword: string,
    labelOf: (node: DesktopMenu) => string,
): DesktopMenu[] {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return nodes;
    const result: DesktopMenu[] = [];
    nodes.forEach((node) => {
        if (
            node.MenuName.toLowerCase().includes(kw) ||
            labelOf(node).toLowerCase().includes(kw)
        ) {
            result.push(node);
            return;
        }
        const children = node.Children ? filterMenuTree(node.Children, keyword, labelOf) : [];
        if (children.length) {
            result.push({...node, Children: children});
        }
    });
    return result;
}

/**
 * 菜单项的文字：展开态交给 MenuLabel（溢出才提示），折叠态用纯文本。
 *
 * 折叠态必须给字符串：antd 折叠成图标时用它做 tooltip 内容
 * （`MenuItem` 内部 `tooltipTitle = firstLevel ? children : ''`），
 * 换成组件后那个提示就哑了；而折叠态下文字本来就被压成 0 宽，不需要我们的溢出判断。
 */
function menuLabelOf(node: DesktopMenu, collapsed: boolean, labelOf: (node: DesktopMenu) => string): React.ReactNode {
    const text = labelOf(node);
    return collapsed ? text : <MenuLabel text={text}/>;
}

function buildMenuItems(
    nodes: DesktopMenu[],
    depth: number,
    collapsed: boolean,
    labelOf: (node: DesktopMenu) => string,
): AntdMenuItems {
    return nodes
        .map((node) => {
            const childItems = node.Children
                ? buildMenuItems(node.Children, depth + 1, collapsed, labelOf)
                : [];
            const hasChildren = childItems.length > 0;
            const icon =
                depth === 0
                    ? iconByMenuName[node.MenuName] ?? <AppstoreOutlined/>
                    : hasChildren
                        ? <FolderOutlined/>
                        : <FileOutlined/>;
            return {
                key: node.View,
                icon,
                // 侧栏宽度固定，深层菜单名会被截断，交给 MenuLabel 做「溢出才提示」
                label: menuLabelOf(node, collapsed, labelOf),
                children: hasChildren ? childItems : undefined,
            };
        });
}

function collectSubmenuKeys(nodes: DesktopMenu[], keys: string[] = []): string[] {
    nodes
        .forEach((node) => {
            if (node.Children && node.Children.length) {
                keys.push(node.View);
                collectSubmenuKeys(node.Children, keys);
            }
        });
    return keys;
}

const MainLayout: React.FC<{
    /** 把页签能力交给外层（工作台用它打开文件浏览页签） */
    onTabsApi?: (api: TabsApi) => void;
}> = ({onTabsApi}) => {
    const filesDock = useFilesDock();
    const navigate = useNavigate();
    const {t} = useI18n();
    const {userInfo, logout} = useAuth();
    const {token: {colorBgContainer}} = theme.useToken();
    const {menu: menuTree, loading: menuLoading} = usePermission();
    // 当前服务器组织（Service-Org 响应头）与切换计数：前者过滤菜单，后者触发刷新。
    const serviceOrg = useServiceOrg();
    const orgEpoch = useOrgEpoch();

    const [collapsed, setCollapsed] = useState(false);
    const shellRef = useRef<HTMLElement>(null);
    /** 当前收起是否由自动逻辑触发：只有自动收起的才跟着回宽自动展开 */
    const autoCollapsedRef = useRef(false);
    /** 用户在窄栏里手动展开过：回到宽屏前不再自动收起 */
    const manualExpandRef = useRef(false);
    const collapsedRef = useRef(collapsed);

    useLayoutEffect(() => {
        const host = shellRef.current;
        if (!host) return;

        const applyWidth = (width: number) => {
            if (width < SIDER_AUTO_COLLAPSE_WIDTH) {
                if (manualExpandRef.current || collapsedRef.current) return;
                autoCollapsedRef.current = true;
                collapsedRef.current = true;
                setCollapsed(true);
                return;
            }
            if (width >= SIDER_AUTO_EXPAND_WIDTH) {
                manualExpandRef.current = false;
                if (!autoCollapsedRef.current) return;
                autoCollapsedRef.current = false;
                collapsedRef.current = false;
                setCollapsed(false);
            }
        };

        applyWidth(host.getBoundingClientRect().width);
        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (entry) applyWidth(entry.contentRect.width);
        });
        observer.observe(host);
        return () => observer.disconnect();
    }, []);

    /** 手动开关侧栏：以用户意图为准，不参与自动收起/展开 */
    const toggleSider = useCallback(() => {
        const next = !collapsedRef.current;
        autoCollapsedRef.current = false;
        manualExpandRef.current = !next;
        collapsedRef.current = next;
        setCollapsed(next);
    }, []);

    const expandSiderManually = useCallback(() => {
        autoCollapsedRef.current = false;
        manualExpandRef.current = true;
        collapsedRef.current = false;
        setCollapsed(false);
    }, []);

    const [menuKeyword, setMenuKeyword] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    /**
     * 刷新恢复：只读一次 sessionStorage。
     *
     * 恢复的是 L1（页签集合/激活项）+ L2（view/params）；页面内部状态不恢复，
     * 页面挂载后会按 params 重新取数。
     */
    const [initialTabs] = useState(() => {
        const snapshot = readTabSnapshot(sessionStore(), userInfo?.UserID);
        const tabs: TabMeta[] = [];
        const seen = new Set<string>();
        const push = (tab: TabMeta) => {
            if (seen.has(tab.key)) return;
            seen.add(tab.key);
            tabs.push(tab);
        };
        push(HOME_TAB);
        push(FILES_TAB);
        snapshot?.tabs.forEach(push);

        const activeKey = snapshot?.activeKey && tabs.some((tab) => tab.key === snapshot.activeKey)
            ? snapshot.activeKey
            : HOME_TAB.key;
        return {tabs, activeKey, orgId: snapshot?.orgId ?? ''};
    });
    const snapshotOrgRef = useRef(initialTabs.orgId);
    const [openKeys, setOpenKeys] = useState<string[]>(() => {
        const active = initialTabs.tabs.find((tab) => tab.key === initialTabs.activeKey);
        return active?.trail.slice(0, -1).map((item) => item.view) ?? [];
    });
    // 页签状态由 ContextTabs 持有（右键关闭、keep-alive 都在里面）；
    // 这里只留镜像供菜单高亮 / 窗口标题等周边界面渲染，写操作一律走 ref。
    const [openTabs, setOpenTabs] = useState<TabMeta[]>(initialTabs.tabs);
    const [activeTab, setActiveTab] = useState(initialTabs.activeKey);
    const tabsRef = useRef<ContextTabsHandle<TabMeta>>(null);
    /** 请求日志抽屉：可见性归壳，采集开关归 api/http-trace（关抽屉不影响记录） */
    const [httpLogOpen, setHttpLogOpen] = useState(false);
    /** 抽屉是否已经加载过（首次打开才拉 chunk；关掉不卸载，保留关闭动画与选中行） */
    const [httpLogMounted, setHttpLogMounted] = useState(false);
    const traceEnabled = useSyncExternalStore(subscribeHttpTrace, getHttpTraceEnabled);
    /**
     * 日志入口只给调试环境与超管。
     * 旧客户端是「双击状态栏的环境文本」这种隐藏手势，这里给一个明确的按钮，
     * 但同样不该让普通用户看到 —— 它会暴露 token 与请求体。
     */
    const canViewHttpLog = isDebugEnv || Boolean(userInfo?.IsSuperAdmin);
    const handleTabsChange = useCallback((tabs: TabMeta[], active: string) => {
        setOpenTabs(tabs);
        setActiveTab(active);
        /*
         * 立刻把当前页签告诉请求层，而不是等 effect：页面挂载时就会发请求，
         * 子组件的 effect 先于父组件跑，晚一帧写会把首批请求记到上一个页签上。
         */
        setActiveView(tabs.find((tab) => tab.key === active)?.view ?? '');
        // 快照写入跟着页签变化走（右键关闭、标题变化、激活切换都会经过这里）。
        // 固定页签不存：它们每次启动都会重新加入，存了反而可能造成顺序/重复问题。
        const persistedTabs = tabs.filter(
            (tab) => tab.key !== HOME_TAB.key && tab.key !== FILES_TAB.key,
        );
        writeTabSnapshot(sessionStore(), userInfo?.UserID, {
            orgId: serviceOrg || snapshotOrgRef.current,
            activeKey: active,
            tabs: persistedTabs,
        });
    }, [serviceOrg, userInfo?.UserID]);

    // 停靠期间文件页签整块去右栏：主界面页签栏隐藏它（状态保留，取消固定原样回来）
    const filesHiddenKeys = useMemo(
        () => (filesDock.docked ? [FILES_TAB.key] : []),
        [filesDock.docked],
    );

    /**
     * 发布菜单只留下已经有页面目录的叶子；调试环境保持后端菜单原样。
     * 父级节点只负责分组，是否存在 index 不影响它保留可见子项。
     */
    const visibleMenuTree = useMemo(
        () => filterAvailableMenuTree(menuTree, hasRegisteredView, serviceOrg),
        [menuTree, serviceOrg],
    );

    /**
     * 组织切换后回到工作台：开着的页签都是按旧组织取数的，留在原页会显示错组织的数据。
     * 清空页面实例缓存并重置页签，让一切从新组织重新加载。epoch 初始为 0，不触发。
     */
    const prevOrgEpoch = useRef(orgEpoch);
    useEffect(() => {
        if (orgEpoch === prevOrgEpoch.current) return;
        prevOrgEpoch.current = orgEpoch;
        snapshotOrgRef.current = serviceOrg || snapshotOrgRef.current;
        tabsRef.current?.reset([HOME_TAB, FILES_TAB], HOME_TAB.key);
        setOpenKeys([]);
    }, [orgEpoch, serviceOrg]);

    /**
     * 刷新时 sessionStorage 里的快照可能来自另一个组织。
     * 组织是异步从响应头拿到的，所以等 serviceOrg 到达后校验一次；
     * 不一致就回到工作台，避免把 A 组织的页签继续挂在 B 组织下取数。
     */
    const restoredOrgCheckedRef = useRef(false);
    useEffect(() => {
        if (!serviceOrg) return;
        snapshotOrgRef.current = serviceOrg;
        if (restoredOrgCheckedRef.current) return;
        restoredOrgCheckedRef.current = true;
        if (initialTabs.orgId && initialTabs.orgId !== serviceOrg) {
            tabsRef.current?.reset([HOME_TAB, FILES_TAB], HOME_TAB.key);
        }
    }, [serviceOrg, initialTabs.orgId]);

    /** View -> 菜单元数据（标签名 + 从根到当前的层级，用于面包屑） */
    const menuMetaMap = useMemo(() => {
        const map = new Map<string, MenuMeta>();
        const walk = (nodes: DesktopMenu[], trail: ViewTrailItem[]) => {
            nodes.forEach((node) => {
                if (node.IsAction) {
                    if (node.Children) walk(node.Children, trail);
                    return;
                }
                const nextTrail = [...trail, {view: node.View, name: node.MenuName}];
                map.set(node.View, {label: node.MenuName, trail: nextTrail});
                if (node.Children) walk(node.Children, nextTrail);
            });
        };
        walk(visibleMenuTree, []);
        return map;
    }, [visibleMenuTree]);

    /**
     * 菜单权限加载完成后，剪掉已无权限/已下线的页签，并用当前菜单刷新标题与面包屑。
     *
     * menuMetaMap 为空时不动：可能是权限请求失败，不能据此把用户刚恢复的页签清空。
     * 固定页签（工作台/文件浏览）不受菜单权限影响。
     */
    useEffect(() => {
        if (menuLoading || menuMetaMap.size === 0) return;
        const handle = tabsRef.current;
        if (!handle) return;

        const current = handle.getTabs();
        const next: TabMeta[] = [];
        let removed = false;

        current.forEach((tab) => {
            if (tab.key === HOME_TAB.key || tab.key === FILES_TAB.key) {
                next.push(tab);
                return;
            }
            const registeredView = resolveViewPath(tab.view);
            const menuMeta = menuMetaMap.get(registeredView ?? tab.view);
            if (!menuMeta) {
                /*
                 * 代码打开的页面不一定是菜单项（例如调试快捷入口）。
                 * 快照里没有菜单面包屑（trail 为空）且 registry 仍能解析时保留；
                 * 菜单页失去权限/下线时 trail 一定非空，按失效处理。
                 */
                if (registeredView && tab.trail.length === 0) {
                    next.push(tab);
                    return;
                }
                removed = true;
                return;
            }
            next.push(
                tab.label === menuMeta.label && sameTrail(tab.trail, menuMeta.trail)
                    ? tab
                    : {...tab, label: menuMeta.label, trail: menuMeta.trail},
            );
        });

        const activeKey = handle.getActiveKey();
        if (removed) {
            const nextActive = next.some((tab) => tab.key === activeKey) ? activeKey : HOME_TAB.key;
            handle.reset(next, nextActive);
            return;
        }

        // 只更新标题/面包屑时走 updateTab，不重建页面实例
        next.forEach((tab, index) => {
            if (tab === current[index]) return;
            handle.updateTab(tab.key, {label: tab.label, trail: tab.trail});
        });
    }, [menuLoading, menuMetaMap]);

    const displayTree = useMemo(
        () => filterMenuTree(
            visibleMenuTree,
            menuKeyword,
            (node) => t(node.MenuName, {scope: 'menu'}),
        ),
        [visibleMenuTree, menuKeyword, t],
    );
    const menuItems = useMemo(
        () => buildMenuItems(
            displayTree,
            0,
            collapsed,
            (node) => t(node.MenuName, {scope: 'menu'}),
        ),
        [displayTree, collapsed, t],
    );

    /**
     * 界面桥用的导航清单：权限过滤后的菜单，**只留已接入界面桥的页面**，平铺成 {view, title, trail}。
     *
     * 用菜单的 View 与名称而不是 URL：模型按业务名称选页面，猜 URL 对它没有意义
     * （页面解析走 `resolveView` 的「精确命中 → 逐级取祖先 → 兜底列表页」规则）。
     *
     * 为什么过滤：没接桥的页面（通用列表页 ViewPage 就是）agent 打开后既看不到数据、
     * 也执行不了任何命令，列出来只会让它白跑一趟。判定依据是页面目录下有没有 `bridged.ts`。
     */
    const navItems = useMemo<UINavItem[]>(
        () =>
            [...menuMetaMap.entries()]
                .filter(([view]) => isBridgedView(view))
                .map(([view, meta]) => {
                    const description = pageDescription(view);
                    if (isDebugEnv && !description) {
                        console.warn(
                            `[menu-description] ${view} 已接入界面桥，但目录下缺少 description.md；` +
                            '请运行 npm run menu:descriptions',
                        );
                    }
                    return {
                        view,
                        title: t(meta.label, {scope: 'menu'}),
                        description,
                        trail: meta.trail.map((item) => t(item.name, {scope: 'menu'})),
                    };
                }),
        [menuMetaMap, t],
    );

    /**
     * 左侧菜单的高亮项：**用 view**（菜单项的 key），不是页签 key。
     * 页签 key 可能带 `::实例标识` 后缀，同一个菜单可以同时开着好几个页签，
     * 高亮的是它们共同的菜单节点。
     */
    const activeView = useMemo(() => {
        const active = openTabs.find((tab) => tab.key === activeTab);
        return active?.view ?? '';
    }, [openTabs, activeTab]);

    /** 兜底同步：初次挂载、以及不经 onChange 的页签变化（如组织切换重置）也要让请求层知道 */
    useEffect(() => {
        setActiveView(activeView);
    }, [activeView]);

    /**
     * 高亮用的菜单节点：`activeView` 可能是**带业务后缀的 View**
     * （详情页 `V0386_V0387_V0388_<单号>` 这种），菜单树里没有这一项，
     * 拿它去比 `selectedKeys` 会让左侧一个都不亮。这里归一化到它解析到的那个菜单。
     *
     * 注意别把 `activeView` 本身改掉：界面桥的工作台宿主用它取页面宿主，
     * 那必须是**完整 View**（带后缀），否则详情页签的桥会去拿列表页签的宿主。
     */
    const activeMenuView = useMemo(
        () => (activeView ? (resolveViewPath(activeView) ?? activeView) : ''),
        [activeView],
    );

    /**
     * 打开（或激活）一个页签。
     *
     * 同一个 key 再次打开时：
     * - 参数没变 → 只激活，不动页面状态与标题；
     * - 参数变了 → 换参数并重建页面（否则页面内部还拿着旧参数）。
     */
    const openTab = useCallback(
        (meta: TabMeta) => {
            isDebugEnv && console.log("打开页面", meta.label, meta.view);
            const handle = tabsRef.current;
            if (!handle) return;
            const current = handle.getTabs().find((tab) => tab.key === meta.key);
            if (!current) {
                handle.openTab(meta);
            } else if (sameParams(current.params, meta.params)) {
                // 显式传了标题就以它为准；没传则保留页面自己设的标题
                if (meta.customTitle !== undefined && meta.customTitle !== current.customTitle) {
                    handle.updateTab(meta.key, {customTitle: meta.customTitle});
                }
                handle.setActive(meta.key);
            } else {
                // 参数变了：重建页面（清内容缓存），标题一并重置由页面按新数据再设
                handle.openTab(
                    {...current, params: meta.params, customTitle: meta.customTitle},
                    {rebuild: true},
                );
            }
            const ancestors = meta.trail.slice(0, -1).map((item) => item.view);
            if (ancestors.length) {
                setOpenKeys((prev) => Array.from(new Set([...prev, ...ancestors])));
            }
        },
        [],
    );

    /**
     * ui_navigate 打开页面前的页签回收。
     *
     * 只挂在 agent 的工作台宿主上，用户点菜单/页面里 openView 都不经过这里：
     * 长期运行的 agent 不断开新页签会让 keep-alive 的页面实例无限累积，
     * 到上限后先关掉旧业务页签（当前激活页与目标页除外）。
     */
    const recycleTabs = useCallback(
        (view: string, params?: Record<string, unknown>) => {
            const handle = tabsRef.current;
            if (!handle) return;
            const targetKey = buildTabKey(view, instanceOfParams(params));
            const closing = tabsToRecycle(
                handle.getTabs().filter(isClosableTab),
                targetKey,
                handle.getActiveKey(),
            );
            if (closing.length > 0) handle.closeTabs(closing);
        },
        [],
    );

    /**
     * 暴露给业务页面的跳转能力，见 store/tabs.tsx。
     * 页面只依赖「传 View + 参数」这个抽象，不关心底层的标签页状态怎么存 ——
     * 所以将来若把标签页改成 URL 驱动，只需换掉这里的实现，页面代码不用动。
     *
     * 页签怎么区分（见 store/tab-key.ts）：
     * - 菜单点进来的：实例标识为空 → key 就是 view，**同一菜单永远只有一个页签**；
     * - 代码 openView 的：实例标识 = 参数指纹（或业务指定的 tabKey）
     *   → 参数一样是同一个页签，参数不一样各开一个，可以同时看几张单子。
     */
    const tabsApi = useMemo<TabsApi>(
        () => ({
            openView: (view, params, options) => {
                /*
                 * 菜单树里有就用它的标签名与面包屑，没有就退化成 View 本身。
                 *
                 * 查表前先按 registry 的规则归一化：业务可以传**带后缀的 View**
                 * （如详情页 `V0386_V0387_V0388_<单号>`，让同一菜单下每张单各占一个页签），
                 * 这种 View 在菜单树里必然查不到，但它解析到的页面就是那个菜单，
                 * 面包屑仍该是「生产管理 > 打样单」，不该是空的。
                 */
                const menuMeta = menuMetaMap.get(resolveViewPath(view) ?? view);
                const instance = options?.tabKey ?? instanceOfParams(params);
                openTab({
                    key: buildTabKey(view, instance),
                    view,
                    label: menuMeta?.label ?? view,
                    customTitle: options?.title,
                    trail: menuMeta?.trail ?? [],
                    params,
                });
            },
            openFiles: () => openTab(FILES_TAB),
        }),
        [openTab, menuMetaMap],
    );

    useEffect(() => {
        onTabsApi?.(tabsApi);
    }, [onTabsApi, tabsApi]);

    /*
     * 界面桥（工作台级）：把「你在哪、能去哪」交给 agent。
     *
     * 常驻在这里而不是业务页里 —— 用户停在主页、没进任何业务页面时，
     * agent 也能被正确告知工作台状态与可打开的页面。页面里注册的是另一半
     * （这一页能做什么、怎么操作）。
     */
    useWorkbenchBridge({
        currentView: () => activeView,
        navigation: () => navItems,
        // 菜单里有没有这一项（不论接没接桥）：桥用它把 navigate 的失败原因说准
        canOpen: (view) => menuMetaMap.has(view),
        recycleTabs,
        openView: (view, params) => tabsApi.openView(view, params),
    });

    const handleMenuClick = useCallback(
        (info: { key: string }) => {
            const menuMeta = menuMetaMap.get(info.key);
            // 菜单进来的实例标识为空 → 永远是「view」这一个页签，已开着就只激活
            if (menuMeta) {
                openTab({
                    key: buildTabKey(info.key, ''),
                    view: info.key,
                    label: menuMeta.label,
                    trail: menuMeta.trail,
                });
            }
            // 选中菜单后收起搜索并还原完整菜单树
            setSearchOpen(false);
            setMenuKeyword('');
        },
        [openTab, menuMetaMap],
    );

    /**
     * 页面运行时改写自己页签的标题（订单号之类），见 store/tab-title-context.ts。
     * 只改 openTabs 里的那一项，页面元素缓存不动 → 不会导致页面重挂载。
     */
    const setTabTitle = useCallback((tabKey: string, title: string | undefined) => {
        const handle = tabsRef.current;
        if (!handle) return;
        const current = handle.getTabs().find((tab) => tab.key === tabKey);
        if (!current || current.customTitle === title) return;
        handle.updateTab(tabKey, {customTitle: title});
    }, []);


    const handleMenuSearch = useCallback(
        (value: string) => {
            setMenuKeyword(value);
            if (value.trim()) {
                setOpenKeys(collectSubmenuKeys(filterMenuTree(
                    visibleMenuTree,
                    value,
                    (node) => t(node.MenuName, {scope: 'menu'}),
                )));
            }
        },
        [t, visibleMenuTree],
    );

    const handleLogout = useCallback(() => {
        clearTabSnapshot(sessionStore(), userInfo?.UserID);
        logout();
        navigate('/login', {replace: true});
    }, [logout, navigate, userInfo?.UserID]);

    const userMenuItems = useMemo(
        () => ({
            items: [
                {key: 'logout', icon: <LogoutOutlined/>, label: t('退出登录'), onClick: handleLogout},
            ],
        }),
        [handleLogout, t],
    );

    const renderTabContent = useCallback(
        (meta: TabMeta) => {
            // keep-alive 缓存由 ContextTabs 按 key 持有，这里只负责纯渲染
            if (meta.key === HOME_TAB.key) return <Dashboard/>;
            if (meta.key === FILES_TAB.key) {
                // 面板上下文（agent / 附件 / 页签存档）走 useFilesDock，
                // 保证 keep-alive 缓存元素也能读到最新值；
                // 主页签不可关闭（与工作台同级），面板不显示关闭按钮，只留固定入口
                return <WorkbenchFilePanel/>;
            }
            // 页面组件按 **view** 解析（页签 key 可能带 `::实例标识` 后缀，不是 View 路径）
            const PageComponent = resolveView(meta.view);
            // 作用域绑定到「本页签自己的 key」：页面改标题时只改自己那个页签，不会串到别的页签
            const scope: TabTitleScope = {
                tabKey: meta.key,
                baseLabel: t(meta.label, {scope: 'menu'}),
                setTitle: (title: string | undefined) => setTabTitle(meta.key, title),
            };
            return (
                <PageLocaleProvider code={resolveViewPath(meta.view) ?? meta.view}>
                    <TabTitleContext.Provider value={scope}>
                        {/*
                         * 「本页签是不是激活的」：页签是 keep-alive 的，切回来不会重挂载，
                         * 页面靠这个值判断「我又被看见了」并自己重拉数据（见 store/tab-active-context）。
                         */}
                        <TabActiveContext.Provider value={meta.key === activeTab}>
                            <Suspense
                                // key 带上参数：业务指定了 tabKey 时，同一个页签可能被换成另一组参数，
                                // 带上参数才能强制重建，让页面拿到新参数
                                // （不然 React 会复用组件实例，只更新 props，页面内部的初始状态还是旧的）
                                key={`${meta.key}::${JSON.stringify(meta.params ?? null)}`}
                                fallback={
                                    <div style={{textAlign: 'center', padding: '48px 0'}}>
                                        <Spin/>
                                    </div>
                                }
                            >
                                <PageComponent view={meta.view} trail={meta.trail} params={meta.params}/>
                            </Suspense>
                        </TabActiveContext.Provider>
                    </TabTitleContext.Provider>
                </PageLocaleProvider>
            );
        },
        [setTabTitle, t, activeTab],
    );

    /**
     * 窗口标题跟着当前页签走。
     *
     * 桌面壳那边（MyGo）默认让原生窗口标题跟随页面的 `<title>`（没注册阻止逻辑），
     * 所以这里改 document.title 就同时改了浏览器标签页与桌面窗口标题。
     */
    useEffect(() => {
        const active = openTabs.find((tab) => tab.key === activeTab);
        const title = active ? displayTitle(active, t) : '';
        document.title = title ? `${title} - AI Worker` : 'AI Worker';
    }, [openTabs, activeTab, t]);


    return (
        <Layout ref={shellRef} style={{height: '100%', overflow: 'hidden'}}>
            <Sider
                className="main-sider"
                trigger={null}
                collapsible
                collapsed={collapsed}
                theme="light"
                width={220}
                style={{borderRight: '1px solid #f0f0f0', boxShadow: '1px 0 4px rgba(0,0,0,0.04)'}}
            >
                <div
                    style={{
                        height: 64,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: collapsed ? 16 : 18,
                        fontWeight: 700,
                        letterSpacing: 1,
                        overflow: 'hidden',
                        whiteSpace: 'nowrap',
                        color: '#1890ff',
                        borderBottom: '1px solid #f0f0f0',
                        flex: '0 0 auto',
                    }}
                >
                    {collapsed ? 'AW' : 'AI数字员工'}
                </div>
                <div className="main-sider-menu">
                    {menuLoading ? (
                        <div style={{textAlign: 'center', padding: '24px 0'}}>
                            <Spin size="small"/>
                        </div>
                    ) : (
                        <Menu
                            theme="light"
                            mode="inline"
                            items={menuItems}
                            selectedKeys={activeMenuView ? [activeMenuView] : []}
                            openKeys={openKeys}
                            onOpenChange={setOpenKeys}
                            onClick={handleMenuClick}
                        />
                    )}
                </div>
                <div className="main-sider-footer">
                    {searchOpen && !collapsed ? (
                        <Input
                            autoFocus
                            allowClear
                            size="small"
                            placeholder={t('搜索菜单')}
                            prefix={<SearchOutlined/>}
                            value={menuKeyword}
                            onChange={(event) => handleMenuSearch(event.target.value)}
                            onBlur={() => {
                                if (!menuKeyword) setSearchOpen(false);
                            }}
                        />
                    ) : (
                        <Button
                            type="text"
                            block
                            icon={<SearchOutlined/>}
                            style={{justifyContent: collapsed ? 'center' : 'flex-start'}}
                            onClick={() => {
                                if (collapsed) expandSiderManually();
                                setSearchOpen(true);
                            }}
                        >
                            {collapsed ? undefined : t('菜单搜索')}
                        </Button>
                    )}
                </div>
            </Sider>
            <Layout>
                <Header
                    style={{
                        padding: '0 16px',
                        background: colorBgContainer,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
                        zIndex: 1,
                    }}
                >
                    <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
                        <Button
                            type="text"
                            icon={collapsed ? <MenuUnfoldOutlined/> : <MenuFoldOutlined/>}
                            onClick={toggleSider}
                        />
                        <Button type="text" icon={<HomeOutlined/>} onClick={() => openTab(HOME_TAB)}/>
                        <Tooltip title={t('文件浏览')}>
                            <Button type="text" icon={<FolderOpenOutlined/>} onClick={() => openTab(FILES_TAB)}/>
                        </Tooltip>
                    </div>
                    <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
                        {canViewHttpLog && (
                            <Tooltip title={traceEnabled ? t('请求日志（记录中）') : t('请求日志')}>
                                <Badge dot={traceEnabled} offset={[-3, 3]}>
                                    <Button
                                        type="text"
                                        icon={<BugOutlined/>}
                                        onClick={() => {
                                            setHttpLogMounted(true);
                                            setHttpLogOpen(true);
                                        }}
                                        aria-label={t('请求日志')}
                                    />
                                </Badge>
                            </Tooltip>
                        )}
                        <LanguageSwitcher/>
                        {serviceOrg && (
                            <Tag
                                icon={<ClusterOutlined/>}
                                color="blue"
                                style={{margin: 0, display: 'inline-flex', alignItems: 'center', gap: 4}}
                            >
                                {ORG_NAME(serviceOrg)}
                            </Tag>
                        )}
                        <Dropdown menu={userMenuItems} placement="bottomRight">
                            <div style={{cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8}}>
                                <Avatar size="small" icon={<UserOutlined/>}/>
                                <Text>{userInfo?.EmpName ?? userInfo?.EmpID ?? ''}</Text>
                            </div>
                        </Dropdown>
                    </div>
                </Header>
                <Content style={{margin: 4, overflow: 'hidden'}}>
                    {/* 页面组件通过 useTabs() 拿跳转能力，所以 Provider 要包住 Tabs 的内容 */}
                    <TabsContext.Provider value={tabsApi}>
                        <div className="main-content-panel">
                            <ContextTabs
                                ref={tabsRef}
                                className="main-tabs"
                                initialTabs={initialTabs.tabs}
                                initialActiveKey={initialTabs.activeKey}
                                isClosable={isClosableTab}
                                hiddenKeys={filesHiddenKeys}
                                renderLabel={(tab) => displayTitle(tab, t)}
                                renderContent={renderTabContent}
                                onChange={handleTabsChange}
                            />
                        </div>
                    </TabsContext.Provider>
                </Content>
            </Layout>
            {/* 抽屉挂在壳里，与页签状态无关：切页签不会关掉它，采集也不依赖它开着 */}
            {canViewHttpLog && httpLogMounted && (
                <Suspense fallback={null}>
                    <HttpLogPanel open={httpLogOpen} onClose={() => setHttpLogOpen(false)}/>
                </Suspense>
            )}
        </Layout>
    );
};

export default MainLayout;
