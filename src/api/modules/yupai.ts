import {http} from '../request';
import type {ApiResponse} from '../types';
// 必须从兄弟模块 ./sql 直接引（别引 "@/api" 这个 barrel）：barrel 里 yupai 排在 sql 前面，
// 会形成 yupai → barrel → yupai 的循环 —— 下面的 YupaiOrderMapping 是顶层常量、
// 评估时就要读 S / N，此时它们还没初始化：浏览器报
// `Uncaught ReferenceError: Cannot access 'S' before initialization`，
// SSR 下则是静默拿到 undefined（mapping 变成 {type: undefined}，转换全错）。
import type {Dayjs} from 'dayjs';
import {type FieldConfig, type FieldMapping, N, OpS, S, sqlApi} from './sql';
import {pickByEnv, toStringOrEmpty} from "@/utils";
import {
    type YupaiOrderCompleteDeliverPlan as YupaiOrderCompleteDeliverPlanDto,
    YupaiOrderCompleteDeliverPlanSchema,
} from '../schemas/plan/yupaiOrderCompleteDeliverPlan';
import type {AppColumnDef} from "@/components/grid-table";

/** 尺码列标题，按界面原样展示 */
export const YupaiMachineSizeHeader = [
    '12/960',
    '12/1056',
    '13/1152',
    '14/1248',
    '15/1344',
    '16/1440',
    '17/1536',
    '18/1632',
    '19/1728',
    '20/1824',
    '13/1296',
    '14/1392',
    '15/1488',
    '16/1584',
    '17/1680',
    '18/1766',
    '21/1904'
];

export const YupaiMachineSizeColumn: AppColumnDef[] = YupaiMachineSizeHeader.map((title, index) => {
    const field = `MCSize${index + 1}`;
    return {
        field,
        title,
        width: 82,
        dataType: 'int',
        aggregate: 'sum',
        fieldFormat: (record: YupaiOrder) => {
            const value = record[field];
            if (value === null || value === undefined || value === '') return '';
            return Number(value) > 0 ? value : '';
        },
    };
});

/**
 * 预订单记录：**后端接口真实返回的形状**（字段与后端返回一致），不含派生字段。
 *
 * 与 YupaiOrder 分开的理由：`http.get<YupaiOrder[]>` 那种写法是纯类型断言（见 request.ts 的
 * `payload = await response.json() as ApiResponse<T>`），运行时不做任何加工 ——
 * 类型上声明了 OrderZQ 也拿不到，只会让 `order.OrderZQ` 编译通过、运行时是 undefined。
 * 拆成两个类型后，「想读派生字段就必须过加工层」才是编译期的事
 * （加工层见 services/yupai.ts 的 toYupaiOrder）。
 */
export interface YupaiOrderDto {
    ID: string;
    /**
     * 预订日期。
     *
     * **如实写 `string`**：后端 HTTP 直返走的只是 `response.json()`（纯解析 JSON 文本），
     * 日期不会被变成别的类型；SQL 路径的 mapping 也用 `S` / `OpS` 原样保留。
     * 转成 `Dayjs` 是**业务模型**（YupaiOrder）的事，由 `toYupaiOrder` 做。
     */
    YPDate: string;
    /** 业务员 */
    Ywy: string;
    /** 业务员工号 */
    YwyNo: string;
    /** 订单号 */
    OrderCode: string;
    /** 总数量 */
    Qty: number;
    /** 款号 */
    StyleCode: string;
    /** 款式描述 */
    ProduceName: string;
    /** 款式数量 */
    Number: number;
    /** 计划下单期 */
    JHDate?: string;
    /** 确认下单期 */
    QRDate?: string;
    /** 尾货期 */
    WCDate?: string;
    /** 走货期 */
    ZHDate?: string;
    /** 下单把握度 */
    XDRate: string;
    /** 备注 */
    Memo: string;
    /** 原料可下单期 */
    YLDate?: string;
    /** 缝制辅料下单期 */
    FLDate?: string;
    /** 包装辅料提供期 */
    BZFLDate?: string;
    /** 原料资料日期 */
    YLZLDate?: string;
    /** 原料到货日期 */
    YLDHDate?: string;
    /** 中期验货日期 */
    ZQCheckDate?: string;
    /** 中期验货要求 */
    ZQCheckMemo: string;
    /** 后道主工序 */
    HDWorkName: string;
    /** 特殊工序 */
    TSWorkName: string;
    /** 预估颜色 */
    Color: string;
    /** 中码下机时间 */
    MCycle: string;
    /** 中码克重 */
    MWeight: string;
    /** 缝制重量 */
    MSewWt: number;
    /** 产地工厂 */
    WorkPlace: string;
    /** 织造产地（组织机构 id） */
    KnitOrgID: string;
    /** 下单产地（组织机构 id） */
    OrgID: string;
    /** 产能阶段 */
    SSStep: number;
    /** 全码样阶段 */
    QMStep: number;
    /** 待客户反馈阶段 */
    WaitCustStep: number;
    /** 待订单阶段 */
    WaitOrderStep: number;
    /** 其它阶段 */
    OtherStep: string;
    /** 状态 */
    Status: number;
    /** 下单日期 */
    CompleteDate: string;
    /** NC下单总数量 */
    TotalNum: number;
    /** NC下单款式数量 */
    Num: number;
    /**
     * 部门ID
     */
    DepartmentID: string;
    /** 创建人工号（取消列表按当前用户过滤时使用） */
    CreateUserNo: string;
    /** 取消时间 */
    DelTime: string;
    /** 取消人 */
    DelUser: string;
    /** 是否已取消 */
    IsDel: number;
    CreateTime: string;
    CreateUser: string;
    UpdateTime: string;
    UpdateUser: string;
    DataVersion: number;

