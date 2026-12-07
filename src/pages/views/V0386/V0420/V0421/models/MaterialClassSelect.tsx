import React, {useEffect, useMemo, useState} from 'react';
import {Input, TreeSelect} from 'antd';
import type {MaterialClassTree} from '@/api';
import {toStringOrEmpty} from '@/utils';
import type {MaterialClassValue} from '../types';

type Props = {
    /** 受控值，直接放进 Form.Item 即可 */
    value?: MaterialClassValue | null;
    onChange?: (next: MaterialClassValue | null) => void;
    /** 物料分类树（由页面用 useMaterialClassTree 取回来，两个字段共用一份） */
    tree: MaterialClassTree[];
    loading?: boolean;
    disabled?: boolean;
    placeholder?: string;
};

type TreeNode = {
    title: string;
    value: string;
    key: string;
    disabled?: boolean;
    children?: TreeNode[];
};

/**
 * 树节点铺成 TreeSelect 的 treeData。
 *
 * **码值为空的分类置灰**：Part 上存的是分类编码（`BPMaterialClass`），只有名称的节点选下去
 * 也保存不了，与其让用户选了没效果，不如直接不可选（层级照样显示，不影响往下找子类）。
 */
function toTreeData(nodes: MaterialClassTree[]): TreeNode[] {
    return nodes.map((node) => {
        const code = toStringOrEmpty(node.Code).trim();
        const name = toStringOrEmpty(node.Name).trim();
        const id = toStringOrEmpty(node.ID).trim();
        const children = toTreeData(node.Children ?? []);
        return {
            title: name || code || id,
            value: code || `__no_code__${id}`,
            key: id || code,
            disabled: !code,
            children: children.length > 0 ? children : undefined,
        };
    });
}

/** 按名称或编码做本地过滤（分类树一般不大，够用） */
function filterNode(input: string, node: {title?: React.ReactNode; value?: string | number}): boolean {
    const keyword = input.trim().toLowerCase();
    if (!keyword) return true;
    const title = typeof node.title === 'string' ? node.title.toLowerCase() : '';
    const value = String(node.value ?? '').toLowerCase();
    return title.includes(keyword) || value.includes(keyword);
}

/**
 * 物料分类选择器（白坯 / 毛坯共用）。
 *
 * 部件档案旧站这两个字段是自由文本框，只能存名称、存不进分类编码；
 * 这里改成从物料分类树里选，选中即有编码 + 名称（见 `MaterialClassValue`）。
 * 可搜索（名称或编码）、可清空；弹窗里的表现与普通下拉一致。
 *
 * **树取不回来时退回手输**：接口失败 / 分类一棵都没维护时，选择器是空下拉，
 * 会让分类字段彻底填不了。这种情况渲染成普通输入框（只存名称，编码留空），
 * 至少不挡住用户保存 —— 弹窗那边已经弹过错误提示，用户知道分类没加载上。
 */
export const MaterialClassSelect: React.FC<Props> = ({
    value,
    onChange,
    tree,
    loading = false,
    disabled,
    placeholder = '选择物料分类',
}) => {
    const treeData = useMemo(() => toTreeData(tree), [tree]);
    /**
     * 展开状态**受控**：`treeDefaultExpandAll` 只在首帧算一次，那时树还是空的（异步取回来），
     * 写了等于没写。数据到达后把第一层节点的 key 填进来，下拉打开就能看到一级分类。
     */
    const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
    useEffect(() => {
        setExpandedKeys(treeData.map((node) => node.key));
    }, [treeData]);

    // 没在加载、树又是空的：选择器没有可选项，退回手输（旧站的行为）
    if (!loading && tree.length === 0) {
        return (
            <Input
                value={value?.label ?? ''}
                disabled={disabled}
                placeholder={placeholder}
                maxLength={50}
                onChange={(event) => {
                    const text = event.target.value;
                    onChange?.(text.trim() ? {value: '', label: text} : null);
                }}
            />
        );
    }

    return (
        <TreeSelect
            style={{width: '100%'}}
            value={value ?? undefined}
            onChange={(next) => {
                if (!next) {
                    onChange?.(null);
                    return;
                }
                const label = typeof next.label === 'string' ? next.label : '';
                onChange?.({value: String(next.value ?? ''), label});
            }}
            treeData={treeData}
            // value/label 成对传：编辑一条已有部件时，即使这棵树里暂时没有该分类，
            // 也要把名称显示出来（否则输入框是空的，用户以为分类丢了）
            labelInValue
            allowClear
            showSearch
            treeNodeFilterProp="title"
            filterTreeNode={(input, node) => filterNode(input, node as {title?: React.ReactNode; value?: string | number})}
            treeExpandedKeys={expandedKeys}
            onTreeExpand={(keys) => setExpandedKeys(keys.map((key) => String(key)))}
            loading={loading}
            disabled={disabled}
            placeholder={placeholder}
        />
    );
};
