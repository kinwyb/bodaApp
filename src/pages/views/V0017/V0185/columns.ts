import type {AppColumnDef} from '@/components/grid-table';

/**
 * 功能树的列目录（界面桥与页面共用这一份）。
 *
 * 屏幕上左侧是 antd `Tree`（对应旧客户端的 `TreeList`，列：发布 ViewID + 菜单 MenuName），
 * 树本身没有列定义，这份定义是给界面桥用的「这张表有哪些列」。
 *
 * 比屏幕上多几列：树靠缩进表达的从属关系摊平成行之后必须落成 `Level` / `ParentMenuCode`，
 * 右侧表单里的字段也一并列出来，模型才能在不逐个选中节点的情况下比对整棵功能树。
 */
export const MENU_COLUMNS: AppColumnDef[] = [
    {field: 'MenuName', title: '菜单', dataType: 'text', width: 210},
    // 旧客户端 treeListColumn2 的 Caption 就是「发布」，但 FieldName 是 ViewID —— 照原样
    {field: 'ViewID', title: '发布', dataType: 'int', width: 111},
    {field: 'Level', title: '层级', dataType: 'int', width: 70},
    {field: 'MenuCode', title: '功能ID', dataType: 'text', width: 180},
    {field: 'ParentMenuCode', title: '父级功能', dataType: 'text', width: 180},
    {field: 'MenuID', title: '权限菜单ID', dataType: 'int', width: 110},
    {field: 'View', title: '视图名称', dataType: 'text', width: 160},
    {field: 'Debug', title: '调试', dataType: 'boolean', width: 80},
    {field: 'Release', title: '是否已发布', dataType: 'boolean', width: 90},
    {field: 'IsAction', title: '事件', dataType: 'boolean', width: 80},
    {field: 'SortIndex', title: '排序', dataType: 'int', width: 80},
];

/** 桥取数时的默认投影列：认功能 + 看层级就够了，其余列按需用 fields 要 */
export const MENU_KEY_FIELDS = ['MenuName', 'ViewID', 'Level', 'MenuCode'];

export const MENU_COLUMN_HINTS: Record<string, string> = {
    Level: '层级：0 = 虚拟根「顶级功能」（不是真实功能），1 = 顶级功能，往下依次加一',
    ViewID: '界面上「发布」列显示的是 ViewID（旧客户端列名就写错了），不是 Release 勾选框',
    Release: '发布标志，界面上以只读勾选框显示，不能勾选；要不要发布靠编辑表单里的「发布」',
    MenuCode: '功能编码（旧客户端的「功能ID」输入框），保存后由后端生成，不能修改',
    MenuID: '关联的权限菜单 id；0 = 无权限菜单（下拉里「无」那一项）',
    View: '视图名称，界面只读且不随保存请求提交',
    IsAction: '事件：true 表示这是按钮权限节点，不出现在导航菜单里',
    SortIndex: '同级排序值，上移 / 下移会改它并重新保存',
};
