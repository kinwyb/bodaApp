import type {AppColumnDef} from '@/components/grid-table';

/**
 * 用户列表的列目录（页面与界面桥共用这一份）。
 *
 * 逐列对应旧客户端 `Views/V0017/V0037.Designer.cs` 的 `dataView1`（VisibleIndex 0..9）：
 * 用户账户 → 用户姓名 → 密码修改时间 → 所属部门编码 → 所属部门 → 最后登入时间 →
 * 密码允许错误次数 → 禁止登入 → 密码最小长度 → 登入后修改密码。
 *
 * `PasswordChagneTime` 的拼写就是后端字段名（Chagne 不是 Change），改它就会取不到值。
 * 旧客户端 `ShowAutoFilterRow = true`：常用的账户 / 姓名 / 部门 / 两个勾选列配 `filterType`，
 * 让 FilterTable 的筛选面板有对应条件。
 */
export const USER_COLUMNS: AppColumnDef[] = [
    {field: 'UserNo', title: '用户账户', width: 86, filterType: 'text'},
    {field: 'Username', title: '用户姓名', width: 84, filterType: 'text'},
    {field: 'PasswordChagneTime', title: '密码修改时间', width: 136, dataType: 'datetime'},
    {field: 'DepartmentNo', title: '所属部门编码', width: 98, filterType: 'text'},
    {field: 'Department', title: '所属部门', width: 123, filterType: 'text'},
    {field: 'LastLoginTime', title: '最后登入时间', width: 149, dataType: 'datetime'},
    {field: 'PasswordAllErrCount', title: '密码允许错误次数', width: 105, dataType: 'int'},
    {field: 'StopSign', title: '禁止登入', width: 90, dataType: 'boolean', filterType: 'boolean'},
    {field: 'PasswordMinLen', title: '密码最小长度', width: 97, dataType: 'int'},
    {
        field: 'AfterLoginChangePassword',
        title: '登入后修改密码',
        width: 115,
        dataType: 'boolean',
        filterType: 'boolean',
    },
];

/** 界面桥默认投影列：认人 + 看部门 + 看两个勾选位就够，其余列按需用 fields 要 */
export const USER_KEY_FIELDS = [
    'UserNo',
    'Username',
    'Department',
    'StopSign',
    'AfterLoginChangePassword',
];

export const USER_COLUMN_HINTS: Record<string, string> = {
    UserNo: '用户账户（登录账号）；工号 000000 是超级管理员，不能分配组织',
    Username: '用户姓名',
    PasswordChagneTime: '密码最后一次修改时间（字段名拼写就是 Chagne）',
    DepartmentNo: '所属部门编码',
    Department: '所属部门名称',
    LastLoginTime: '最后登入时间',
    PasswordAllErrCount: '密码允许连续错误次数',
    StopSign: '禁止登入：true = 该账户被禁止登录',
    PasswordMinLen: '密码最小长度',
    AfterLoginChangePassword: '登入后修改密码：true = 下次登入会被要求改密码',
};
