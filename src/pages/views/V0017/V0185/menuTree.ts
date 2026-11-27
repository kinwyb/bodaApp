import type {TreeDataNode} from 'antd';
import type {DesktopMenu} from '@/api/modules/power';
import type {
    GridTableDisplayInfo,
    GridTableRowInfo,
    GridTableSelectedRowChangeInfo,
    GridTableSelection,
} from '@/components/grid-table';
import type {TableReadApi} from '@/pages/agent/ui-bridge';
import {toNumberOrZero, toStringOrEmpty} from '@/utils';

/**
 * 功能树的纯数据层：虚拟根、antd Tree 节点、界面桥的摊平行与读表适配器。
 *
 * 旧客户端 `V0185.cs` 的 `menuTree` 是一棵 `TreeList`（发布 + 菜单两列，ReadOnly，
 * CheckBoxFieldName = Release 且禁止勾选），`parentTreeList` 是「父级功能」下拉的数据源。
 * 两者用的是同一份 `desktopMenu` 返回，所以这里只做一棵树的数据转换。
 */

/** 虚拟根「顶级功能」的 key：它没有 MenuCode，不能保存 / 删除 / 移动 */
export const ROOT_KEY = '__top_functions__';
export const ROOT_NAME = '顶级功能';

/** 摊平后的一行（界面桥读的就是它），字段名与 DesktopMenu 一致，Level 是界面派生列 */
export type MenuRow = {
    MenuCode: string;
    ParentMenuCode: string;
    MenuID: number;
    View: string;
    ViewID: number;
    MenuName: string;
    Debug: boolean;
    Release: boolean;
    IsAction: boolean;
    SortIndex: number;
    Level: number;
};

/** antd Tree 的节点：把原始菜单挂在节点上，titleRender 与选中回调都从它取值 */
export type MenuTreeNode = TreeDataNode & {
    menu: DesktopMenu;
};

/** 虚拟根（每次现造，不缓存，免得 Children 指向旧数组） */
export function rootMenu(menus: DesktopMenu[]): DesktopMenu {
    return {
        MenuCode: '',
        ParentMenuCode: '',
        MenuID: 0,
        View: '',
        ViewID: 0,
        MenuName: ROOT_NAME,
        Debug: false,
        Release: false,
        IsAction: false,
        SortIndex: 0,
        Children: menus,
        UseOrgs: '',
    };
}

/** 真实菜单的稳定 key：MenuCode（旧客户端 parentTreeList.KeyFieldName 也是它） */
export function menuKey(node: DesktopMenu): string {
    return toStringOrEmpty(node.MenuCode).trim();
}

/** 按 key 找原始节点；虚拟根用 ROOT_KEY */
export function findMenu(menus: DesktopMenu[], key: string): DesktopMenu | null {
    if (key === ROOT_KEY) return rootMenu(menus);
    const walk = (nodes: DesktopMenu[]): DesktopMenu | null => {
        for (const node of nodes) {
            if (menuKey(node) === key) return node;
            const hit = walk(node.Children ?? []);
            if (hit) return hit;
        }
        return null;
    };
    return walk(menus);
}

/**
 * 摊平整棵树（先序：父在前、子紧随其后，含虚拟根）。
 * 折叠只是视觉状态，摊平的行不受展开态影响 —— 模型读到的行数才稳定。
 */
export function flattenMenus(menus: DesktopMenu[]): MenuRow[] {
    const rows: MenuRow[] = [];
    const walk = (node: DesktopMenu, level: number, isRoot: boolean) => {
        rows.push({
            MenuCode: isRoot ? ROOT_KEY : menuKey(node),
            ParentMenuCode: toStringOrEmpty(node.ParentMenuCode),
            MenuID: toNumberOrZero(node.MenuID),
            View: toStringOrEmpty(node.View),
            ViewID: toNumberOrZero(node.ViewID),
            MenuName: toStringOrEmpty(node.MenuName),
            Debug: node.Debug === true,
            Release: node.Release === true,
            IsAction: node.IsAction === true,
            SortIndex: toNumberOrZero(node.SortIndex),
            Level: level,
        });
        (node.Children ?? []).forEach((child) => walk(child, level + 1, false));
    };
    walk(rootMenu(menus), 0, true);
    return rows;
}

/** 从根到该节点的祖先 key（含自身）：选中深层节点时把这条路径展开 */
export function ancestorKeys(menus: DesktopMenu[], key: string): string[] {
    const path: string[] = [];
    const walk = (nodes: DesktopMenu[], trail: string[]): boolean => {
        for (const node of nodes) {
            const next = [...trail, menuKey(node)];
            if (menuKey(node) === key) {
                path.push(...next);
                return true;
            }
            if (walk(node.Children ?? [], next)) return true;
        }
        return false;
    };
    walk(menus, [ROOT_KEY]);
    return path;
}

/** desktopMenu → antd Tree 的 treeData（虚拟根 + 接口返回的层级） */
export function buildTreeData(menus: DesktopMenu[]): MenuTreeNode[] {
    const convert = (node: DesktopMenu): MenuTreeNode => {
        const children = (node.Children ?? []).map(convert);
        return {
            key: menuKey(node),
            title: toStringOrEmpty(node.MenuName),
            menu: node,
            children: children.length > 0 ? children : undefined,
            isLeaf: children.length === 0,
        };
    };
    const root = convert(rootMenu(menus));
    return [{...root, key: ROOT_KEY}];
}

