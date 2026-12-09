import React, {useCallback, useEffect, useMemo, useState, useSyncExternalStore} from 'react';
import {
    Alert,
    Button,
    Descriptions,
    Drawer,
    Empty,
    Input,
    message,
    Segmented,
    Spin,
    Switch,
    Tag,
    theme,
    Typography
} from 'antd';
import {ClearOutlined, CopyOutlined, ReloadOutlined} from '@ant-design/icons';
import {GridTable} from '@/components/grid-table/GridTable';
import type {AppColumnDef} from '@/components/grid-table/columnBuilder';
import type {GridTableCellInfo} from '@/components/grid-table/types';
import {formatDateTime} from '@/utils';
import type {HttpTraceEntry, SqlTraceItem} from '@/api/http-trace';
import {
    clearHttpTraces,
    clearSqlTraceCache,
    fetchSqlTrace,
    getHttpTraceSnapshot,
    setHttpTraceEnabled,
    sqlTracePageUrl,
    subscribeHttpTrace,
} from '@/api/http-trace';

/**
 * 请求日志抽屉：旧客户端「Log 窗口 + HttpLog 详情窗」的合并版。
 *
 * 与旧版的三处差别（都是有意的）：
 * - 不再跳浏览器看后端的 HTML 页，直接取 `/sqltrace2` 的 JSON 自己渲染；
 * - 不做「双击响应框切 Token / 看响应体」那套隐藏交互，分块直接显示；
 * - 请求 / 响应超长时截断（旧版无上限），并在界面上标出来。
 *
 * 记录与查看是两件事：开关打开后抽屉关着也照样记，关掉抽屉不影响采集。
 */

const MONO_STYLE: React.CSSProperties = {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize: 12,
    lineHeight: 1.6,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    margin: 0,
};

const LOG_COLUMNS: AppColumnDef[] = [
    {field: 'time', title: '时间', width: 128},
    {field: 'method', title: '方式', width: 56},
    {field: 'path', title: '路径', width: 200},
    {field: 'status', title: '状态', width: 56, dataType: 'int'},
    {field: 'duration', title: '耗时', width: 68, dataType: 'int'},
    {field: 'view', title: '页签', width: 112},
];

/** 一条 SQL 里出现过的 `@pN` 参数，按序号对上 Args（实测 `@p1` → Args[0]） */
function paramPairs(sql: string, args: unknown[]): Array<{ name: string; value: unknown; found: boolean }> {
    const names: string[] = [];
    const pattern = /@p\d+/gi;
    let matched = pattern.exec(sql);
    while (matched) {
        const name = matched[0].toLowerCase();
        if (names.indexOf(name) < 0) names.push(name);
        matched = pattern.exec(sql);
    }
    return names.map((name) => {
        const index = Number(name.slice(2)) - 1;
        const found = index >= 0 && index < args.length;
        return {name, value: found ? args[index] : undefined, found};
    });
}

/** 参数值按 SQL 字面量写出来，方便复制去库里跑 */
function toSqlLiteral(value: unknown): string {
    if (value === null) return 'NULL';
    if (typeof value === 'string') return `'${value.replace(/'/g, "''")}'`;
    if (typeof value === 'boolean') return value ? '1' : '0';
    if (typeof value === 'number') return String(value);
    return `'${JSON.stringify(value).replace(/'/g, "''")}'`;
}

/** 把 SQL 里的 `@pN` 换成实际值；对不上就保留原样 */
function fillParams(sql: string, args: unknown[]): string {
    return sql.replace(/@p\d+/gi, (raw) => {
        const index = Number(raw.slice(2)) - 1;
        return index >= 0 && index < args.length ? toSqlLiteral(args[index]) : raw;
    });
}

function valueText(value: unknown): string {
    if (typeof value === 'string') return value;
    if (value === null) return 'null';
    return JSON.stringify(value) ?? String(value);
}

/** 用复制到剪贴板，失败时提示（非安全上下文下 clipboard 不可用） */
function copyText(text: string, tip: string): void {
    navigator.clipboard?.writeText(text).then(
        () => message.success(tip),
        () => message.warning('复制失败，请手动选择文本'),
    );
}

