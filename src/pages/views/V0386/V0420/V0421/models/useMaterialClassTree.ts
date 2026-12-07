import {useEffect, useState} from 'react';
import {materialClassApi, type MaterialClassTree} from '@/api';
import {ErrorMessage} from '@/api/request';

/**
 * 物料分类树的取数 hook（部件档案弹窗用）。
 *
 * 两个分类字段（白坯 / 毛坯）共用同一棵树，所以：
 *
 * - 数据缓存在**模块级**：同一会话里反复开关弹窗只请求一次；
 * - 请求失败时清掉缓存，下次打开会重试（不把「一次网络抖动」变成「永远空树」）。
 *
 * `enabled` 传 false 时不请求：弹窗没打开前不该为它花钱。
 */
let treeCache: Promise<MaterialClassTree[]> | null = null;

function loadTree(): Promise<MaterialClassTree[]> {
    if (!treeCache) {
        treeCache = materialClassApi.tree('2')
            .then((res) => res.data ?? [])
            .catch((error: unknown) => {
                treeCache = null;
                throw error;
            });
    }
    return treeCache;
}

export function useMaterialClassTree(enabled: boolean): {
    tree: MaterialClassTree[];
    loading: boolean;
    /** 本次取数是否已经有结果（成功或失败）；失败时允许退化成手输 */
    settled: boolean;
    /** 取数失败时的文案（空串表示没问题），由调用方决定怎么提示 */
    error: string;
} {
    const [tree, setTree] = useState<MaterialClassTree[]>([]);
    const [loading, setLoading] = useState(false);
    const [settled, setSettled] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!enabled) return;
        let alive = true;
        setLoading(true);
        setSettled(false);
        setError('');
        void loadTree()
            .then((rows) => {
                if (!alive) return;
                setTree(rows);
            })
            .catch((err: unknown) => {
                if (!alive) return;
                setError(ErrorMessage(err, '物料分类加载失败'));
            })
            .finally(() => {
                if (alive) {
                    setLoading(false);
                    setSettled(true);
                }
            });
        return () => {
            alive = false;
        };
    }, [enabled]);

    return {tree, loading, settled, error};
}
