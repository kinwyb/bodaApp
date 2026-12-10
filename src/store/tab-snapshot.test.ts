import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {
    MAX_SNAPSHOT_TABS,
    TAB_SNAPSHOT_VERSION,
    clearTabSnapshot,
    readTabSnapshot,
    tabSnapshotStorageKey,
    writeTabSnapshot,
} from './tab-snapshot.ts';
import type {TabSnapshotMeta, TabSnapshotStorage} from './tab-snapshot.ts';

class MemoryStorage implements TabSnapshotStorage {
    values = new Map<string, string>();

    getItem(key: string): string | null {
        return this.values.get(key) ?? null;
    }

    setItem(key: string, value: string): void {
        this.values.set(key, value);
    }

    removeItem(key: string): void {
        this.values.delete(key);
    }
}

function tab(overrides: Partial<TabSnapshotMeta> = {}): TabSnapshotMeta {
    return {
        key: 'V0017_V0185',
        view: 'V0017_V0185',
        label: '部门设定',
        trail: [
            {view: 'V0017', name: '基础资料'},
            {view: 'V0017_V0185', name: '部门设定'},
        ],
        ...overrides,
    };
}

describe('tab snapshot', () => {
    it('按用户保存并恢复页签集合、激活项与参数', () => {
        const storage = new MemoryStorage();
        const tabs = [
            tab({params: {keyword: 'A'}}),
            tab({
                key: 'V0189_V0279_V0281::AFS-225',
                view: 'V0189_V0279_V0281',
                label: '预订单变更明细',
                customTitle: '预订单变更明细 · AFS-225',
                trail: [
                    {view: 'V0189', name: '销售管理'},
                    {view: 'V0189_V0279_V0281', name: '预订单变更明细'},
                ],
                params: {orderCode: 'AFS-225'},
            }),
        ];

        assert.equal(
            writeTabSnapshot(storage, 'user-1', {
                orgId: 'org-1',
                activeKey: 'V0189_V0279_V0281::AFS-225',
                tabs,
            }),
            true,
        );

        const snapshot = readTabSnapshot(storage, 'user-1');
        assert.equal(snapshot?.version, TAB_SNAPSHOT_VERSION);
        assert.equal(snapshot?.orgId, 'org-1');
        assert.equal(snapshot?.activeKey, 'V0189_V0279_V0281::AFS-225');
        assert.deepEqual(snapshot?.tabs, tabs);

        // 不同用户不能读到同一份快照
        assert.equal(readTabSnapshot(storage, 'user-2'), null);
    });

    it('版本不匹配、JSON 损坏或没有存储时安静返回 null', () => {
        const storage = new MemoryStorage();
        storage.setItem(
            tabSnapshotStorageKey('user-1'),
            JSON.stringify({version: 999, tabs: [tab()]}),
        );
        assert.equal(readTabSnapshot(storage, 'user-1'), null);

        storage.setItem(tabSnapshotStorageKey('user-2'), '{');
        assert.equal(readTabSnapshot(storage, 'user-2'), null);

        assert.equal(readTabSnapshot(storage, 'user-3'), null);
        assert.equal(readTabSnapshot(null, 'user-4'), null);
        assert.equal(readTabSnapshot(storage, ''), null);
    });

    it('丢弃 key 不匹配、trail 非法或 params 不可序列化的页签', () => {
        const storage = new MemoryStorage();
        const cyclic: Record<string, unknown> = {};
        cyclic.self = cyclic;
        const tabs = [
            tab(),
            tab({key: 'V0002', view: 'V0001', label: 'key 与 view 不匹配'}),
            tab({key: 'V0003', view: 'V0003', label: 'trail 非法', trail: undefined as never}),
            tab({key: 'V0004', view: 'V0004', label: '含函数', params: {fn: () => 1}}),
            tab({key: 'V0005', view: 'V0005', label: '循环引用', params: cyclic}),
        ] as TabSnapshotMeta[];

        assert.equal(
            writeTabSnapshot(storage, 'user-1', {activeKey: 'V0005', tabs}),
            true,
        );

        const snapshot = readTabSnapshot(storage, 'user-1');
        assert.deepEqual(snapshot?.tabs.map((item) => item.key), ['V0017_V0185']);
    });

    it('同一 key 只保留一次', () => {
        const storage = new MemoryStorage();
        writeTabSnapshot(storage, 'user-1', {
            tabs: [tab(), tab({customTitle: '后出现的标题'})],
        });

        const snapshot = readTabSnapshot(storage, 'user-1');
        assert.equal(snapshot?.tabs.length, 1);
        assert.equal(snapshot?.tabs[0]?.customTitle, undefined);
    });

    it('页签过多时保留靠前的，并优先保留激活页', () => {
        const storage = new MemoryStorage();
        const tabs = Array.from({length: MAX_SNAPSHOT_TABS + 5}, (_, index) => {
            const view = `V${index}`;
            return tab({
                key: view,
                view,
                label: `菜单${index}`,
                trail: [{view, name: `菜单${index}`}],
            });
        });
        const activeKey = tabs[tabs.length - 1]?.key ?? '';

        writeTabSnapshot(storage, 'user-1', {activeKey, tabs});

        const snapshot = readTabSnapshot(storage, 'user-1');
        assert.equal(snapshot?.tabs.length, MAX_SNAPSHOT_TABS);
        assert.ok(snapshot?.tabs.some((item) => item.key === activeKey));
    });

    it('内置页签不写快照；激活项仍保留，由 MainLayout 重新补固定页签', () => {
        const storage = new MemoryStorage();
        const systemTab = tab({key: 'files', view: '', label: '文件浏览', trail: []});

        writeTabSnapshot(storage, 'user-1', {activeKey: 'files', tabs: [systemTab]});

        const snapshot = readTabSnapshot(storage, 'user-1');
        assert.equal(snapshot?.activeKey, 'files');
        assert.deepEqual(snapshot?.tabs, []);
    });

    it('清理快照后读不到', () => {
        const storage = new MemoryStorage();
        writeTabSnapshot(storage, 'user-1', {tabs: [tab()]});
        clearTabSnapshot(storage, 'user-1');
        assert.equal(readTabSnapshot(storage, 'user-1'), null);
    });
});
