import type {Dayjs} from 'dayjs';
import type {RefObject} from 'react';
import type {
    DesignCostDye,
    DesignCostKnitMaterial,
    DesignCostList,
    DesignCostOther,
    DesignCostSewMaterial,
    DesignCostWorker,
    QuotationMode,
    QuotationQuery,
    SaleCost,
    SaleCostManager,
    SaleCostRun,
} from '@/api';
import type {CommandContext, CommandFactory} from '@/components/commands';
import type {EditableTableApi} from '@/components/editable-table';
import type {FilterTableApi} from '@/components/grid-table';
import {now} from '@/utils';

/** 销售 / 财务报价的页面入口参数：没有 costID 就是列表，有就是详情页签 */
export type QuotationViewParams = {
    costID?: string;
    /** 旧站路由上的 type（look / edit），仅为兼容旧跳转保留 */
    type?: string;
};

/** 查询条的值（提交 / 审核只有销售报价用） */
export type QuotationSearchValues = {
    range?: [Dayjs | null, Dayjs | null] | null;
    StyleCode?: string;
    OrderCode?: string;
    /** 'true' / 'false' / undefined */
    IsCheck?: string;
    IsAudit?: string;
};

/** 列表页的查询条件：日期不能为空，未选时默认近 1 个月 */
export const toQuery = (values: QuotationSearchValues): QuotationQuery => {
    const end = now();
    const start = end.subtract(1, 'month');
    return {
        StyleCode: values.StyleCode ?? '',
        OrderCode: values.OrderCode ?? '',
        CreateStartDate: values.range?.[0] ? values.range[0].format('YYYY-MM-DD') : start.format('YYYY-MM-DD'),
        CreateEndDate: values.range?.[1] ? values.range[1].format('YYYY-MM-DD') : end.format('YYYY-MM-DD'),
        IsCheck: values.IsCheck ?? '',
        IsAudit: values.IsAudit ?? '',
    };
};

/* ────────────────────────── 明细行 ────────────────────────── */

/** 织造 BOM 行 */
export type KnitRow = DesignCostKnitMaterial & {__key: string};
/** 缝制 BOM 行 */
export type SewRow = DesignCostSewMaterial & {__key: string};
/** 包装 BOM 行（结构与缝制相同） */
export type PackRow = DesignCostSewMaterial & {__key: string};
/** 染色成本行 */
export type DyeRow = DesignCostDye & {__key: string};
/** 其他费用行 */
export type OtherRow = DesignCostOther & {__key: string};
/** 工序工资（单行） */
export type WorkerRow = DesignCostWorker & {__key: string};
/** 制造费用（单行） */
export type RunRow = SaleCostRun & {__key: string};
/** 经营费用行 */
export type ManagerRow = SaleCostManager & {__key: string};

/** 详情页持有的全部明细（保存时一起提交） */
export type QuotationRows = {
    KnitCost: KnitRow[];
    SewCost: SewRow[];
    PackCost: PackRow[];
    DyeCost: DyeRow[];
    OtherCost: OtherRow[];
    WorkerCost: WorkerRow;
    RunCost: RunRow;
    ManagerCost: ManagerRow[];
};

/** 各表的行级写口（界面桥按它执行 update / add / remove） */
export type QuotationTables = {
    KnitCost: EditableTableApi<KnitRow> | null;
    SewCost: EditableTableApi<SewRow> | null;
    PackCost: EditableTableApi<PackRow> | null;
    DyeCost: EditableTableApi<DyeRow> | null;
    OtherCost: EditableTableApi<OtherRow> | null;
    ManagerCost: EditableTableApi<ManagerRow> | null;
    /** 工序工资 / 制造费用是单行表，只支持改，不支持增删 */
    WorkerCost: EditableTableApi<WorkerRow> | null;
    RunCost: EditableTableApi<RunRow> | null;
};

/** 详情表单暴露给命令 / 界面桥的写口 */
export type QuotationFormApi = {
    /** 保存整单；失败时抛错（命令会弹原因） */
    save: () => Promise<void>;
    /** 改基本信息（界面桥用）：只写传入的字段，并触发重量 / 工时 / 订单量的联动 */
    setOrder: (patch: Record<string, unknown>) => boolean;
    /** 当前明细（带 __key，保存时剥掉） */
    rows: () => QuotationRows;
    tables: () => QuotationTables;
};

/* ────────────────────────── 列表命令 ────────────────────────── */

export type QuotationListDeps = {
    mode: QuotationMode;
    /** 当前已提交的查询条件：列表导出按其中的日期范围生成 */
    query: QuotationQuery;
    activeRow: DesignCostList | null;
    tableRef: RefObject<FilterTableApi | null>;
    reload: () => Promise<void>;
    /** 打开详情页签（等价双击行） */
    openDetail: (row: DesignCostList) => void;
    /** 打开发起弹窗：自制报价 / 复制报价（只有销售报价有） */
    openCreate: (kind: 'custom' | 'copy') => void;
};

export type QuotationListContext = CommandContext<QuotationListDeps>;
export type QuotationListFactory = CommandFactory<QuotationListContext>;

/* ────────────────────────── 详情命令 ────────────────────────── */

export type QuotationDetailDeps = {
    mode: QuotationMode;
    detail: SaleCost | null;
    reload: () => Promise<void>;
    back: () => void;
    /** 保存整单（命令的「编辑 / 保存」按钮共用） */
    save: () => Promise<void>;
    editing: boolean;
    setEditing: (value: boolean) => void;
    /** 放弃本次未保存的编辑，回到加载时的数据 */
    cancelEdit: () => void;
    /** 提交 / 收回（只有销售报价有） */
    check: (isCheck: boolean) => Promise<void>;
    /** 审核 / 取消审核 */
    audit: (isAudit: boolean) => Promise<void>;
};

export type QuotationDetailContext = CommandContext<QuotationDetailDeps>;
export type QuotationDetailFactory = CommandFactory<QuotationDetailContext>;