    /** 其余字段按原样保留 */
    [key: string]: unknown;
}

/** 转成 `Dayjs` 的日期字段（与 YupaiOrderDto 里声明成日期的字段一一对应） */
type YupaiDateField =
    | 'YPDate' | 'JHDate' | 'QRDate' | 'WCDate' | 'ZHDate'
    | 'YLDate' | 'FLDate' | 'BZFLDate' | 'YLZLDate' | 'YLDHDate' | 'ZQCheckDate'
    | 'CreateTime' | 'UpdateTime';

/**
 * 预订单**业务模型** = 后端字段 + 派生字段，日期字段已转成 `Dayjs | null`。
 *
 * 为什么是 mapped type 而不是 `interface extends`：DTO 的日期是 `string`，
 * 而 `Dayjs` 不是 `string` 的子类型，子接口「重定义」会直接报 TS2430（实测）；
 * `Omit` 也不行 —— DTO 带宽索引签名，`Omit` 会把具名字段一起丢掉（实测 `om.ID` 退化成
 * `unknown`）。mapped type 是唯一能「只换日期字段、不重复其余字段」的写法。
 *
 * 日期一律由 `toYupaiOrder`（services/yupai.ts）转好，两条数据入口共用它：
 * HTTP 直返（yupaiService.list）与 SQL 路径（yupaiService.queryOrder）。
 * 取不到有效日期就是 `null`（不是 undefined），用的时候 `v ? v.diff(...) : null` 即可。
 */
export type YupaiOrder = {
    [K in keyof YupaiOrderDto]-?: K extends YupaiDateField ? Dayjs | null : YupaiOrderDto[K];
} & {
    /**
     * 订单周转期（天）：确认下单期(QRDate) → 尾货期(WCDate)，没有尾货期就退到走货期(ZHDate)。
     * 基准 QRDate 无效时是 null —— 「几天」无从谈起，别拿 0 跟「同一天」混淆。
     */
    OrderZQ: number | null;
    /**
     * 走货月份
     */
    ZHMonth: string;
    /**
     * 出货月份。
     *
     * 旧客户端 `YupaiOrder.YPMonth` 的算法是取 `ZHDate` 的 `yyyy-MM`。
     * 这里由 `toYupaiOrder` 统一派生，避免依赖后端序列化顺序。
     */
    YPMonth: string;
};

/**
 * 预订单字段匹配
 */