/** 父级功能下拉的 treeData（复用同一棵树，fieldNames 在页面上按 MenuCode / MenuName 指定） */
export function buildParentTreeData(menus: DesktopMenu[]): MenuTreeNode[] {
    return buildTreeData(menus);
}

/** 定位节点所在的**同级数组**与下标；虚拟根不在其中（它没有可移动的同级） */
function locate(nodes: DesktopMenu[], key: string): {list: DesktopMenu[]; index: number} | null {
    const index = nodes.findIndex((node) => menuKey(node) === key);
    if (index >= 0) return {list: nodes, index};
    for (const node of nodes) {
        const hit = locate(node.Children ?? [], key);
        if (hit) return hit;
    }
    return null;
}

/** 同级的上 / 下一个节点，对应旧客户端 `FocusedNode.PrevNode` / `NextNode` */
export function siblingsOf(menus: DesktopMenu[], key: string): {prev: DesktopMenu | null; next: DesktopMenu | null} {
    const hit = locate(menus, key);
    if (!hit) return {prev: null, next: null};
    return {
        prev: hit.list[hit.index - 1] ?? null,
        next: hit.list[hit.index + 1] ?? null,
    };
}

/** 递归复制整棵树：上移/下移/删除只改这一份，不动接口返回的原始数据 */
function cloneMenus(nodes: DesktopMenu[]): DesktopMenu[] {
    return nodes.map((node) => ({
        ...node,
        Children: node.Children ? cloneMenus(node.Children) : null,
    }));
}

/**
 * 上移：把节点挪到同级前一个位置（旧客户端 `menuTree.SetNodeIndex(focused, prevIndex)`）。
 * 返回新数组，不改接口返回的原始数据。
 */
export function moveUp(menus: DesktopMenu[], key: string): DesktopMenu[] {
    const next = cloneMenus(menus);
    const hit = locate(next, key);
    if (!hit || hit.index === 0) return menus;
    const [node] = hit.list.splice(hit.index, 1);
    hit.list.splice(hit.index - 1, 0, node);
    return next;
}

/** 下移：把节点挪到同级后一个位置（旧客户端 `SetNodeIndex(focused, nextIndex)`） */
export function moveDown(menus: DesktopMenu[], key: string): DesktopMenu[] {
    const next = cloneMenus(menus);
    const hit = locate(next, key);
    if (!hit || hit.index >= hit.list.length - 1) return menus;
    const [node] = hit.list.splice(hit.index, 1);
    hit.list.splice(hit.index + 1, 0, node);
    return next;
}

/** 删除节点（旧客户端 `menuTree.DeleteNode(focused)`），返回新数组 */
export function removeMenu(menus: DesktopMenu[], key: string): DesktopMenu[] {
    const next = cloneMenus(menus);
    const hit = locate(next, key);
    if (!hit) return menus;
    hit.list.splice(hit.index, 1);
    return next;
}

/** 桥要读的页面状态：摊平行、当前选中、以及「怎么选中」 */
export type MenuTreeTableState = {
    rows: MenuRow[];
    activeKey: string | null;
    select: (keys: string[]) => number;
};

const NO_ACTIVE_ROW: GridTableSelectedRowChangeInfo = {
    record: undefined,
    row: -1,
    rowIndex: -1,
    rowKey: '',
    isSummaryRow: false,
    isGroupRow: false,
};

/**
 * 把功能树包成界面桥认识的「表」。
 * 树没有排序 / 统计 / 筛选面板，对应能力一律给空；页面不写一行筛选代码。
 */
export function createMenuTreeTable(read: () => MenuTreeTableState): TableReadApi {
    const rowAt = (index: number): MenuRow | undefined => read().rows[index];

    const infoOf = (row: MenuRow, index: number): GridTableRowInfo => ({
        rowIndex: index,
        rowKey: row.MenuCode,
        record: row,
        isSummaryRow: false,
        isGroupRow: false,
    });

    const activeIndex = (): number => {
        const {rows, activeKey} = read();
        if (!activeKey) return -1;
        return rows.findIndex((row) => row.MenuCode === activeKey);
    };

    return {
        getDisplayInfo: (): GridTableDisplayInfo => ({
            rowCount: read().rows.length,
            sorts: [],
            grouped: false,
        }),
        getRowByIndex: (index: number) => {
            const row = rowAt(index);
            return row ? infoOf(row, index) : undefined;
        },
        getRowByKey: (key: string) => {
            const index = read().rows.findIndex((row) => row.MenuCode === key);
            const row = rowAt(index);
            return index >= 0 && row ? infoOf(row, index) : undefined;
        },
        getActiveRow: () => {
            const index = activeIndex();
            const row = rowAt(index);
            if (index < 0 || !row) return NO_ACTIVE_ROW;
            return {...infoOf(row, index), row: index};
        },
        getSelection: (): GridTableSelection => {
            const index = activeIndex();
            const row = rowAt(index);
            // 树是单选：选中态最多一行，没有单元格级选中
            return {rows: index >= 0 && row ? [row] : [], cells: [], activeCell: null};
        },
        selectRowsByKeys: (keys: string[]) => read().select(keys),
    };
}
