import {useCallback, useEffect, useState} from 'react';
import {App} from 'antd';
import {dyOrderApi, dyOrderFlowApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {isDebugEnv} from '@/utils';
import {CHECK_TYPE} from '../../constants';
import type {DyOrderCheckData, DyOrderErrData, DyOrderInfo} from '@/api/schemas/plm/dyOrder.ts';
import {createPageTranslator} from '@/i18n';

const t = createPageTranslator('V0386_V0387_V0388');

export type DyOrderDetailData = {
    detail: DyOrderInfo | null;
    /**
     * 三类品质确认记录**分开存**，不再拼成一个数组。
     *
     * 以前拼在一起、靠行数据里的 `CheckType` 再过滤 —— 但那个字段接口根本不返回
     * （`DyOrderCheckDataSchema` 里没有），`Number(undefined)` 恒为 NaN，
     * 结果三个区块永远显示「暂无记录」。来源本来就是三个不同的请求，分开存最准。
     */
    boardRecords: DyOrderCheckData[];
    tdRecords: DyOrderCheckData[];
    customerRecords: DyOrderCheckData[];
    errorRecords: DyOrderErrData[];
    loading: boolean;
    /** 主数据加载失败的原因；没失败时是空串（命令条与桥都要区分「没数据」和「读失败」） */
    error: string;
    /** 重新拉一次；Promise 在数据落定后结束 */
    reload: () => Promise<void>;
};

/**
 * 详情数据的加载。
 *
 * 放在页面这一层而不是视图组件里：页面要用同一份数据做三件事 ——
 * 渲染内容、算命令的 disabled（`activeRow` 来自它）、回答界面桥的快照。
 */
export function useDyOrderDetail(dyOrderID: string): DyOrderDetailData {
    const {message} = App.useApp();
    const [detail, setDetail] = useState<DyOrderInfo | null>(null);
    const [boardRecords, setBoardRecords] = useState<DyOrderCheckData[]>([]);
    const [tdRecords, setTdRecords] = useState<DyOrderCheckData[]>([]);
    const [customerRecords, setCustomerRecords] = useState<DyOrderCheckData[]>([]);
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

            setBoardRecords(pickRecords('打样核板', board));
            setTdRecords(pickRecords('TD确认', td));
            setCustomerRecords(pickRecords('客户确认', customer));
            setErrorRecords(pickRecords('异常', errors));
        } catch (err) {
            const text = ErrorMessage(err, t('加载打样单详情失败'));
            setError(text);
            void message.error(text);
        } finally {
            setLoading(false);
        }
    }, [message, dyOrderID]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return {detail, boardRecords, tdRecords, customerRecords, errorRecords, loading, error, reload};
}

/**
 * 取记录类接口的结果。
 *
 * 失败时**开发期必须吵一句**：这类接口以前是静默吞掉失败的（区块显示「暂无记录」），
 * 于是「接口明明返回了数据、界面却是空的」只能靠猜。多半是响应 schema 对不上
 * （比如数字字段回来是字符串），日志里会直接给出 ZodError 的路径。
 */
function pickRecords<T>(label: string, result: PromiseSettledResult<{ data?: T[] }>): T[] {
    if (result.status === 'fulfilled') return result.value.data ?? [];
    if (isDebugEnv) {
        console.error(
            `[打样单详情] ${label}记录加载失败，该区块将显示为「暂无记录」`,
            result.reason,
        );
    }
    return [];
}
