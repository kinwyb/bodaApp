import type {MaterialRow, SizeSpecRow} from '../../types';

export const createSizeSpecRow = (key: string): SizeSpecRow => ({
    __key: key,
    SortNo: 0,
    SpecID: '',
    SpecName: '',
    HotDownSize: '',
    DyeBackSize: '',
    CompSize: '',
    Memo: '',
    EndProduct: '',
    Allowance: '',
});

export const createMaterialRow = (key: string): MaterialRow => ({
    __key: key,
    SortNo: 0,
    MaterialCode: '',
    MaterialName: '',
    MaterialVID: '',
    VFree4Name: '',
    VFree6Name: '',
    VFree7Name: '',
    VFree8Name: '',
    Productor: '',
    Tension: '',
    ComponentVal: '',
});
