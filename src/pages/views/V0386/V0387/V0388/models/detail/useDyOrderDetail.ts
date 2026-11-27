import {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {dyOrderApi, dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {CHECK_TYPE} from '../../constants';
import type {DyOrderCheckData, DyOrderErrData, DyOrderInfo} from '@/api/schemas/plm/dyOrder.ts';

export type DyOrderDetailData = {
    detail: DyOrderInfo | null;
    checkRecords: DyOrderCheckData[];
    errorRecords: DyOrderErrData[];
    loading: boolean;
    /** 加载失败的原因；没失败时是空串（命令条与桥都要区分「没数据」和「读失败」） */
    error: string;
    /** 重新拉一次；Promise 在数据落定后结束 */
    reload: () => Promise<void>;
};

/**
 * 详情数据的加载。
 *
 * 放在页面这一层而不是视图组件里：页面要用同一份数据做三件事 ——
 * 渲染视图、算命令的 disabled（`activeRow` 来自它）、回答界面桥的快照。
 * 视图只管画，不再自己请求。
 */
export function useDyOrderDetail(dyOrderID: string): DyOrderDetailData {
    const {message} = App.useApp();
    const [detail, setDetail] = useState<DyOrderInfo | null>(null);
    const [checkRecords, setCheckRecords] = useState<DyOrderCheckData[]>([]);
    const [errorRecords, setErrorRecords] = useState<DyOrderErrData[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const reload = useCallback(async () => {
        if (!dyOrderID) return;
        setLoading(true);
        try {
            /*
             * 主数据失败就没有详情可看，必须报错；
             * 记录类接口失败只影响对应区块，用 allSettled 兜住，不让整页空白。
             */
            const [info, board, td, customer, errors] = await Promise.allSettled([
                dyOrderApi.info(dyOrderID),
                dyOrderFlowApi.checkData(dyOrderID, CHECK_TYPE.BOARD),
                dyOrderFlowApi.checkData(dyOrderID, CHECK_TYPE.TD),
                dyOrderFlowApi.checkData(dyOrderID, CHECK_TYPE.CUSTOMER),
                dyOrderFlowApi.errDataList(dyOrderID),
            ]);

            if (info.status === 'rejected') {
                throw info.reason;
            }
            setDetail(info.value.data ?? null);
            setError('');

            const pick = (result: PromiseSettledResult<{ data?: DyOrderCheckData[] }>) =>
                result.status === 'fulfilled' ? (result.value.data ?? []) : [];
            setCheckRecords([...pick(board), ...pick(td), ...pick(customer)]);
            setErrorRecords(
                errors.status === 'fulfilled' ? (errors.value.data ?? []) : [],
            );
        } catch (err) {
            const text = ErrorMessage(err, '加载打样单详情失败');
            setError(text);
            void message.error(text);
        } finally {
            setLoading(false);
        }
    }, [message, dyOrderID]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return {detail, checkRecords, errorRecords, loading, error, reload};
}
