/**
 * 界面截图：把当前工作台的业务画面渲染成图片，按需给用户看。
 *
 * 用 modern-screenshot 的 DOM 渲染（克隆节点 → SVG foreignObject → canvas）：样式交给浏览器自己画，
 * VTable 的 canvas 表格按 bitmap 克隆，和用户看到的一致。只截视口这一屏 —— VTable 是虚拟滚动，
 * 视口外的行本来就没渲染，整页截出来只有空白。
 *
 * 助手侧栏不属于「界面」：它是对话本身（还带内部工具轨迹），不该跟着截图外发。
 * 弹窗挂在 body 下，有弹窗时截整页并滤掉侧栏；没有弹窗时只截业务区，页面保持原来的宽度。
 */

import { domToBlob } from 'modern-screenshot';

/** 不属于业务界面的工作台节点：助手侧栏、文件面板、拖拽分隔条 */
const EXCLUDED_SELECTOR =
  '.workbench-agent, .workbench-rail, .workbench-files, .workbench-divider';

/** 弹窗 / 浮层：挂在 body 下，只截业务区会漏掉 */
const OVERLAY_SELECTOR = '.ant-modal-wrap, .ant-select-dropdown, .ant-picker-dropdown';

const SHOT_MIME = 'image/jpeg';
const SHOT_QUALITY = 0.85;

export async function captureScreenshot(): Promise<File> {
  // 字体没就绪时克隆出的节点会用回退字体，文字宽度对不上
  if (document.fonts?.ready) await document.fonts.ready;

  const overlayOpen = isVisible(document.querySelector(OVERLAY_SELECTOR));
  const root = overlayOpen
    ? document.body
    : (document.querySelector<HTMLElement>('.workbench-main') ?? document.body);

  const blob = await domToBlob(root, {
    type: SHOT_MIME,
    quality: SHOT_QUALITY,
    scale: 1,
    backgroundColor: '#ffffff',
    // 服务端等回执 10 秒，留出上传时间
    timeout: 8000,
    filter: overlayOpen
      ? (node) => !(node instanceof Element && node.matches(EXCLUDED_SELECTOR))
      : undefined,
  });
  return new File([blob], `ui-shot-${Date.now()}.jpg`, { type: SHOT_MIME });
}

function isVisible(node: Element | null): boolean {
  if (!node) return false;
  const rect = node.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}
