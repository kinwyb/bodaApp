import React, {useEffect, useMemo, useState} from 'react';
import {App, Input, Modal, Tree} from 'antd';
import type {BasicDataNode} from 'antd/es/tree';
import {materialClassApi, type MaterialClassTree} from '@/api';
import {ErrorMessage} from '@/api/request';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';

/**
 * 款式分类选择（详情页「款式分类」放大镜）。
 *
 * 数据是物料分类树 `/plm/base/materialclass/tree` —— 旧站这个弹窗标题叫「款式分类」，
 * 但取的是同一棵树（节点 `ID` / `Name`），保存到 Style 上的 `MaterialClass` / `MaterialClassName`。
 * 树顶有过滤框，按名称保留匹配节点及其祖先。
 */

type StyleClassNode = BasicDataNode & {
    ID?: string | null;
    Code?: string | null;
    Name?: string | null;
    children?: StyleClassNode[];
};

function toTreeNode(source: MaterialClassTree): StyleClassNode {
    const children = source.Children ?? [];
    const node: StyleClassNode = {
        ID: source.ID,
        Code: source.Code,
        Name: source.Name,
        children: children.length > 0 ? children.map(toTreeNode) : undefined,
    };
    if (!node.children) node.isLeaf = true;
    return node;
}

/** 按关键字裁剪树：命中节点保留，祖先也保留（否则命中项藏在折叠的分支里看不见） */
function filterTree(nodes: StyleClassNode[], keyword: string): StyleClassNode[] {
    const text = keyword.trim().toLowerCase();
    if (!text) return nodes;
    const walk = (list: StyleClassNode[]): StyleClassNode[] => list.flatMap((node) => {
        const children = node.children ? walk(node.children) : [];
        const hit = toStringOrEmpty(node.Name).toLowerCase().includes(text)
            || toStringOrEmpty(node.Code).toLowerCase().includes(text);
        if (!hit && children.length === 0) return [];
        return [{...node, children: children.length > 0 ? children : undefined}];
    });
    return walk(nodes);
}

function collectKeys(nodes: StyleClassNode[]): React.Key[] {
    const keys: React.Key[] = [];
    const walk = (list: StyleClassNode[]) => {
        list.forEach((node) => {
            const key = toStringOrEmpty(node.ID);
            if (!key) return;
            if (node.children && node.children.length > 0) {
                keys.push(key);
                walk(node.children);
            }
        });
    };
    walk(nodes);
    return keys;
}

export type StyleClassPickerModalProps = {
    open: boolean;
    onSelect: (node: MaterialClassTree) => void;
    onCancel: () => void;
};

export const StyleClassPickerModal: React.FC<StyleClassPickerModalProps> = ({open, onSelect, onCancel}) => {
    const {message} = App.useApp();
    const {t} = usePageI18n();
    const [treeData, setTreeData] = useState<StyleClassNode[]>([]);
    const [keyword, setKeyword] = useState('');

    useEffect(() => {
        if (!open) return;
        let alive = true;
        void (async () => {
            try {
                const result = await materialClassApi.tree();
                if (!alive) return;
                setTreeData((result.data ?? []).map(toTreeNode));
            } catch (error) {
                if (!alive) return;
                void message.error(ErrorMessage(error, t('款式分类加载失败')));
            } finally {
                // 加载态不影响树的展示：树自己会在数据到达后出现
            }
        })();
        return () => {
            alive = false;
        };
    }, [message, open, t]);

    const displayTree = useMemo(() => filterTree(treeData, keyword), [keyword, treeData]);
    /** 过滤后自动展开能展开的节点（否则用户只看到几个折叠的根） */
    const expandedKeys = useMemo(() => collectKeys(displayTree), [displayTree]);

    return (
        <Modal
            open={open}
            title={t('款式分类')}
            width={420}
            destroyOnHidden
            mask={{closable: false}}
            footer={null}
            onCancel={onCancel}
            styles={{body: {height: 460, display: 'flex', flexDirection: 'column', gap: 8}}}
        >
            <Input
                allowClear
                placeholder={t('输入关键字进行过滤')}
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
            />
            <div style={{flex: 1, minHeight: 0, overflow: 'auto', border: '1px solid rgba(0,0,0,0.06)', borderRadius: 8, padding: 4}}>
                <Tree
                    showLine
                    blockNode
                    fieldNames={{title: 'Name', key: 'ID'}}
                    treeData={displayTree}
                    expandedKeys={expandedKeys}
                    selectedKeys={[]}
                    onSelect={(_, info) => onSelect(info.node as unknown as MaterialClassTree)}
                    style={{userSelect: 'none'}}
                />
            </div>
        </Modal>
    );
};
