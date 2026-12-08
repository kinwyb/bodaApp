/**
 * 工作台布局：左中右三块 —— 后台主界面、Agent 助手、文件浏览面板。
 *
 * 文件面板（WorkbenchFilePanel）默认收起：点对话里的附件或顶栏文件夹按钮展开，
 * 里面是 agent 工作区目录树 + file-viewer 独立服务的预览 iframe（只读）。
 *
 * 为什么不用 antd 的 Splitter：这里只要「一条可拖拽的竖向分隔 + 面板能整块收起」，
 * 而 Splitter 会给两侧都套一层 Panel（自己管尺寸与动画），
 * 与 MainLayout / AgentChatPage 内部的 flex 高度链容易打架（见 index.css 里
 * .splitter-pane-body 那段注释）。所以用一个普通 flex 容器 + 6px 的拖拽条自己算宽度。
 *
 * 宽度与折叠状态记在 localStorage：开合是「用户偏好」，不该每次进主界面都重置。
 *
 * 本文件按项目约定只导出组件。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, ConfigProvider, Tooltip } from 'antd';
import { MenuFoldOutlined, MenuUnfoldOutlined, RobotOutlined } from '@ant-design/icons';

import AgentChatPage from '../pages/agent';
import { AgentFilePreviewContext } from '../pages/agent/files';
import type { AgentFilePreviewApi, AgentFilePreviewTarget } from '../pages/agent/files';
import {
  FilesDockContext,
  type AgentFilePreviewRequest,
  type FileTab,
} from '../store/files-dock-context';
import type { TabsApi } from '../store/tabs';
import MainLayout from './MainLayout';
import WorkbenchFilePanel from './WorkbenchFilePanel';
import './workbench.css';
import { useI18n } from '@/i18n/context';

/** 用户偏好：左侧 Agent 面板宽度 / 是否收起 */
const WIDTH_KEY = 'boda_workbench.agent_width';
const COLLAPSED_KEY = 'boda_workbench.agent_collapsed';
const FILES_WIDTH_KEY = 'boda_workbench.files_width';
const FILES_OPEN_KEY = 'boda_workbench.files_open';

/**
 * 右边助手实际占掉的宽度，写到 :root 上供 workbench.css 收窄弹窗遮罩用。
 *
 * 必须写 :root（html）而不是 .workbench：antd 的 Modal 挂在 body 下，
 * 不是 .workbench 的后代，读不到局部作用域的 CSS 变量。
 */
const OCCUPIED_VAR = '--workbench-right-occupied';
/** 收起态窄轨宽度（与 .workbench-rail 的 flex-basis 对齐） */
const RAIL_WIDTH = 44;
/** 分隔条宽度（与 .workbench-divider 的 flex-basis 对齐） */
const DIVIDER_WIDTH = 6;

/** 首次进入时的默认宽度（够放下气泡与输入框，又不至于把后台压得太窄） */
const DEFAULT_WIDTH = 480;
/** 左侧最小宽度：再窄输入框和顶栏就挤成两行了（实测 360 以内顶栏开始掉行） */
const AGENT_MIN_WIDTH = 360;
/** 助手最大宽度：与欢迎页内容上限保持一致，再宽两侧只会留白，拖到这里就停 */
const AGENT_MAX_WIDTH = 860;
/** 右侧后台最小宽度：主界面自带 220px 菜单栏，再窄内容区就没法用了（Dashboard 的卡片会竖排） */
const MAIN_MIN_WIDTH = 720;
/** 文件面板默认宽度：目录树 220px + 预览区约 400px，A4 文档不至于缩得太小 */
const DEFAULT_FILES_WIDTH = 640;
/** 文件面板最小宽度：再窄预览区就只剩一条缝了 */
const FILES_MIN_WIDTH = 420;

