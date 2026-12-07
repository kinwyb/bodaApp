import {http} from '../../request';
import type {ApiResponse} from '../../types';
import {type ProcessPack, ProcessPackSchema, type StyleMaterial} from '../../schemas/plm/processPack.ts';
import type {PackBomMatrix} from '../../schemas/nc/bomMatrix.ts';
import {PlmBomMatrixSchema} from './bomMatrix.ts';

/**
 * 工艺包列表请求参数（C# ProcessPackListReq）。
 *
 * 两种查法：
 * - 按款号查（`StyleCode`）：V0375 带全部版本（AllVersion=true）；
 * - 按打样单查（`DesignStyleID`）：V0419 右侧历史记录用它取同一打样单的全部版本。
 * OrgID 由后端按当前组织处理，旧客户端也没传，这里不暴露。
 */
export type ProcessPackListReq = {
    StyleCode?: string;
    DesignStyleID?: string;
    AllVersion?: boolean;
}

/**
 * 工艺包（PLM）。
 *
 * 对应 C# Boda.Models.PLM.PLMApi 的 ProcessPack* 一组接口。
 * convertBom 三个接口是**工艺转 BOM 矩阵的预览**：POST 带 query 参数、无请求体，
 * 返回的矩阵可能还没有 BomMatrixID（没保存过），保存后才落库。
 * 矩阵响应经 `PlmBomMatrixSchema` 归一成 `PackBomMatrix`（与 NC 包装 BOM 同一形状，
 * 见 ./bomMatrix.ts 的说明），下游直接复用共享矩阵组件。
 */
export const processPackApi = {

    /** 工艺包列表 POST /plm/design/processPack/list */
    list: (params: ProcessPackListReq): Promise<ApiResponse<ProcessPack[]>> =>
        http.postSchema('/plm/design/processPack/list', ProcessPackSchema.array(), params),

    /** 工艺包详情 GET /plm/design/processPack/info?processPackID=xxx（含 StyleMaterials） */
    info: (processPackID: string): Promise<ApiResponse<ProcessPack>> =>
        http.getSchema('/plm/design/processPack/info', ProcessPackSchema, {processPackID}),

    /** 织造工艺转 BOM 矩阵（MaterialType=1 的物料按部件取） */
    knitBomMatrix: (processPackID: string, partID: string): Promise<ApiResponse<PackBomMatrix>> =>
        http.postSchema('/plm/design/processPack/convertBom/knit', PlmBomMatrixSchema, undefined,
            {params: {processPackID, partID}}),

    /** 染色工艺转 BOM 矩阵（MaterialType=2 的物料按部件取） */
    dyeBomMatrix: (processPackID: string, partID: string): Promise<ApiResponse<PackBomMatrix>> =>
        http.postSchema('/plm/design/processPack/convertBom/dye', PlmBomMatrixSchema, undefined,
            {params: {processPackID, partID}}),

    /** 缝制工艺转 BOM 矩阵（MaterialType=3，整包一份，不分部件） */
    sewBomMatrix: (processPackID: string): Promise<ApiResponse<PackBomMatrix>> =>
        http.postSchema('/plm/design/processPack/convertBom/sew', PlmBomMatrixSchema, undefined,
            {params: {processPackID}}),

    /**
     * 款式物料绑定 NC 物料（右键「设置NC物料」）。
     * POST /plm/base/style/materialBindingNC?styleMaterialID=xxx&materialCode=xxx
     */
    bindNCMaterial: (styleMaterialID: string, materialCode: string): Promise<ApiResponse<string>> =>
        http.post('/plm/base/style/materialBindingNC', undefined,
            {params: {styleMaterialID, materialCode}}),
}

export type {ProcessPack, StyleMaterial};