export const YupaiOrderMapping: FieldMapping<YupaiOrderDto> = {
    ID: {type: "string", field: "YupaiOrderID"},
    YPDate: S,
    Ywy: S,
    YwyNo: S,
    OrderCode: S,
    Qty: N,
    StyleCode: S,
    ProduceName: S,
    Number: N,
    JHDate: OpS,
    QRDate: OpS,
    WCDate: OpS,
    ZHDate: OpS,
    XDRate: S,
    Memo: S,
    YLDate: OpS,
    FLDate: OpS,
    BZFLDate: OpS,
    YLZLDate: OpS,
    YLDHDate: OpS,
    ZQCheckDate: OpS,
    ZQCheckMemo: S,
    HDWorkName: S,
    TSWorkName: S,
    Color: S,
    MCycle: S,
    MWeight: S,
    MSewWt: N,
    WorkPlace: S,
    KnitOrgID: S,
    OrgID: S,
    SSStep: N,
    QMStep: N,
    WaitCustStep: N,
    WaitOrderStep: N,
    OtherStep: S,
    Status: N,
    CompleteDate: S,
    TotalNum: N,
    Num: N,
    CreateTime: S,
    CreateUser: S,
    UpdateTime: S,
    UpdateUser: S,
    DepartmentID: S,
    CreateUserNo: S,
    DelTime: S,
    DelUser: S,
    IsDel: N,
    DataVersion: N,
    ...YupaiMachineSizeHeader.reduce<Record<string, FieldConfig>>((acc, _, index) => {
        acc[`MCSize${index + 1}`] = {type: "number", field: `MC_SIZE${index + 1}`};
        return acc;
    }, {}),
}

/** 变更清单记录（list/change 接口返回） */
export interface YupaiOrderChange {
    /** 0：整行变化；1：字段级变化 */
    Action: number;
    /** 订单 ID，对应列表的 ID */
    YupaiOrderID: string;
    /** 发生变化的字段名，为空表示整行变化 */
    FieldName: string;
}

export interface YupaiOrderDel {
    ID: string[];
    Memo: string;
}

/**
 * 预排汇总的日期口径：按哪种日期筛订单。
 *
 * 与旧客户端 `YupaiOrderGroupDateType` 一一对应，**0/1/2 的语义由后端解释**
 * （前端只管透传，别在这里换算成具体字段）。
 */
export type YupaiOrderGroupDateType = 0 | 1 | 2;

/** 已下单列表的日期口径：1 = 下单日期，2 = 走货日期 */
export type YupaiOrderCompleteDateType = 1 | 2;

/** 已下单列表查询（对应旧接口 `/plan/yupaiOrder/completeList` 的请求体） */
export type YupaiOrderCompleteListQuery = {
    StartDate: string;
    EndDate: string;
    DateType: YupaiOrderCompleteDateType;
    OrderCode?: string;
};

/** 已下单汇总查询 */
export type YupaiOrderCompleteGroupQuery = {
    StartDate: string;
    EndDate: string;
    OrderCode?: string;
};

/** 已下单汇总里的款式明细（后端原样返回） */
export type YupaiOrderCompleteGroupDetailDto = {
    StyleCode: string;
    MaterialName: string;
    JHNumber: number;
    Number: number;
    Money: number;
    OutNum: number;
    SendNum: number;
};

/** 已下单汇总主行（后端原样返回，日期仍是字符串） */
export type YupaiOrderCompleteGroupDto = {
    OrderCode: string;
    CompleteDate?: string;
    BillNo: string;
    BillDate?: string;
    JHTotalNum: number;
    BillTotalNum: number;
    Currency: string;
    BillTotalMoney: number;
    OutNum: number;
    SendNum: number;
    DSendDate?: string;
    OrgID: string;
    SubCompany: boolean;
    Detail: YupaiOrderCompleteGroupDetailDto[] | null;
};

/** 已下单汇总款式明细 */
export type YupaiOrderCompleteGroupDetail = {
    [K in keyof YupaiOrderCompleteGroupDetailDto]-?: YupaiOrderCompleteGroupDetailDto[K];
};

/** 已下单汇总业务行：日期已转 Dayjs，并补齐旧模型里的派生字段 */
export type YupaiOrderCompleteGroup = {
    [K in keyof YupaiOrderCompleteGroupDto]-?: K extends 'CompleteDate' | 'BillDate' | 'DSendDate' | 'Detail'
        ? K extends 'Detail'
            ? YupaiOrderCompleteGroupDetail[]
            : Dayjs | null
        : YupaiOrderCompleteGroupDto[K];
} & {
    CNYMoney: number;
    USDMoney: number;
    NoSendNum: number;
    CompleteMonth: string;
};

/** 已下单分期：接口原始行（`Batch` / `ZHMonth` 是旧客户端运行时派生字段） */
export type YupaiOrderCompleteDeliverPlanRow = YupaiOrderCompleteDeliverPlanDto & {
    /** 批次号,总批次 */
    Batch: string;
    /** 走货月份 yyyy-MM */
    ZHMonth: string;
    /** 表格行主键；接口本身没有主键 */
    _rowKey: string;
};