/** 单条请求的 SQL 列表：懒加载（点开详情才拉），带缓存 */
const SqlTracePanel: React.FC<{ traceId: string }> = ({traceId}) => {
    const {token} = theme.useToken();
    const [items, setItems] = useState<SqlTraceItem[] | null>(null);
    const [error, setError] = useState('');
    const [refreshing, setRefreshing] = useState(false);

    // 首次加载：setState 只发生在 then / catch 里，不在 effect 体内同步调用。
    // 换 traceId 时组件会随详情一起重建（上层 key 是请求 id），所以不必在这里清 error。
    useEffect(() => {
        let cancelled = false;
        fetchSqlTrace(traceId)
            .then((list) => {
                if (!cancelled) setItems(list);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                setItems([]);
                setError(err instanceof Error ? err.message : '取 SQL 失败');
            });
        return () => {
            cancelled = true;
        };
    }, [traceId]);

    /** 强制重拉：保留旧内容，只在按钮上转圈 */
    const handleRefresh = useCallback(async () => {
        setRefreshing(true);
        try {
            setItems(await fetchSqlTrace(traceId, true));
            setError('');
        } catch (err) {
            setError(err instanceof Error ? err.message : '取 SQL 失败');
        } finally {
            setRefreshing(false);
        }
    }, [traceId]);

    /**
     * 默认「已代入」：参数直接塞进 SQL，省得一个个对照。
     *
     * 替换进去的那段单独上色 —— 否则看不出哪些是原始 SQL、哪些是参数值，
     * 复制出去也分不清（想拿预编译原句就切「原文」）。
     */
    const [fillMode, setFillMode] = useState<'filled' | 'raw'>('filled');
    const filled = fillMode === 'filled';

    const renderSql = (sql: string, args: unknown[]): React.ReactNode => {
        if (!filled) return sql;
        const nodes: React.ReactNode[] = [];
        const pattern = /@p\d+/gi;
        let cursor = 0;
        let matched = pattern.exec(sql);
        while (matched) {
            if (matched.index > cursor) nodes.push(sql.slice(cursor, matched.index));
            const index = Number(matched[0].slice(2)) - 1;
            const found = index >= 0 && index < args.length;
            nodes.push(
                <span
                    key={`${matched.index}-${matched[0]}`}
                    style={{
                        color: found ? token.colorPrimary : token.colorError,
                        background: found ? token.colorPrimaryBg : token.colorErrorBg,
                        borderRadius: 2,
                    }}
                >
                    {found ? toSqlLiteral(args[index]) : matched[0]}
                </span>,
            );
            cursor = matched.index + matched[0].length;
            matched = pattern.exec(sql);
        }
        if (cursor < sql.length) nodes.push(sql.slice(cursor));
        return nodes;
    };

    const blockStyle: React.CSSProperties = {
        background: token.colorFillQuaternary,
        borderRadius: token.borderRadius,
        padding: 8,
        maxHeight: 260,
        overflow: 'auto',
    };

    if (!items && !error) {
        return (
            <div style={{padding: '16px 0', textAlign: 'center'}}>
                <Spin size="small"/>
            </div>
        );
    }

    return (
        <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
                <Typography.Text strong>SQL（{items?.length ?? 0} 条）</Typography.Text>
                <Segmented
                    size="small"
                    value={fillMode}
                    onChange={(value) => setFillMode(value as 'filled' | 'raw')}
                    options={[
                        {label: '已代入参数', value: 'filled'},
                        {label: '原文', value: 'raw'},
                    ]}
                />
                <Button size="small" type="text" icon={<ReloadOutlined/>} loading={refreshing} onClick={handleRefresh}>
                    刷新
                </Button>
                <Button
                    size="small"
                    type="text"
                    icon={<CopyOutlined/>}
                    disabled={!items || items.length === 0}
                    onClick={() =>
                        copyText(
                            (items ?? [])
                                .map((item) => (filled
                                    ? fillParams(item.SQL ?? '', item.Args ?? [])
                                    : (item.SQL ?? '')))
                                .join('\n\n'),
                            filled ? '已复制（参数已代入）' : '已复制 SQL 原文',
                        )
                    }
                >
                    复制
                </Button>
                <a href={sqlTracePageUrl(traceId)} target="_blank" rel="noreferrer"
                   style={{marginLeft: 'auto', fontSize: 12}}>
                    在浏览器打开
                </a>
            </div>

            {error && (
                <Alert
                    type="warning"
                    showIcon
                    title={error}
                    description="三种常见原因：网关没有转发 /sqltrace2、后端未部署该接口、本次追踪已过期。"
                />
            )}

            {!error && items && items.length === 0 && (
                <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="本次请求没有捕获到 SQL（纯内存操作，或后端未开启追踪）"
                />
            )}

            {items?.filter((item) => !filled || (!item.SQL?.startsWith("INSERT INTO PowerLog") && !item.SQL?.startsWith("SELECT * FROM PowerMenuFunc")))
                .map((item, index) => {
                    const args = item.Args ?? [];
                    const pairs = paramPairs(item.SQL ?? '', args);
                    return (
                        <div
                            key={`${item.SQL}-${index}`}
                            style={{
                                border: `1px solid ${item.Err ? token.colorErrorBorder : token.colorBorderSecondary}`,
                                borderRadius: token.borderRadius,
                                padding: 8,
                                background: token.colorBgContainer,
                            }}
                        >
                            <div style={{display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6}}>
                                <Typography.Text type="secondary">#{index + 1}</Typography.Text>
                                {item.Err ? <Tag color="red">执行出错</Tag> : <Tag color="green">成功</Tag>}
                                {item.Err &&
                                    <Typography.Text type="danger" style={{fontSize: 12}}>{item.Err}</Typography.Text>}
                            </div>
                            <pre
                                style={{...MONO_STYLE, ...blockStyle}}>{item.SQL ? renderSql(item.SQL, args) : '（空 SQL）'}</pre>
                            {(pairs.length > 0 || args.length > 0) && (
                                <div style={{marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: '4px 12px'}}>
                                    {pairs.map((pair) => (
                                        <Typography.Text key={pair.name} type="secondary" style={{fontSize: 12}}>
                                            <Typography.Text code>{pair.name}</Typography.Text>
                                            {' = '}
                                            {pair.found ? valueText(pair.value) : '（参数缺失）'}
                                        </Typography.Text>
                                    ))}
                                    {pairs.length === 0 &&
                                        args.map((value, argIndex) => (
                                            <Typography.Text key={argIndex} type="secondary" style={{fontSize: 12}}>
                                                #{argIndex + 1} = {valueText(value)}
                                            </Typography.Text>
                                        ))}
                                    {filled && (
                                        <Typography.Text type="secondary" style={{fontSize: 12, marginTop: 3}}>
                                            彩色部分为代入的参数值
                                        </Typography.Text>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
        </div>
    );
};

/** 请求详情：请求参数 / 响应结果 / SQL 三段 */
const TraceDetail: React.FC<{ entry: HttpTraceEntry }> = ({entry}) => {
    const {token} = theme.useToken();
    const blockStyle: React.CSSProperties = {
        background: token.colorFillQuaternary,
        borderRadius: token.borderRadius,
        padding: 8,
        maxHeight: 180,
        overflow: 'auto',
    };

    return (
        <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
            <div>
                <Typography.Text strong ellipsis={{tooltip: entry.url}} style={{fontSize: 13}}>
                    {entry.method} {entry.url}
                </Typography.Text>
                <div style={{marginTop: 4}}>
                    {entry.ok ? <Tag color="green">{entry.status || 200}</Tag> :
                        <Tag color="red">{entry.status || '失败'}</Tag>}
                    {entry.mock && <Tag color="orange">mock</Tag>}
                    {entry.truncated && <Tag>内容已截断</Tag>}
                </div>
            </div>

            <Descriptions
                size="small"
                column={1}
                items={[
                    {
                        key: 'trace',
                        label: 'TraceID',
                        children: <Typography.Text copyable code>{entry.traceId}</Typography.Text>
                    },
                    {key: 'duration', label: '耗时', children: `${entry.duration} ms`},
                    {key: 'time', label: '时间', children: formatDateTime(new Date(entry.time))},
                    {key: 'view', label: '发起页签', children: entry.view || '（工作台 / 全局）'},
                    {key: 'domain', label: '功能域', children: entry.domain || '-'},
                    ...(entry.code === undefined ? [] : [{key: 'code', label: '业务码', children: String(entry.code)}]),
                ]}
            />

            {entry.error && <Alert type="error" showIcon title={entry.error}/>}

            <div>
                <Typography.Text strong>请求参数</Typography.Text>
                <pre style={{...MONO_STYLE, ...blockStyle, marginTop: 6}}>{entry.requestBody || '（无请求体）'}</pre>
            </div>

            <div>
                <Typography.Text strong>响应结果</Typography.Text>
                <pre style={{...MONO_STYLE, ...blockStyle, marginTop: 6}}>{entry.responseText || '（无响应体）'}</pre>
            </div>

            <SqlTracePanel traceId={entry.traceId}/>
        </div>
    );
};

const HttpLogPanel: React.FC<{ open: boolean; onClose: () => void }> = ({open, onClose}) => {
    const {token} = theme.useToken();
    const snapshot = useSyncExternalStore(subscribeHttpTrace, getHttpTraceSnapshot);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [keyword, setKeyword] = useState('');
    const [onlyFailed, setOnlyFailed] = useState(false);

    // 表格行：只放列表要显示的字段，避免把整条记录（含大段请求体）交给 vtable
    const rows = useMemo<Array<Record<string, unknown>>>(() => {
        const list = [...snapshot.records].reverse();
        const kw = keyword.trim().toLowerCase();
        return list
            .filter((entry) => (onlyFailed ? !entry.ok : true))
            .filter((entry) => (kw ? `${entry.method} ${entry.url} ${entry.view} ${entry.traceId}`.toLowerCase().includes(kw) : true))
            .map((entry) => ({
                id: entry.id,
                time: formatDateTime(new Date(entry.time)),
                method: entry.method,
                path: entry.url,
                status: entry.status || 0,
                duration: entry.duration,
                view: entry.view || '（全局）',
                ok: entry.ok,
            }));
    }, [snapshot.records, keyword, onlyFailed]);

    const selected = useMemo(
        () => snapshot.records.find((entry) => entry.id === selectedId) ?? null,
        [snapshot.records, selectedId],
    );

    const handleCellClick = useCallback((info: GridTableCellInfo) => {
        const id = info.record?.id;
        if (typeof id === 'number') setSelectedId(id);
    }, []);

    return (
        <Drawer
            open={open}
            onClose={onClose}
            placement="right"
            size={1180}
            title={
                <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
                    <span>请求日志</span>
                    <Switch
                        size="small"
                        checked={snapshot.enabled}
                        onChange={setHttpTraceEnabled}
                        checkedChildren="记录中"
                        unCheckedChildren="已停用"
                    />
                    <Typography.Text type="secondary" style={{fontSize: 12, fontWeight: 400}}>
                        共 {snapshot.records.length} 条（上限 500）
                    </Typography.Text>
                </div>
            }
            extra={
                <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
                    <Segmented
                        size="small"
                        value={onlyFailed ? 'failed' : 'all'}
                        onChange={(value) => setOnlyFailed(value === 'failed')}
                        options={[
                            {label: '全部', value: 'all'},
                            {label: '仅失败', value: 'failed'},
                        ]}
                    />
                    <Input.Search
                        size="small"
                        allowClear
                        placeholder="搜路径 / 页签 / TraceID"
                        style={{width: 200}}
                        value={keyword}
                        onChange={(event) => setKeyword(event.target.value)}
                    />
                    <Button
                        size="small"
                        icon={<ClearOutlined/>}
                        onClick={() => {
                            clearHttpTraces();
                            clearSqlTraceCache();
                            setSelectedId(null);
                        }}
                    >
                        清空
                    </Button>
                </div>
            }
            styles={{
                body: {padding: 0, display: 'flex', flexDirection: 'column', minHeight: 0},
            }}
        >
            <div style={{
                padding: '6px 12px',
                borderBottom: `1px solid ${token.colorBorderSecondary}`,
                fontSize: 12,
                color: token.colorTextSecondary
            }}>
                开关打开后，每个请求会带 <Typography.Text code>sqlTrace</Typography.Text>，后端据此记录
                SQL；关闭后不再新增，已有记录保留。
            </div>
            <div style={{display: 'flex', flex: 1, minHeight: 0}}>
                <div style={{
                    width: 620,
                    minWidth: 0,
                    borderRight: `1px solid ${token.colorBorderSecondary}`,
                    display: 'flex',
                    flexDirection: 'column'
                }}>
                    <div style={{flex: 1, minHeight: 0}}>
                        <GridTable
                            columns={LOG_COLUMNS}
                            records={rows}
                            rowKey="id"
                            rowNumber={false}
                            onCellClick={handleCellClick}
                            cellStyle={({record}) => (record && record.ok === false ? {textColor: '#cf1322'} : undefined)}
                        />
                    </div>
                </div>
                <div style={{flex: 1, minWidth: 0, overflow: 'auto', padding: 12}}>
                    {selected ? (
                        <TraceDetail key={selected.id} entry={selected}/>
                    ) : (
                        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="点左侧任意一条请求看详情与 SQL"/>
                    )}
                </div>
            </div>
        </Drawer>
    );
};

export default HttpLogPanel;
