import React, {useCallback, useEffect, useRef, useState} from 'react';
import {App, Button, Input, Modal, Splitter, Tree} from 'antd';
import type {BasicDataNode} from 'antd/es/tree';
import {CheckOutlined} from '@ant-design/icons';
import {ncCustomerApi, type NCCustClassTree, type NCCustomer} from '@/api';
import {ErrorMessage} from '@/api/request';
import {type AppColumnDef, GridTable, type GridTableApi} from '@/components/grid-table';
import {usePageI18n} from '@/i18n/context';
import {toStringOrEmpty} from '@/utils';

/**
 * 客户选择弹窗（款式库查询条与详情页的「客户」放大镜）。
 *
 * 照旧站的交互：左侧客户分类树 + 右侧客户表，双击行或点「选择」回填**客户简称**。
 * 查询走 `POST /nc/customer/query`：三个条件互相独立 —— 点树节点按分类查，
 * 输入框里是纯数字按客户编码查、否则按客户名称查（旧站 `queryData` 的规则）。
 */

type CustomerTreeNode = NCCustClassTree & BasicDataNode;

const TREE_STYLE: React.CSSProperties = {
    userSelect: 'none',
    flex: 1,
    minHeight: 0,
    overflow: 'auto',
};

const CUSTOMER_COLUMNS: AppColumnDef[] = [
    {field: 'code', title: '客户编码', width: 120},
    {field: 'name', title: '客户名称', width: 300},
    {field: 'shortname', title: '客户简称', fillRemaining: true},
];

/** 补 isLeaf 并把 null 子树归一成 undefined：否则 antd 给空节点画一个点不开的箭头 */
function toTreeNode(source: NCCustClassTree): CustomerTreeNode {
    const children = source.children ?? [];
    const node: CustomerTreeNode = {
        ...source,
        children: children.length > 0 ? children.map(toTreeNode) : undefined,
    };
    if (!node.children) node.isLeaf = true;
    if (!node.pkCustclass) node.pkCustclass = '~';
    return node;
}

function expandableKeys(nodes: CustomerTreeNode[]): React.Key[] {
    const keys: React.Key[] = [];
    const walk = (list: CustomerTreeNode[]) => {
        list.forEach((node) => {
            const key = toStringOrEmpty(node.pkCustclass);
            if (!key || !node.children || node.children.length === 0) return;
            keys.push(key);
            walk(node.children);
        });
    };
    walk(nodes);
    return keys;
}

export type CustomerPickerModalProps = {
    open: boolean;
    onSelect: (customer: NCCustomer) => void;
    onCancel: () => void;
};

export const CustomerPickerModal: React.FC<CustomerPickerModalProps> = ({open, onSelect, onCancel}) => {
    const {message} = App.useApp();
    const {t} = usePageI18n();
    const tableRef = useRef<GridTableApi | null>(null);

    const [treeData, setTreeData] = useState<CustomerTreeNode[]>([]);
    const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([]);
    const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
    const [keyword, setKeyword] = useState('');
    const [rows, setRows] = useState<NCCustomer[]>([]);
    const [loading, setLoading] = useState(false);

    /** 按分类 / 关键字查客户；两者都空 = 查全部（旧站也是这个口径） */
    const loadCustomers = useCallback(async (pkCustclass: string, text: string) => {
        setLoading(true);
        try {
            const trimmed = text.trim();
            const result = await ncCustomerApi.query({
                pkCustclass,
                custCode: trimmed && /^\d+$/.test(trimmed) ? trimmed : '',
                custName: trimmed && !/^\d+$/.test(trimmed) ? trimmed : '',
            });
            setRows(result.data ?? []);
        } catch (error) {
            setRows([]);
            void message.error(ErrorMessage(error, t('客户查询失败')));
        } finally {
            setLoading(false);
        }
    }, [message, t]);

    const loadTree = useCallback(async () => {
        try {
            const result = await ncCustomerApi.classTree();
            const nodes = (result.data ?? []).map(toTreeNode);
            setTreeData(nodes);
            setExpandedKeys(expandableKeys(nodes));
        } catch (error) {
            void message.error(ErrorMessage(error, t('客户分类加载失败')));
        }
    }, [message, t]);

    /** 只在打开时加载：弹窗组件常驻，挂载就请求会白跑一次 */
    useEffect(() => {
        if (!open) return;
        setSelectedKeys([]);
        setKeyword('');
        void loadTree();
        void loadCustomers('', '');
    }, [loadCustomers, loadTree, open]);

    const handleNodeClick = useCallback((node: CustomerTreeNode) => {
        const pk = toStringOrEmpty(node.pkCustclass);
        setSelectedKeys([pk]);
        setKeyword('');
        void loadCustomers(pk, '');
    }, [loadCustomers]);

    const activeCustomer = useCallback((): NCCustomer | null => {
        const activeRow = tableRef.current?.getActiveRow();
        if (!activeRow || activeRow.isSummaryRow || activeRow.isGroupRow) return null;
        return rows.find((row) => toStringOrEmpty(row.pk_customer) === String(activeRow.rowKey)) ?? null;
    }, [rows]);

    const confirm = useCallback(() => {
        const customer = activeCustomer();
        if (!customer) {
            void message.warning(t('请选择一个客户'));
            return;
        }
        onSelect(customer);
    }, [activeCustomer, message, onSelect, t]);

    return (
        <Modal
            open={open}
            title={t('客户列表信息')}
            width={860}
            destroyOnHidden
            mask={{closable: false}}
            footer={null}
            onCancel={onCancel}
            styles={{body: {height: 480, display: 'flex', flexDirection: 'column'}}}
        >
            <Splitter style={{flex: 1, minHeight: 0, height: 'auto', borderRadius: 10, overflow: 'hidden'}}>
                <Splitter.Panel defaultSize="30%" min="24%" max="46%" className="splitter-pane-body">
                    <Tree
                        showLine
                        fieldNames={{title: 'name', key: 'pkCustclass'}}
                        expandedKeys={expandedKeys}
                        onExpand={(keys) => setExpandedKeys([...keys])}
                        treeData={treeData}
                        style={TREE_STYLE}
                        selectedKeys={selectedKeys}
                        onSelect={(_, info) => handleNodeClick(info.node as CustomerTreeNode)}
                    />
                </Splitter.Panel>
                <Splitter.Panel className="splitter-pane-body">
                    <div className="quick-select-toolbar" style={{margin: '10px'}}>
                        <span className="quick-select-label">{t('搜索')}</span>
                        <Input.Search
                            allowClear
                            value={keyword}
                            placeholder={t('客户编码 / 名称')}
                            style={{width: 240}}
                            onChange={(event) => setKeyword(event.target.value)}
                            onSearch={(value) => {
                                setSelectedKeys([]);
                                void loadCustomers('', value);
                            }}
                        />
                        <Button type="primary" icon={<CheckOutlined/>} onClick={confirm}>
                            {t('选择')}
                        </Button>
                    </div>
                    <div className="grid-table-host quick-select-table">
                        <GridTable
                            ref={tableRef}
                            columns={CUSTOMER_COLUMNS}
                            records={rows as unknown as Array<Record<string, unknown>>}
                            rowKey="pk_customer"
                            highlightMode="row"
                            autoFillWidth
                            loading={loading}
                            emptyTip={t('暂无客户')}
                            onCellDblClick={() => {
                                const customer = activeCustomer();
                                if (customer) onSelect(customer);
                            }}
                        />
                    </div>
                </Splitter.Panel>
            </Splitter>
        </Modal>
    );
};
