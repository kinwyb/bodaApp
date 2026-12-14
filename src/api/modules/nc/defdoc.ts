import {http} from '../../request';
import type {ApiResponse, PageQuery} from '../../types';
import {type NCDefdoc, NCDefdocSchema} from '../../schemas/nc/NCBase.ts';

/**
 * NC 自定义档案（颜色 / 尺码）。
 *
 * 款式详情里的颜色、尺码两列都是从这个字典里选：`defdocListPK` 是字典主键，
 * 颜色是 `1001YF100000000002II`、尺码是 `1001YF100000000002IJ`（旧站写死在代码里，
 * 后端没有「按名字查字典」的接口，只能按主键取）。
 *
 * - `list`：一次取全量，用于**输入编码/名称时反查**（旧站也是打开详情就预载两份全量）；
 * - `page`：分页 + 名称模糊，用于选择弹窗（旧站弹窗每页 1000 条）。
 */

export const DEFDOC_COLOR = '1001YF100000000002II';
export const DEFDOC_SIZE = '1001YF100000000002IJ';

export type DefdocPageQuery = PageQuery & {
    defdocListPK: string;
    /** 名称关键字，空 = 不筛 */
    name?: string;
};

export const defdocApi = {
    /** GET /nc/base/defdocs?defdocListPK= */
    list: (defdocListPK: string): Promise<ApiResponse<NCDefdoc[]>> =>
        http.getSchema('/nc/base/defdocs', NCDefdocSchema.array(), {defdocListPK}),

    /** GET /nc/base/defdocs/page?defdocListPK=&name=&page=&pageSize= */
    page: (params: DefdocPageQuery): Promise<ApiResponse<NCDefdoc[]>> =>
        http.getSchema('/nc/base/defdocs/page', NCDefdocSchema.array(), params),
};

export type {NCDefdoc} from '../../schemas/nc/NCBase.ts';
