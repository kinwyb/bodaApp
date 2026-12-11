import {useCallback, useEffect, useState} from 'react';
import type {QuotationMode, SaleCost} from '@/api';
import {quotationApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';

/** 详情数据：详情页、命令与界面桥共用同一份，避免各拉各的 */
export function useQuotationDetail(mode: QuotationMode, costID: string) {
    const {t} = usePageI18n();
    const [detail, setDetail] = useState<SaleCost | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const reload = useCallback(async () => {
        if (!costID) {
            setDetail(null);
            setError(t('缺少报价单 ID'));
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const res = await quotationApi.info(mode, costID);
            setDetail(res);
            setError('');
        } catch (err) {
            setDetail(null);
            setError(ErrorMessage(err, t('加载报价详情失败')));
        } finally {
            setLoading(false);
        }
    }, [costID, mode, t]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return {detail, loading, error, reload, setDetail};
}
