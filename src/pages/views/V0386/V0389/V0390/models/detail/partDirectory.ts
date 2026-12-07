import {PART_TYPE_PART, partApi, type Part} from '@/api';
import {pickPartByKeyword} from './partMatch';

/** 一次取多少条；后端支持分页时会继续翻，直到取完或到安全上限 */
const PAGE_SIZE = 500;
const MAX_PAGES = 20;

/**
 * 取全部部位档案（`PartType=2`）。
 *
 * 部位档案通常只有几十条，一次取全供弹窗本地过滤和「输入编码 / 名称」精确匹配。
 * 不能只靠 `partName` 查询：那个参数只过滤名称，用户输编码时查不到。
 */
export async function loadPartOptions(): Promise<Part[]> {
    const all: Part[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
        const res = await partApi.list({partType: PART_TYPE_PART}, {page, pageSize: PAGE_SIZE});
        const rows = res.data ?? [];
        all.push(...rows);
        const total = res.page?.total;
        if (rows.length === 0 || !total || all.length >= total) break;
    }
    return all;
}

/** 按输入查一条部位；找不到返回 null，异常交给调用方决定提示方式 */
export async function findPartByKeyword(keyword: string): Promise<Part | null> {
    if (!keyword.trim()) return null;
    return pickPartByKeyword(await loadPartOptions(), keyword) ?? null;
}