/**
 * 按月汇总的一行（存储过程 `[transitDB].dbo.YupaiOrderDeliverGroup` 的输出）。
 *
 * 与旧客户端 `Boda.Models.YupaiOrderDeliverGroup` 字段一一对应：
 * 4 个产地（全部 / 义乌 / 越南 / 山西）× 2 个口径（预排数 / 下单数）。
 * 这些数字**由存储过程算好**，前端不做加减 —— 页面只负责展示与画图。
 */
export type YupaiOrderDeliverGroup = {
    /** 走货月份，形如 `2026-11`（后端给的是字符串，已格式化） */
    ZHMonth: string;
    /** 全部产地：预排数 */
    AllYPQty: number;
    /** 全部产地：下单数 */
    AllXDQty: number;
    /** 义乌：预排数 */
    YwYPQty: number;
    /** 义乌：下单数 */
    YwXDQty: number;
    /** 越南：预排数 */
    VnYPQty: number;
    /** 越南：下单数 */
    VnXDQty: number;
    /** 山西：预排数 */
    SxYPQty: number;
    /** 山西：下单数 */
    SxXDQty: number;
};

/**
 * 按部门汇总的一行（存储过程 `[transitDB].dbo.YupaiOrderDeliverGroupDepartment`）。
 *
 * 在月份汇总的基础上多部门两列；`ZHMonth` 仍然是走货月份，
 * 所以「同一月份会出现多行（每部门一行）」—— 表格里不要按月份去重。
 */
export type YupaiOrderDeliverGroupDepartment = YupaiOrderDeliverGroup & {
    /** 部门 ID */
    DepartmentID: string;
    /** 部门名称 */
    Department: string;
};

/**
 * 月份汇总 / 部门汇总的存储过程参数。
 *
 * `year` 旧客户端传的是 `dateInput.EditValue.ToString("yyyy-MM-dd")`（带日月的完整日期），
 * 存储过程只取年份；这里**原样保留这个形态**，别自作聪明改成 `yyyy`。
 * `env` 决定存储过程取生产还是测试库的数据，走 `pickByEnv` 而不是 `import.meta.env.DEV`
 * （见 `src/utils/env.ts` 的说明）。
 */
function deliverGroupArgs(year: string, employeeNo: string): Record<string, string> {
    return {
        year,
        employeeNo,
        env: pickByEnv({debug: 'DEV', release: 'PRO'}),
    };
}


/** 预排汇总查询（对应旧接口 `/plan/yupaiOrder/groupList` 的请求体） */
export interface YupaiOrderGroupQuery {
    /** 开始日期，`YYYY-MM-DD` */
    StartDate: string;
    /** 结束日期，`YYYY-MM-DD` */
    EndDate: string;
    /** 0 全部 / 1 新增 / 2 更新 */
    DateType: YupaiOrderGroupDateType;
}

/**
 * 预订单默认业务员
 */
export interface YupaiOrderDefaultYwy {
    /**
     * 工号
     */
    EmployeeNo: string;
    /**
     * 名称
     */
    EmployeeName: string;
    /**
     * 部门
     */
    Department: string;
    /**
     * 部门ID
     */
    DepartmentID: string;
}

/**
 * 预订单分批信息
 */
export interface YupaiOrderBatch {
    /**
     * 分批日期
     */
    BatchDate: string;
    /**
     * 分批数量
     */
    BatchRate: number;
}

/**
 * 预订单批次保存
 */
export interface YupaiOrderBatchSave {
    /**
     * 订单号
     */
    OrderCode: string;
    /**
     * 分批数据
     */
    Batchs: YupaiOrderBatch[];
}

/**
 * 预订单织造产地设置
 */
export interface YupaiOrderOrgSettings {
    YupaiOrderID: string;
    KnitOrgID: string;
    SewOrgID: string;
}

/**
 * 预订单阶段设置
 */
export interface YupaiOrderStep {
    ID: string;
    SSStep: number;
    QMStep: number;
    WaitCustStep: number;
    WaitOrderStep: number;
    OtherStep: string;
}

export type YupaiOrderChangeAction = 0 | 1 | 2 | 3 | 4;

/**
 * 预订单变更明细
 */
export interface YupaiOrderChangeDetailDto {
    YupaiOrderChangeID: string;
    ActionCode: YupaiOrderChangeAction;
    OrderCode: string;
    StyleCode: string;
    ProductName: string;
    ChangeField: string;
    ChangeFieldName: string;
    OldValue: string;
    NewValue: string;
    ChangeEmployee: string;
    ChangeTime: string;
    YupaiOrderID: string;
    WorkPlace: string;
    QRDate?: string
    Number: number;
    ZHDate?: string;
}

