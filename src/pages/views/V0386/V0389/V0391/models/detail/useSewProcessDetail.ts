import {useCallback, useEffect, useState} from 'react';
import {sewProcessApi} from '@/api';
import {ErrorMessage} from '@/api/request';
import {createPageTranslator} from '@/i18n';
import type {SewProcessDetail} from '../../types';

const t = createPageTranslator('V0386_V0389_V0391');

/** 详情数据：页面命令与表单共用同一份，避免各拉各的 */
export function useSewProcessDetail(processID: string) {
    const [detail, setDetail] = useState<SewProcessDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const reload = useCallback(async () => {
        setLoading(true);
        try {
            const res = await sewProcessApi.info(processID);
            setDetail({
                ...res,
                Materials: res.Materials ?? [],
                FJStep: res.FJStep ?? [],
                XJStep: res.XJStep ?? [],
                SewStep: res.SewStep ?? [],
                JYStep: res.JYStep ?? [],
            } as SewProcessDetail);
            setError('');
        } catch (err) {
            setDetail(null);
            setError(ErrorMessage(err, t('加载缝制工艺详情失败')));
        } finally {
            setLoading(false);
        }
    }, [processID]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return {detail, loading, error, reload, setDetail};
}
