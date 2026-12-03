import {useCallback, useEffect, useState} from 'react';
import {knitProcessApi, type KnitProcess} from '@/api';
import {ErrorMessage} from '@/api/request';
import {createPageTranslator} from '@/i18n';

const t = createPageTranslator('V0386_V0389_V0390');

/** 详情数据：列表与详情命令、桥共用同一份，避免各拉各的 */
export function useKnitProcessDetail(processID: string) {
    const [detail, setDetail] = useState<KnitProcess | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const reload = useCallback(async () => {
        setLoading(true);
        try {
            const res = await knitProcessApi.info(processID);
            setDetail({
                ...res,
                Materials: res.Materials ?? [],
                SizeSpecs: res.SizeSpecs ?? [],
            });
            setError('');
        } catch (err) {
            setDetail(null);
            setError(ErrorMessage(err, t('加载织造工艺详情失败')));
        } finally {
            setLoading(false);
        }
    }, [processID]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return {detail, loading, error, reload, setDetail};
}