/** 把助手宽度收敛到「各栏都还可用」的区间里（extra 是文件面板占掉的宽度） */
function clampWidth(width: number, viewport: number, extra = 0): number {
  const max = Math.min(
    AGENT_MAX_WIDTH,
    Math.max(AGENT_MIN_WIDTH, viewport - MAIN_MIN_WIDTH - extra),
  );
  const safe = Number.isFinite(width) ? width : DEFAULT_WIDTH;
  return Math.round(Math.min(Math.max(safe, AGENT_MIN_WIDTH), max));
}

/** 文件面板宽度收敛：后台与助手（或窄轨）占掉的空间不能再抢 */
function clampFilesWidth(width: number, viewport: number, agentOccupied: number): number {
  const max = Math.max(FILES_MIN_WIDTH, viewport - MAIN_MIN_WIDTH - agentOccupied - DIVIDER_WIDTH);
  const safe = Number.isFinite(width) ? width : DEFAULT_FILES_WIDTH;
  return Math.round(Math.min(Math.max(safe, FILES_MIN_WIDTH), max));
}

/** 读上次的宽度：本地存的值可能来自更大的屏幕，先按当前视口收敛一次 */
function readStoredWidth(): number {
  try {
    const raw = localStorage.getItem(WIDTH_KEY);
    const stored = raw === null ? DEFAULT_WIDTH : Number(raw);
    return clampWidth(stored, window.innerWidth);
  } catch {
    // 隐私模式等拿不到 localStorage 的场景：不因此打不开界面
    return clampWidth(DEFAULT_WIDTH, window.innerWidth);
  }
}

function readStoredCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function readStoredFilesWidth(): number {
  try {
    const raw = localStorage.getItem(FILES_WIDTH_KEY);
    const stored = raw === null ? DEFAULT_FILES_WIDTH : Number(raw);
    return clampFilesWidth(stored, window.innerWidth, 0);
  } catch {
    return clampFilesWidth(DEFAULT_FILES_WIDTH, window.innerWidth, 0);
  }
}

