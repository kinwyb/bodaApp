import type {Dayjs} from 'dayjs';

/** 顶部查询条的取值（与后端入参的对应关系见 index.tsx 的 toQuery） */
export type SearchValues = {
    /** 日期区间，落到后端是 StartDate / EndDate */
    dateRange: [Dayjs?, Dayjs?];
    /** 打样单号 */
    styleCode?: string;
    /** 业务员（姓名） */
    ywy?: string;
    /** 打样师（姓名，不是工号） */
    dyUser?: string;
    /** TD（工号，不是姓名） */
    td?: string;
    simpleTypeID?: string;
    orderCode?: string;
    /** 勾上只查未审核 */
    unaudited?: boolean;
};

/** 一个路由内的两种视图：列表 / 单据详情 */
export type PageMode = 'list' | 'detail';

/**
 * 弹窗用可辨识联合调度，不写十几个 open 布尔值。
 *
 * 「新增 / 编辑 / 复制」不在这里 —— 它们共用同一个表单弹窗，走 `formMode + formRow`；
 * 这里只放互不相干的短生命周期弹窗。
 */
export type DyOrderDialogKind =
    | 'difficulty'
    | 'uploadAttach'
    | 'workPrice'
    | 'boardCheck'
    | 'customerQuality'
    | 'tdQuality'
    | 'category'
    | 'tdPlate'
    | 'special'
    | 'fabric'
    | 'auth'
    | 'quotation'
    | 'dyeCheck'
    | 'updateSewItems'
    | 'planDate'
    | 'assignTD';

/** 表单弹窗的三种模式（复制 = 预填原单但清主键） */
export type FormMode = 'add' | 'edit' | 'copy';
