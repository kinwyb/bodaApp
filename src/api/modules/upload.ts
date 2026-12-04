import {API_BASE_URL} from '@/utils/runtime-config';

/**
 * 资源端点地址（文件上传 / 图片读取共用）。
 *
 * 路径 `/res/upload`、`/res/read` 是旧系统沿用下来的，前缀跟 `API_BASE_URL` 走：
 * web 部署时是相对路径 `/v1/boda/res/...`（由反代转发），桌面端会被替换成绝对地址。
 *
 * 用法（antd Upload 直接吃字符串 URL，不走 `http` 封装，所以这里只给地址）：
 * ```tsx
 * <Upload name="file" action={UPLOAD_URL} headers={{token: getToken() ?? ''}}/>
 * ```
 * 页面里别再自己拼 `${API_BASE_URL}/res/...` —— 地址一改就得满地找。
 */
export const UPLOAD_URL: string = `${API_BASE_URL}/res/upload`;

/**
 * 图片读取地址：`/res/read?filename=...`。
 *
 * 已经是绝对地址（http/https）时原样返回；空值返回空串，方便直接塞给 `src`。
 */
export function resourceUrl(filename: string | null | undefined): string {
    if (!filename) return '';
    if (/^https?:\/\//i.test(filename)) return filename;
    return `${API_BASE_URL}/res/read?filename=${encodeURIComponent(filename)}`;
}