function readStoredFilesOpen(): boolean {
  try {
    return localStorage.getItem(FILES_OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

const WorkbenchLayout: React.FC = () => {
  const { t } = useI18n();
  const [agentWidth, setAgentWidth] = useState<number>(readStoredWidth);
  const [collapsed, setCollapsed] = useState<boolean>(readStoredCollapsed);
  const [docked, setDockedState] = useState<boolean>(readStoredFilesOpen);
  const [filesWidth, setFilesWidth] = useState<number>(readStoredFilesWidth);
  /** 对话里点开/自动打开的附件批次（面板按批次消费后回执） */
  const [previewRequests, setPreviewRequests] = useState<AgentFilePreviewRequest[]>([]);
  const previewRequestIdRef = useRef(0);
  /** 对话当前 agent，文件面板的目录树跟着它走 */
  const [chatAgent, setChatAgent] = useState('');
  /** 文件页签存档（含 Blob）：面板在主页面 / 右栏之间换宿主重挂载时恢复 */
  const [fileTabs, setFileTabs] = useState<{ tabs: FileTab[]; active: string }>({ tabs: [], active: '' });
  /** 主界面页签能力：打开文件浏览页签用 */
  const tabsApiRef = useRef<TabsApi | null>(null);
  const handleTabsApi = useCallback((api: TabsApi) => {
    tabsApiRef.current = api;
  }, []);
  const handleFileTabsChange = useCallback((tabs: FileTab[], active: string) => {
    setFileTabs({ tabs, active });
  }, []);

  // 记住偏好（写失败不影响使用）
  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(agentWidth));
    } catch {
      /* 忽略：存不下就每次用默认值 */
    }
  }, [agentWidth]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0');
    } catch {
      /* 同上 */
    }
  }, [collapsed]);

  useEffect(() => {
    try {
      localStorage.setItem(FILES_WIDTH_KEY, String(filesWidth));
      localStorage.setItem(FILES_OPEN_KEY, docked ? '1' : '0');
    } catch {
      /* 同上 */
    }
  }, [filesWidth, docked]);

  // 窗口变小 / 显示器切换后重新收敛，避免后台被压没；挂载时也跑一次，
  // 把「上次在大屏存的宽度」按当前视口与文件面板占位收敛掉
  useEffect(() => {
    const handleResize = () => {
      const viewport = window.innerWidth;
      const filesExtra = docked ? filesWidth + DIVIDER_WIDTH : 0;
      setAgentWidth((current) => clampWidth(current, viewport, filesExtra));
      if (docked) {
        const agentOccupied = collapsed ? RAIL_WIDTH : agentWidth + DIVIDER_WIDTH;
        setFilesWidth((current) => clampFilesWidth(current, viewport, agentOccupied));
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [docked, filesWidth, collapsed, agentWidth]);

  /**
   * 把「助手占掉多宽」广播给全局，让 antd 的弹窗遮罩只盖住左侧后台。
   *
   * antd 的 Modal 挂在 body 下、position:fixed 铺满视口，默认会把右侧助手一起盖住 ——
   * 而助手的价值恰恰是弹窗填到一半时补充说明、指着页面继续操作，被盖住就没法用了。
   * 宽度跟着拖拽与收起实时变，所以用 CSS 变量而不是写死数值；离开工作台时清掉
   * （其他路由没有这个变量 → 弹窗照旧盖满全屏）。
   */
  useEffect(() => {
    const root = document.documentElement;
    const agentOccupied = collapsed ? RAIL_WIDTH : agentWidth + DIVIDER_WIDTH;
    const occupied = agentOccupied + (docked ? filesWidth + DIVIDER_WIDTH : 0);
    root.style.setProperty(OCCUPIED_VAR, `${occupied}px`);
    return () => {
      root.style.removeProperty(OCCUPIED_VAR);
    };
  }, [agentWidth, collapsed, docked, filesWidth]);

  /**
   * 停靠开关。固定到右栏前先腾地方：优先压缩助手宽度，实在放不下就把助手收成窄轨。
   * 后台的最小宽度始终不让 —— 它是干活的主界面。
   */
  const setDocked = useCallback(
    (next: boolean) => {
      if (!next) {
        setDockedState(false);
        return;
      }
      const viewport = window.innerWidth;
      const agentOccupied = collapsed ? RAIL_WIDTH : agentWidth + DIVIDER_WIDTH;
      let nextAgentOccupied = agentOccupied;
      if (viewport - MAIN_MIN_WIDTH - DIVIDER_WIDTH - agentOccupied < FILES_MIN_WIDTH) {
        const agentRoom = viewport - MAIN_MIN_WIDTH - DIVIDER_WIDTH - FILES_MIN_WIDTH;
        if (!collapsed && agentRoom >= AGENT_MIN_WIDTH + DIVIDER_WIDTH) {
          const narrowed = clampWidth(agentRoom - DIVIDER_WIDTH, viewport);
          setAgentWidth(narrowed);
          nextAgentOccupied = narrowed + DIVIDER_WIDTH;
        } else {
          setCollapsed(true);
          nextAgentOccupied = RAIL_WIDTH;
        }
      }
      setFilesWidth((current) => clampFilesWidth(current, viewport, nextAgentOccupied));
      setDockedState(true);
  }, [collapsed, agentWidth]);

  /** 顶栏文件夹按钮：打开（或激活）主界面的文件浏览页签；已停靠时右栏常驻，无需动作 */
  const showFiles = useCallback(() => {
    if (!docked) tabsApiRef.current?.openFiles();
  }, [docked]);

  const ackPreviewRequests = useCallback((ids: number[]) => {
    if (ids.length === 0) return;
    const done = new Set(ids);
    setPreviewRequests((prev) => prev.filter((item) => !done.has(item.id)));
  }, []);

  /** 对话附件入口：一批文件一次入队；未停靠时打开文件页签，停靠时右栏面板自行接收 */
  const openFiles = useCallback(
    (targets: AgentFilePreviewTarget[], options?: { activateFirst?: boolean }) => {
      if (targets.length === 0) return;
      previewRequestIdRef.current += 1;
      setPreviewRequests((prev) => [
        ...prev,
        {
          id: previewRequestIdRef.current,
          targets,
          activateFirst: options?.activateFirst ?? true,
        },
      ]);
      if (!docked) tabsApiRef.current?.openFiles();
    },
    [docked],
  );

  const openFile = useCallback(
    (target: AgentFilePreviewTarget) => openFiles([target], { activateFirst: true }),
    [openFiles],
  );

  const previewApi = useMemo<AgentFilePreviewApi>(
    () => ({ openFile, openFiles }),
    [openFile, openFiles],
  );

  const filesDockValue = useMemo(
    () => ({
      agent: chatAgent,
      previewRequests,
      ackPreviewRequests,
      docked,
      canDock: true,
      setDocked,
      tabs: fileTabs.tabs,
      active: fileTabs.active,
      onTabsChange: handleFileTabsChange,
    }),
    [
      chatAgent,
      previewRequests,
      ackPreviewRequests,
      docked,
      setDocked,
      fileTabs,
      handleFileTabsChange,
    ],
  );

  /**
   * 拖拽分隔条调宽度。
   *
   * 监听挂在 window 上而不是分隔条本身：鼠标划出 6px 的细条也不会中断拖拽。
   * 拖拽期间给 body 加类，统一改光标并禁掉文本选中（否则会把两侧内容刷蓝）。
   */
  const handleDragStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();

      const startX = event.clientX;
      const startWidth = agentWidth;

      const handleMove = (moveEvent: PointerEvent) => {
        // 分隔条在助手左边：指针往左拖（delta 为负）才是变宽，所以取反
        const filesExtra = docked ? filesWidth + DIVIDER_WIDTH : 0;
        setAgentWidth(clampWidth(startWidth - (moveEvent.clientX - startX), window.innerWidth, filesExtra));
      };
      const handleUp = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
        document.body.classList.remove('workbench-resizing');
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
      document.body.classList.add('workbench-resizing');
    },
    [agentWidth, docked, filesWidth],
  );

  /** 双击分隔条：宽度回到默认值 */
  const handleResetWidth = useCallback(() => {
    const filesExtra = docked ? filesWidth + DIVIDER_WIDTH : 0;
    setAgentWidth(clampWidth(DEFAULT_WIDTH, window.innerWidth, filesExtra));
  }, [docked, filesWidth]);

  /** 文件面板分隔条：与助手同一套拖拽逻辑，只是收敛时让位的对象换成助手 */
  const handleFilesDragStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();

      const startX = event.clientX;
      const startWidth = filesWidth;
      const agentOccupied = collapsed ? RAIL_WIDTH : agentWidth + DIVIDER_WIDTH;

      const handleMove = (moveEvent: PointerEvent) => {
        setFilesWidth(
          clampFilesWidth(startWidth - (moveEvent.clientX - startX), window.innerWidth, agentOccupied),
        );
      };
      const handleUp = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
        document.body.classList.remove('workbench-resizing');
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
      document.body.classList.add('workbench-resizing');
    },
    [filesWidth, collapsed, agentWidth],
  );

  const handleResetFilesWidth = useCallback(() => {
    const agentOccupied = collapsed ? RAIL_WIDTH : agentWidth + DIVIDER_WIDTH;
    setFilesWidth(clampFilesWidth(DEFAULT_FILES_WIDTH, window.innerWidth, agentOccupied));
  }, [collapsed, agentWidth]);

  /** 窄轨展开助手：文件面板开着时要把它的占位也算进收敛 */
  const handleExpandAgent = useCallback(() => {
    setCollapsed(false);
    const filesExtra = docked ? filesWidth + DIVIDER_WIDTH : 0;
    setAgentWidth((current) => clampWidth(current, window.innerWidth, filesExtra));
  }, [docked, filesWidth]);

  return (
    /*
     * 关掉弹窗的焦点锁（focus trap）。
     *
     * antd 的 Modal 默认会把焦点锁在弹窗内：`@rc-component/util` 的 useLockFocus 挂了一个
     * window 级 focusin 监听，焦点一旦离开弹窗就立刻被抢回第一个可聚焦元素。
     * 遮罩虽然只盖左侧了，右侧助手还是点不进输入框 —— 点了、焦点立刻被夺走。
     *
     * 关掉之后右键/点击/输入都正常；代价是弹窗内按 Tab 不再循环（会跑到背后页面上），
     * 键盘用户少了点约束，但换来助手能在弹窗开着时继续用，是这里更想要的行为。
     * 只包在工作台里：/app、/agent、登录页的弹窗保持 antd 默认。
     */
    <ConfigProvider modal={{ focusable: { trap: false } }}>
      {/* 主界面在左、助手居中、文件浏览在右；助手收起时只留一条 44px 窄轨 */}
      <AgentFilePreviewContext.Provider value={previewApi}>
        <FilesDockContext.Provider value={filesDockValue}>
          <div className="workbench">
            <div className="workbench-main">
              <MainLayout onTabsApi={handleTabsApi} />
            </div>

            {/* 分隔条在助手左边：向右收、向左扩 */}
            {collapsed ? null : (
              <div
                className="workbench-divider"
                role="separator"
                aria-orientation="vertical"
                aria-label={t('拖动调整助手面板宽度')}
                onPointerDown={handleDragStart}
                onDoubleClick={handleResetWidth}
              >
                <Tooltip title={t('收起助手')} placement="left">
                  {/* 收起按钮放在分隔条上：这里已经有「向右收」的视觉语义，不必再占顶栏位置。
                      pointerdown 必须拦住，否则按一下就变成开始拖拽。 */}
                  <button
                    type="button"
                    className="workbench-divider-handle"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => setCollapsed(true)}
                  >
                    <MenuUnfoldOutlined />
                  </button>
                </Tooltip>
              </div>
            )}

            {/*
              收起时用 display:none 而不是卸载组件：AgentChatPage 一旦卸载，ws 连接会断、
              正在生成的回答和会话列表都会丢，展开后又得重连重拉。
            */}
            <div
              className={`workbench-agent${collapsed ? ' workbench-agent-hidden' : ''}`}
              style={{ width: agentWidth }}
            >
              <AgentChatPage embedded onOpenFiles={showFiles} onAgentChange={setChatAgent} />
            </div>

            {collapsed ? (
              <div className="workbench-rail">
                <Tooltip title={t('展开智能助手')} placement="left">
                  <Button type="text" icon={<MenuFoldOutlined />} onClick={handleExpandAgent} />
                </Tooltip>
                <RobotOutlined className="workbench-rail-icon" />
                {/* 竖排文字：图标不能塞进这段里（writing-mode 会把它一起转成竖的） */}
                <span className="workbench-rail-text">{t('智能助手')}</span>
              </div>
            ) : null}

            {/* 文件面板：关闭即卸载（iframe/渲染引擎跟着释放），预览目标留在本层，重开接着看 */}
            {docked ? (
              <>
                <div
                  className="workbench-divider"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={t('拖动调整文件面板宽度')}
                  onPointerDown={handleFilesDragStart}
                  onDoubleClick={handleResetFilesWidth}
                />
                <div className="workbench-files" style={{ width: filesWidth }}>
                  <WorkbenchFilePanel
                    onClose={() => setDocked(false)}
                  />
                </div>
              </>
            ) : null}
          </div>
        </FilesDockContext.Provider>
      </AgentFilePreviewContext.Provider>
    </ConfigProvider>
  );
};

export default WorkbenchLayout;
