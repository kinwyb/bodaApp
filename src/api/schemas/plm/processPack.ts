// ⚠️ 本文件由 scripts/gen-api-schemas.mjs 自动生成，请勿手改
// 源: 接口文件 v1.5.284 (Swagger 2.0)
// 生成时间: 2026-11-23T07:12:05.933Z
//
// 覆盖的接口:
//   POST /plm/design/processPack/list — 工艺包列表
//   GET /plm/design/processPack/info — 工艺包详情
//   POST /plm/base/style/materialBindingNC — 款式物料NC信息绑定
//
// 全部字段 nullish + 对象 loose：Swagger 2.0 不标 nullable，但后端实际会返回
// null / 缺字段 / 多余字段，严格 schema 会大面积误报。
import {z} from 'zod';

export interface ProcessPack {
    CreateTime?: string | null;
    CreateUser?: string | null;
    CreateUserNo?: string | null;
    DesignStyleID?: string | null;
    DesignType?: string | null;
    DyeProcess?: Array<ProcessPackMatch> | null;
    KnitProcess?: Array<ProcessPackMatch> | null;
    MaterialTree?: StyleMaterialTree;
    OrderCode?: string | null;
    OrgID?: string | null;
    ProcessPackID?: string | null;
    ProductName?: string | null;
    SewProcess?: Array<ProcessPackMatch> | null;
    StyleCode?: string | null;
    StyleMaterials?: Array<StyleMaterial> | null;
    UpdateTime?: string | null;
    UpdateUser?: string | null;
    UpdateUserNo?: string | null;
    Version?: string | null;
}

export const ProcessPackSchema: z.ZodType<ProcessPack> = z.object({
    CreateTime: z.string().nullish(), // 创建时间
    CreateUser: z.string().nullish(), // 创建人
    CreateUserNo: z.string().nullish(), // 创建人工号
    DesignStyleID: z.string().nullish(), // 打样单ID
    DesignType: z.string().nullish(), // 打样单类型
    DyeProcess: z.array(z.lazy(() => ProcessPackMatchSchema)).nullish(), // 染色工艺
    KnitProcess: z.array(z.lazy(() => ProcessPackMatchSchema)).nullish(), // 织造工艺
    MaterialTree: z.lazy(() => StyleMaterialTreeSchema), // 款式物料结构树
    OrderCode: z.string().nullish(), // 订单号
    OrgID: z.string().nullish(), // 组织ID
    ProcessPackID: z.string().nullish(), // 工艺包ID
    ProductName: z.string().nullish(), // 款式名称
    SewProcess: z.array(z.lazy(() => ProcessPackMatchSchema)).nullish(), // 缝制工艺
    StyleCode: z.string().nullish(), // 款号
    StyleMaterials: z.array(z.lazy(() => StyleMaterialSchema)).nullish(), // 款式物料信息
    UpdateTime: z.string().nullish(), // 更新时间
    UpdateUser: z.string().nullish(), // 更新人
    UpdateUserNo: z.string().nullish(), // 更新人工号
    Version: z.string().nullish(), // 版本号
}).loose() as unknown as z.ZodType<ProcessPack>;

export const ProcessPackMatchSchema = z.object({
    Color: z.string().nullish(), // 颜色
    ColorID: z.string().nullish(), // 颜色ID
    CreateTime: z.string().nullish(), // 创建时间
    CreateUser: z.string().nullish(), // 创建人
    CreateUserNo: z.string().nullish(), // 创建人工号
    Dishu: z.number().nullish(), // 底数
    KnitColor: z.string().nullish(), // 色纱色
    KnitColorID: z.string().nullish(), // 色纱色颜色ID
    MaterialCode: z.string().nullish(), // 物料编码
    MaterialName: z.string().nullish(), // 物料名称
    MaterialVID: z.string().nullish(), // 物料ID
    Part: z.string().nullish(), // 部件
    PartID: z.string().nullish(), // 部件ID
    PartSize: z.string().nullish(), // 部件尺码
    PartSizeID: z.string().nullish(), // 部件尺码ID
    ProcessID: z.string().nullish(), // 工艺ID
    ProcessName: z.string().nullish(), // 工艺名称
    Size: z.string().nullish(), // 尺码
    SizeID: z.string().nullish(), // 尺码ID
    UpdateTime: z.string().nullish(), // 更新时间
    UpdateUser: z.string().nullish(), // 更新人
    UpdateUserNo: z.string().nullish(), // 更新人工号
    UseNum: z.number().int().nullish(), // 子项用量
}).loose();
export type ProcessPackMatch = z.output<typeof ProcessPackMatchSchema>;

export const StyleMaterialSchema = z.object({
    CreateTime: z.string().nullish(), // 创建时间
    CreateUser: z.string().nullish(), // 创建人
    CreateUserNo: z.string().nullish(), // 创建人工号
    MaterialCode: z.string().nullish(), // 物料编码
    MaterialName: z.string().nullish(), // 物料名称
    MaterialSpec: z.string().nullish(), // 物料规格
    MaterialType: z.number().int().nullish(), // 物料类型(1=织造,2=染色,3=缝制)
    MaterialTypeVal: z.string().nullish(), // 物料型号
    MaterialVID: z.string().nullish(), // 物料ID
    Measdoc: z.string().nullish(), // 单位
    MeasdocID: z.string().nullish(), // 单位ID
    OrderCode: z.string().nullish(), // 订单号
    Part: z.string().nullish(), // 部件名称
    PartID: z.string().nullish(), // 部件ID
    StyleCode: z.string().nullish(), // 款号
    StyleMaterialID: z.string().nullish(), // 款式ID
    UpdateTime: z.string().nullish(), // 更新时间
    UpdateUser: z.string().nullish(), // 更新人
    UpdateUserNo: z.string().nullish(), // 更新人工号
}).loose();
export type StyleMaterial = z.output<typeof StyleMaterialSchema>;

export interface StyleMaterialTree {
    Children?: Array<StyleMaterialTree> | null;
    MaterialCode?: string | null;
    MaterialName?: string | null;
    MaterialSpec?: string | null;
    MaterialType?: number | null;
    MaterialTypeVal?: string | null;
    MaterialVID?: string | null;
    Measdoc?: string | null;
    MeasdocID?: string | null;
    OrderCode?: string | null;
    Part?: string | null;
    PartID?: string | null;
    StyleCode?: string | null;
    StyleMaterialID?: string | null;
}

export const StyleMaterialTreeSchema: z.ZodType<StyleMaterialTree> = z.object({
    Children: z.array(z.lazy(() => StyleMaterialTreeSchema)).nullish(), // 子项
    MaterialCode: z.string().nullish(), // 物料编码
    MaterialName: z.string().nullish(), // 物料名称
    MaterialSpec: z.string().nullish(), // 物料规格
    MaterialType: z.number().int().nullish(), // 物料类型(1=织造,2=染色,3=缝制)
    MaterialTypeVal: z.string().nullish(), // 物料型号
    MaterialVID: z.string().nullish(), // 物料ID
    Measdoc: z.string().nullish(), // 单位
    MeasdocID: z.string().nullish(), // 单位ID
    OrderCode: z.string().nullish(), // 订单号
    Part: z.string().nullish(), // 部件名称
    PartID: z.string().nullish(), // 部件ID
    StyleCode: z.string().nullish(), // 款号
    StyleMaterialID: z.string().nullish(), // 款式ID
}).loose() as unknown as z.ZodType<StyleMaterialTree>;
