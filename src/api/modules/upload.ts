import {API_BASE_URL} from '@/utils/runtime-config';

/**
 * 文件上传地址（图片 / 打样单附件共用同一个端点）。
 *
 * 路径 `/res/upload` 是旧系统沿用下来的，前缀跟 `API_BASE_URL` 走：
 * web 部署时是相对路径 `/v1/boda/res/upload`（由反代转发），桌面端会被替换成绝对地址。
 *
 * 用法（antd Upload 直接吃字符串 URL，不走 `http` 封装，所以这里只给地址）：
 * ```tsx
 * <Upload name="file" action={UPLOAD_URL} headers={{token: getToken() ?? ''}}/>
 * ```
 * 页面里别再自己拼 `${API_BASE_URL}/res/upload` —— 地址一改就得满地找。
 */
export const UPLOAD_URL: string = `${API_BASE_URL}/res/upload`;
