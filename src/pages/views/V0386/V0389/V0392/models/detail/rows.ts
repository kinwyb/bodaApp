import type {StepRow} from '../../types';

/** 工序新行：旧站 addtableData / forwardTableRow 用的那一组空字段 */
export const createStepRow = (key: string): StepRow => ({
    __key: key,
    RowNo: 0,
    WorkName: '',
    WorkDesc: '',
    Memo: '',
    WorkGroup: '',
    ND: '',
    PinSpec: '',
    PinWidth: '',
    TestVal: '',
    GJ: null,
    WorkQty: '',
    Images: [],
    SewProcessWorkStepID: '',
    SewProcessWorkID: '',
});
