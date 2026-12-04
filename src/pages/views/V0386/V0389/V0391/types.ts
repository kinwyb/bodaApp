import dayjs, {type Dayjs} from 'dayjs';
import type {
    SewProcess,
    SewProcessMaterial,
    SewProcessQuery,
    SewProcessWorkStep,
} from '@/api';
import type {BomTableApi} from './models/detail/BomTable';

/** 详情：Swagger 里没列出来、但旧站页面确实在用的两个字段（loose schema 会原样带回来） */
export type SewProcessDetail = SewProcess & {
    WorkPlace?: string | null;
    PlanEndDate?: string | null;
};

/** 查询条的值（日期区间 + 款号，与旧站一致） */
export type SearchValues = {
    range?: [Dayjs | null, Dayjs | null] | null;
    StyleCode?: string;
};

/** BOM 表的行：直接继承接口结构，__key 只在本表内当 rowId 用 */
export type BomRow = SewProcessMaterial & {__key: string};

/** 四组工序的字段名（旧站就是这四个数组） */
export type StepGroup = 'FJStep' | 'XJStep' | 'SewStep' | 'JYStep';

/** 工序表的行：直接继承接口结构，__key 只在本表内当 rowId 用 */
export type StepRow = SewProcessWorkStep & {__key: string};

/** 详情表单暴露给命令 / 页面的写口 */
export type SewProcessFormApi = {
    /** 保存；失败时抛错（命令会弹原因） */
    save: () => Promise<void>;
    /** 把另一张工艺的 BOM 明细套到当前表单（只复制物料，与旧站一致） */
    copyMaterialsFrom: (processID: string) => Promise<void>;
    /** 界面桥读取的实时状态：工艺路线、候选和 BOM 行 */
    state: () => {
        workID: string;
        workOptions: Array<{label: string; value: string}>;
        materials: BomRow[];
        steps: StepRow[];
    };
    /** BOM 行编辑 / 删除 / 新增都复用表格自己的交互与后端删除逻辑 */
    bomTable: () => BomTableApi | null;
    /** 切换工艺路线；页面会同步重载该路线的只读工序明细 */
    setWorkID: (value: string) => void;
};

/** 页面入口参数：列表页无参打开，详情页由列表传 sewProcessID（有它 = 详情页签） */
export type SewProcessViewParams = {
    sewProcessID?: string;
    styleCode?: string;
};

/**
 * 查询条 → 接口入参。
 *
 * 空值一律**不传**：旧站清空日期时把结束日期写成 `2099-12-31`，
 * 这里直接省掉该字段，语义一样但不会因为空串被后端当成 `<= ''` 而查出 0 行。
 */
export function toQuery(values: SearchValues): SewProcessQuery {
    const [start, end] = values.range ?? [];
    const query: SewProcessQuery = {};
    if (start) query.CreateStartDate = start.format('YYYY-MM-DD');
    if (end) query.CreateEndDate = end.format('YYYY-MM-DD');
    const styleCode = values.StyleCode?.trim();
    if (styleCode) query.StyleCode = styleCode;
    return query;
}

/**
 * 接口入参 → 查询条的值。
 *
 * 界面桥的 `query.set` 改的是页面 state，Ant Design Form 的 store 不知道；
 * 不回写的话界面会停在旧条件，用户再点一次「查询」还会把桥改的条件覆盖回去。
 */
export function toSearchValues(query: SewProcessQuery): SearchValues {
    return {
        range: [
            query.CreateStartDate ? dayjs(query.CreateStartDate) : null,
            query.CreateEndDate ? dayjs(query.CreateEndDate) : null,
        ],
        StyleCode: query.StyleCode ?? '',
    };
}
