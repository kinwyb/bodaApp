import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
    ApiError,
    type ApiResponse,
    clearToken,
    getToken,
    loginApi,
    onSessionExpired,
    setToken,
    type UserInfo,
} from '../api';
import {AuthContext, type AuthContextType, type AuthStatus} from './auth-context';
import {getSsoLogoutUrl, isSsoEnabled, markSsoManualLogout} from '../utils/sso';
import {resetBrowserAgentSession} from './agent-session';

/**
 * 超级管理员的 UserID。
 */
export const SUPER_ADMIN_USER_ID = '00000000-0000-0000-0000-000000000000';

/**
 * 用户信息缓存键：凭据有效时先用它渲染，避免首屏空白。
 *
 * 注意它只是「渲染用的缓存」，不是登录态的依据 ——
 * 登录态一律以「后端确认过的 token」为准（见 AuthStatus）。
 */
const USER_INFO_KEY = 'boda_user';

function readCachedUserInfo(): UserInfo | null {
    try {
        const raw = localStorage.getItem(USER_INFO_KEY);
        return raw ? (JSON.parse(raw) as UserInfo) : null;
    } catch {
        // 缓存被写坏时直接丢弃，不影响登录流程
        return null;
    }
}

function writeCachedUserInfo(info: UserInfo | null): void {
    if (info) {
        localStorage.setItem(USER_INFO_KEY, JSON.stringify(info));
    } else {
        localStorage.removeItem(USER_INFO_KEY);
    }
}

/**
 * 启动校验用的用户信息请求。
 *
 * 放在模块级是为了让 StrictMode 下挂载期跑两遍的 effect 复用同一个请求：
 * 少打一次接口，且两次执行拿到的是同一份结果。
 */
let bootstrapUserInfoRequest: Promise<ApiResponse<UserInfo>> | null = null;

function fetchUserInfoOnce(): Promise<ApiResponse<UserInfo>> {
    bootstrapUserInfoRequest ??= loginApi.userInfo();
    return bootstrapUserInfoRequest;
}

/**
 * 登录态的持有者。
 *
 * 本文件**只导出组件**（AuthProvider）—— 上下文与 useAuth 在 ./auth-context，
 * 否则 Fast Refresh 会因「组件 + 非组件混合导出」而失效（详见该文件的说明）。
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({children}) => {
    // 初始态：没有 token 直接就是未登录；有 token 则先挂起，等后端确认后再放行。
    // 这样「重启后带着失效 token」不会先闪进主界面再被接口错误淹没。
    const [status, setStatus] = useState<AuthStatus>(() =>
        getToken() ? 'checking' : 'unauthenticated',
    );
    const [userInfo, setUserInfo] = useState<UserInfo | null>(readCachedUserInfo);
    /** 上一次确认过的用户 ID；登录、登出或 SSO 换号后据此判断是否需要清理 Agent 连接标识 */
    const knownUserIdRef = useRef<string | null>(userInfo?.UserID ?? null);

    const applyUserInfo = useCallback((info: UserInfo | null) => {
        const nextUserId = info?.UserID ?? null;
        // 只有「换过账号」（之前确认过另一个用户）才清理。首次加载时 knownUserIdRef
        // 还是 null，此时 sessionStorage 里的 viewerID 可能是数字分身 runner 事先注入的
        // twin-<userID>，清掉后页面会退回随机 viewerID，注册的执行器就不是 twin 标识了。
        if (knownUserIdRef.current !== null && knownUserIdRef.current !== nextUserId) {
            // sessionID / viewerID 只跟标签页走，不跟账号走；不清理会让新账号带着
            // 上一账号的 ws sessionID 去连接，服务端按 token 用户比对时拒绝升级。
            resetBrowserAgentSession();
        }
        knownUserIdRef.current = nextUserId;
        setUserInfo(info);
        writeCachedUserInfo(info);
    }, []);

    /** 判定登录态作废：清凭证与缓存。所有「token 不可用」的路径都收敛到这里。 */
    const clearSession = useCallback(() => {
        clearToken();
        applyUserInfo(null);
        setStatus('unauthenticated');
    }, [applyUserInfo]);

    // 其它接口若返回未授权，请求层会广播过来 —— 不必等下次启动校验
    // （例如 token 在页面停留期间过期，下一次查询就会把用户带回登录页）。
    useEffect(() => onSessionExpired(clearSession), [clearSession]);

    const refreshUserInfo = useCallback(async (): Promise<UserInfo | null> => {
        // 没有凭证时直接返回；userInfo 的清理由 clearSession 负责，
        // 这里不写同步 setState，避免 effect 首次执行时引发级联渲染
        if (!getToken()) return null;
        try {
            const res = await loginApi.userInfo();
            applyUserInfo(res.data ?? null);
            return res.data ?? null;
        } catch {
            // 拉取失败时保留已有缓存，是否登出交给调用方判断
            return null;
        }
    }, [applyUserInfo]);

    const login = useCallback(
        async (username: string, password: string): Promise<void> => {
            const res = await loginApi.login({username, password});
            const nextToken = res.data ?? '';
            if (!nextToken) {
                throw new ApiError(-1, '登录接口未返回凭证');
            }
            setToken(nextToken);
            // 换了凭证就要拿新用户的资料，作废旧缓存
            bootstrapUserInfoRequest = null;
            try {
                const info = await fetchUserInfoOnce();
                applyUserInfo(info.data ?? null);
            } catch (error) {
                // 拿到 token 却取不到用户信息，等于没登录成功
                clearSession();
                throw error;
            }
            setStatus('authenticated');
        },
        [applyUserInfo, clearSession],
    );

    const logout = useCallback(() => {
        // 先发登出请求：request 内部同步读取 token，因此必须早于 clearToken();
        void loginApi.logout().catch(() => undefined);
        bootstrapUserInfoRequest = null;
        clearSession();
        if (isSsoEnabled) {
            // 停在登录页等用户主动再登：平台会话可能还在，自动跳会被静默放行。
            markSsoManualLogout();
            // 配了平台登出地址就顺带清平台会话，否则「退出」后再点登录仍是秒回
            const logoutUrl = getSsoLogoutUrl();
            if (logoutUrl) window.location.assign(logoutUrl);
        }
    }, [clearSession]);

    /**
     * 启动校验（含重启、刷新页面）。
     *
     * 本地有 token 时向后端换一次用户信息：
     *   - 成功 → 直接进主界面，无需再登录；
     *   - 抛异常 → 按约定视为「token 已失效」，清掉凭据退回登录页。
     */
    useEffect(() => {
        if (status !== 'checking') return;
        let cancelled = false;
        fetchUserInfoOnce()
            .then((res) => {
                if (cancelled) return;
                applyUserInfo(res.data ?? null);
                setStatus('authenticated');
            })
            .catch(() => {
                // 同理：失败即失效，不保留疑似无用的 token，避免下次启动重复失败一轮
                bootstrapUserInfoRequest = null;
                if (cancelled) return;
                clearSession();
            });
        return () => {
            cancelled = true;
        };
    }, [status, applyUserInfo, clearSession]);

    const isAuthenticated = status === 'authenticated';
    if (userInfo) { //判断是否是超级管理员
        userInfo.IsSuperAdmin = userInfo?.UserID === SUPER_ADMIN_USER_ID;
    }
    const value = useMemo<AuthContextType>(
        () => ({userInfo, status, isAuthenticated, login, logout, refreshUserInfo}),
        [userInfo, status, isAuthenticated, login, logout, refreshUserInfo],
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
