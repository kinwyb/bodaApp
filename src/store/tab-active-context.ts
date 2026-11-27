import {createContext, useContext, useEffect, useRef} from 'react';

/**
 * 「我这个页签此刻是不是激活的」。
 *
 * 为什么需要它：页签是 keep-alive 的（`context-tabs` 按 key 缓存元素），切回来不会重新挂载，
 * 所以页面自己没法感知「我又被看见了」。而详情页签上的审核 / 派工 / 编辑会改数据，
 * 切回列表时那份数据已经是旧的 —— 页面必须能在这个时刻自己重拉一次。
 *
 * 由 MainLayout 在渲染每个页签内容时包一层（值 = 该页签 key 是否等于 activeTab），
 * 页面用 `useTabActive()` 或 `useReloadOnTabActivate(reload)` 取用。
 *
 * ⚠️ 本模块**只导出非组件**（context + hook），所以 Vite 不会给它注入刷新边界。
 */
export const TabActiveContext = createContext(false);

/** 本页签是否处于激活状态（不在页签里时恒为 false） */
export function useTabActive(): boolean {
    return useContext(TabActiveContext);
}

/**
 * 页签**重新**被激活时执行一次 `reload`。
 *
 * 首次挂载不触发（挂载时页面自己已经在加载了），只处理「从别的页签切回来」。
 * `reload` 必须是稳定引用（useCallback），否则每次渲染都会重跑。
 */
export function useReloadOnTabActivate(reload: () => Promise<unknown> | unknown): void {
    const active = useTabActive();
    const mounted = useRef(false);

    useEffect(() => {
        if (!active) return;
        if (!mounted.current) {
            mounted.current = true;
            return;
        }
        void reload();
    }, [active, reload]);
}
