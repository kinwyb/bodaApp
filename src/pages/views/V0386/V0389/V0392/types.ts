import dayjs, {type Dayjs} from 'dayjs';
import type {
    SewProcessWork,
    SewProcessWorkQuery,
    SewProcessWorkStep,
} from '@/api';

/** 查询条的值（日期区间 + 款号 + 工序名称 + 工艺名称，与旧站一致） */
export type SearchValues = {
    range?: [Dayjs | null, Dayjs | null] | null;
    StyleCode?: string;
    WorkName?: string;
    SewProcessWorkName?: string;
};

/** 四组工序的字段名（旧站就是这四个数组） */
export type StepGroup = 'FJStep' | 'XJStep' | 'SewStep' | 'JYStep';

/** 工序表的行：直接继承接口结构，__key 只在本表内当 rowId 用 */
export type StepRow = SewProcessWorkStep & {__key: string};

/** 详情表单暴露给命令 / 页面的写口 */
export type SewProcessWorkFormApi = {
    /** 保存；失败时抛错（命令会弹原因） */
    save: () => Promise<void>;
    /** 按单据编码把另一条工序的四组工序套到当前表单（只复制工序，与旧站一致） */
    copyFrom: (processID: string) => Promise<void>;
    /** 当前四组工序合起来的行（预览弹窗用） */
    allRows: () => StepRow[];
    /** 界面桥读取的名称、图片与四组工序 */
    state: () => {
        name: string;
        image: string;
        steps: Record<StepGroup, StepRow[]>;
    };
    setName: (value: string) => void;
    /** 改一道工序；按 ND / 工价变化重算测试值与标准产量 */
    updateStep: (rowId: string, values: Partial<StepRow>) => StepRow | null;
    /** 在某组末尾或指定行后插入一道空工序 */
    addStep: (group: StepGroup, afterRowId?: string) => string | null;
    /** 删除一道工序；已保存的行先走后端删除，失败时保留本地行 */
    removeStep: (rowId: string) => Promise<boolean>;
};

/** 页面入口参数：列表页无参打开；copy=true 表示「复制」进入的新单模式 */
export type SewProcessWorkViewParams = {
    sewProcessWorkID?: string;
    styleCode?: string;
    copy?: boolean;
};

/**
 * 查询条 → 接口入参。
 *
 * 空值一律不传（同 V0391）：空串被后端当成 `<= ''` 会查出 0 行。
 */
export function toQuery(values: SearchValues): SewProcessWorkQuery {
    const [start, end] = values.range ?? [];
    const query: SewProcessWorkQuery = {};
    if (start) query.CreateStartDate = start.format('YYYY-MM-DD');
    if (end) query.CreateEndDate = end.format('YYYY-MM-DD');
    const styleCode = values.StyleCode?.trim();
    if (styleCode) query.StyleCode = styleCode;
    const workName = values.WorkName?.trim();
    if (workName) query.WorkName = workName;
    const processName = values.SewProcessWorkName?.trim();
    if (processName) query.SewProcessWorkName = processName;
    return query;
}

/** 接口入参 → 查询条的值；界面桥 query.set 后用它回写 Form */
export function toSearchValues(query: SewProcessWorkQuery): SearchValues {
    return {
        range: [
            query.CreateStartDate ? dayjs(query.CreateStartDate) : null,
            query.CreateEndDate ? dayjs(query.CreateEndDate) : null,
        ],
        StyleCode: query.StyleCode ?? '',
        WorkName: query.WorkName ?? '',
        SewProcessWorkName: query.SewProcessWorkName ?? '',
    };
}

/** 列表行就是接口的工序列 */
export type SewProcessWorkRow = SewProcessWork;
