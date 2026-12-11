/**
 * 报价明细的行工厂：新建行的字段与默认值。
 *
 * 默认值照旧站「添加」按钮：织造损耗 4%、缝制 / 包装 / 染色损耗 2%，其余留空。
 * 这些默认值**不参与「空行」判定**（见各表的 `blankFields`），
 * 否则编辑态末尾自动补的空白行会被当成真实数据提交。
 */

import type {DyeRow, KnitRow, ManagerRow, OtherRow, PackRow, RunRow, SewRow, WorkerRow} from './types';

export const createKnitRow = (key: string): KnitRow => ({
    __key: key,
    SortNo: 0,
    MaterialCode: '',
    MaterialName: '',
    MaterialVID: '',
    CostMaterialID: '',
    BatchNo: '',
    NX: '',
    Rate: null,
    Qty: null,
    Price: null,
    Sunhao: 4,
    SrcSunhao: null,
    Unit: '',
    Cost: null,
    Memo: '',
});

export const createSewRow = (key: string): SewRow => ({
    __key: key,
    SortNo: 0,
    MaterialCode: '',
    MaterialName: '',
    MaterialVID: '',
    CostMaterialID: '',
    Color: '',
    Size: '',
    Qty: '',
    Unit: '',
    Price: null,
    Sunhao: 2,
    SrcSunhao: null,
    Cost: null,
    Memo: '',
});

/** 包装与缝制结构完全一致（旧站用同一个 DTO），只是走不同的数组 */
export const createPackRow = (key: string): PackRow => createSewRow(key);

export const createDyeRow = (key: string): DyeRow => ({
    __key: key,
    DyeName: '',
    Color: '',
    Price: '',
    Weight: '',
    Sunhao: '2',
    Cost: '',
    CostValueID: '',
    Memo: '',
});

export const createOtherRow = (key: string): OtherRow => ({
    __key: key,
    CostName: '',
    Cost: '',
    CostValueID: '',
    Memo: '',
});

export const createWorkerRow = (key: string): WorkerRow => ({
    __key: key,
    Knit: '',
    SewPower: '',
    SrcSew: '',
    Sew: '',
    Pack: '',
    Check: '',
    Manage: '',
    Loss: '',
    Cost: '',
    Memo: '',
});

export const createRunRow = (key: string): RunRow => ({
    __key: key,
    ZJ: '',
    Machine: '',
    WatherPower: '',
    LYRate: '',
    Sum: '',
    DayNum: '',
    Cost: '',
    Memo: '',
});

export const createManagerRow = (key: string): ManagerRow => ({
    __key: key,
    ManagerName: '',
    Value: '',
    Cost: '',
    CostValueID: '',
    Memo: '',
});
