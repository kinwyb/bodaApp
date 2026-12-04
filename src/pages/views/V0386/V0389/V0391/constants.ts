/** 缝制工艺详情里写死的候选项（旧站 c0ba 模块 data 段原样照搬） */

import {API_BASE_URL} from '@/utils/runtime-config';

/** 难易度 */
export const ND_LIST = ['A', 'B', 'C', 'D', 'AA', 'AAA', 'AAA+', 'AAJY'];

/** 四组工序：字段名 → 区块标题；顺序即表格顺序，也是序号跨组连续排列的顺序 */
export const STEP_GROUPS = [
    {field: 'FJStep', label: '分检工序'},
    {field: 'XJStep', label: '修剪工序'},
    {field: 'SewStep', label: '缝制工序'},
    {field: 'JYStep', label: '检验工序'},
] as const;

/** 图片资源读取地址（旧站 81 端口的 res/read，这里跟 API_BASE_URL 走统一前缀） */
export function resourceUrl(filename: string | null | undefined): string {
    if (!filename) return '';
    if (/^https?:\/\//i.test(filename)) return filename;
    return `${API_BASE_URL}/res/read?filename=${encodeURIComponent(filename)}`;
}