export const YupaiOrderChangeMapping: FieldMapping<YupaiOrderChangeDetailDto> = {
    ActionCode: N,
    ChangeEmployee: S,
    ChangeField: S,
    ChangeFieldName: S,
    ChangeTime: S,
    NewValue: S,
    Number: S,
    OldValue: S,
    OrderCode: S,
    ProductName: S,
    QRDate: S,
    StyleCode: S,
    WorkPlace: S,
    YupaiOrderChangeID: S,
    YupaiOrderID: S,
    ZHDate: S
}

type YupaiChangeDetailDateField = "QRDate" | "ZHDate" | "ChangeTime"

export type YupaiOrderChangeDetail = {
    [K in keyof YupaiOrderChangeDetailDto]-?: K extends YupaiChangeDetailDateField ? Dayjs | null : YupaiOrderChangeDetailDto[K];
} & {
    ActionName: string;
    ChangeDate: Dayjs | null;
}

export const yupaiApi = {
    /** 列表：返回后端原始形状（不含派生字段）。要业务模型请走 yupaiService.list */
    list: () => http.get<YupaiOrderDto[]>('/plan/yupaiOrder/list', {isDel: 0}),
    /** 已取消的预订单列表（预排取消列表） */
    deletedList: () => http.get<YupaiOrderDto[]>('/plan/yupaiOrder/list', {isDel: 1}),
    /** 最近发生变化的明细 */
    changes: () => http.get<YupaiOrderChange[]>('/plan/yupaiOrder/list/change'),
    /** 保存预订单。载荷是**后端形态**（日期给字符串），所以用 DTO 而不是业务模型 */
    save: (payload: Partial<YupaiOrderDto>[]) => http.post<YupaiOrderDto>('/plan/yupaiOrder/save', payload),
    /** 日志记录 */
    log: (yupaiOrderID: string) => http.get<YupaiOrderDto[]>('//plan/yupaiOrder/log', {id: yupaiOrderID}),
    /** 删除预订单 */
    delete: (payload: YupaiOrderDel) => http.delete<string>('/plan/yupaiOrder/del', {Memo: payload.Memo}, {"body": payload.ID}),
    /** 恢复已取消的预订单（支持批量） */
    reset: (ids: string[]) => http.put<string>('/plan/yupaiOrder/reset', ids),
    /** 彻底删除已取消的预订单 */
    remove: (id: string) => http.delete<string>('/plan/yupaiOrder/remove', {id}),
    /** 发布预订单 */
    submit: (ids: string[]) => http.post<string>("/plan/yupaiOrder/submit", ids),
    /** 用户预订单权限部门 */
    userDepartment: () => http.get<string[]>('/plan/yupaiOrder/department'),
    /**
     * 预排汇总：按「日期口径」取一段日期内的预订单整行。
     *
     * `DateType` 决定按哪种日期筛（全部 / 新增 / 更新），语义在后端；
     * 返回的是完整预订单（含 18 个机型尺码 `MCSize1..18`）。
     */
    groupList: (query: YupaiOrderGroupQuery) =>
        http.post<YupaiOrderDto[]>('/plan/yupaiOrder/groupList', query),
    /** 已下单列表 */
    completeList: (query: YupaiOrderCompleteListQuery) =>
        http.post<YupaiOrderDto[]>('/plan/yupaiOrder/completeList', query),
    /** 已下单汇总（主行内含款式明细） */
    completeGroup: (query: YupaiOrderCompleteGroupQuery) =>
        http.post<YupaiOrderCompleteGroupDto[]>('/plan/yupaiOrder/completeGroup', query),
    /** 预订单已下单分批汇总 */
    completeDeliverPlan: () =>
        http.postSchema(
            '/plan/yupaiOrder/completeDeliverPlan',
            YupaiOrderCompleteDeliverPlanSchema.array(),
            {},
        ),
    /**
     * 按月汇总（存储过程 `[transitDB].dbo.YupaiOrderDeliverGroup`）。
     *
     * 与其它接口不同，这条走 **SQL 适配层**而不是 HTTP 业务接口：旧客户端也是直接调存储过程。
     * 返回的是 `SQLResult`，转成 `YupaiOrderDeliverGroup[]` 由 `yupaiService.deliverGroup` 负责
     * （`DataVals` 里所有值都是字符串，必须过 mapping 才有数字）。
     *
     * `employeeNo` 由页面从登录态传入 —— api 层不依赖 React context。
     */
    deliverGroup: (year: string, employeeNo: string) =>
        sqlApi.procedure({
            ProcedureName: '[transitDB].dbo.YupaiOrderDeliverGroup',
            Args: deliverGroupArgs(year, employeeNo),
        }),

    /**
     * 按部门汇总（存储过程 `[transitDB].dbo.YupaiOrderDeliverGroupDepartment`）。
     *
     * 与 `deliverGroup` 同一套参数，多返回 `DepartmentID` / `Department`。
     */
    deliverGroupDepartment: (year: string, employeeNo: string) =>
        sqlApi.procedure({
            ProcedureName: '[transitDB].dbo.YupaiOrderDeliverGroupDepartment',
            Args: deliverGroupArgs(year, employeeNo),
        }),
    /**
     * 按订单前缀获取默认业务员
     * @param orderPrefix 订单前缀
     */
    defaultYwy: async (orderPrefix: string): Promise<ApiResponse<YupaiOrderDefaultYwy>> => {
        const sqlString = "SELECT a.EmployeeName,a.EmployeeNo,b.DepartmentID,b.Department FROM [transitDB].[dbo].[YupaiOrderYwy] a INNER JOIN [BDDMS].dbo.Employee b ON a.EmployeeNo = b.EmployeeNo where a.OrderPrefix = ?"
        const result = await sqlApi.query({SQL: sqlString, Args: [orderPrefix]})
        if (result.data && (result.data.DataVals?.length ?? 0) > 0) {
            return {
                code: 0,
                data: {
                    EmployeeNo: result.data.DataVals?.[0]["EmployeeNo"] ?? '',
                    EmployeeName: result.data.DataVals?.[0]["EmployeeName"] ?? '',
                    Department: result.data.DataVals?.[0]["Department"] ?? '',
                    DepartmentID: result.data.DataVals?.[0]["DepartmentID"] ?? '',
                }
            }
        }
        return {
            code: 0,
        }
    },

    /**
     * 获取款式描述
     * @param styleCode 款号
     */
    styleName: async (styleCode: string): Promise<ApiResponse<string>> => {
        const sqlString = "SELECT name FROM [BDDMS].[dbo].[baj_material] WHERE name like ? AND code LIKE ? ORDER BY code DESC"
        const result = await sqlApi.query({SQL: sqlString, Args: [styleCode + "[吖-座]%", "388%"]})
        if (result.data) {
            return {
                code: 0,
                data: toStringOrEmpty(result.data.DataVals?.[0]["name"])
            }
        }
        return {
            code: 0,
        }
    },

    /**
     * 获取款式默认值
     * @param styleCode 款号
     */
    styleDefaultValue: async (styleCode: string): Promise<ApiResponse<YupaiOrderDto>> => {
        const sqlString = "SELECT * FROM [transitDB].[dbo].[YupaiOrder] WHERE StyleCode = ? ORDER BY UpdateTime DESC"
        const result = await sqlApi.query({SQL: sqlString, Args: [styleCode]})
        if (result.data && result.data.DataVals && result.data.DataVals.length > 0) {
            const oldOrder = result.data.parse<YupaiOrderDto>(YupaiOrderMapping)
            if (oldOrder) {
                return {
                    code: 0,
                    data: oldOrder
                }
            }
        }
        return {
            code: 0,
        }
    },

    /**
     * 分批数据保存
     * @param payload
     */
    batchSave: (payload: YupaiOrderBatchSave) => http.post<string>("/plan/yupaiOrder/batchSave", payload),

    /**
     * 生产组织设置
     * @param payload
     */
    orgSetting: (payload: YupaiOrderOrgSettings) => http.post<string>('/plan/yupaiOrder/orgSet', payload),

    /**
     * PMC资料信息设置
     * @param orderCode
     * @param ylzlDate
     * @param yldhDate
     */
    pmcSetting: (orderCode: string, ylzlDate: string, yldhDate: string) => http.post<string>('/plan/yupaiOrder/pmcSet', undefined, {
        "params": {
            "orderCode": orderCode,
            "ylzlDate": ylzlDate,
            "yldhDate": yldhDate
        }
    }),

    /**
     * 预订单阶段设置
     * @param payload
     */
    orderStepSave: (payload: YupaiOrderStep[]) => http.post<string>('/plan/yupaiOrder/stepSave', payload),
};
