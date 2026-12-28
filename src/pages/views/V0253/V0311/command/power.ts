/**
 * 旧客户端 `Views/V0253/V0311.cs` 的权限位 GUID。
 *
 * 这些 GUID 就是系统菜单里 `V0253_V0311` 下各 action 节点的 `MenuCode`
 * （编辑 = `V0253_V0311_V0313`、删除 = `V0253_V0311_V0314`、锁定解锁日期 = `V0253_V0311_V0315`、
 * 编辑缝制分组 = `V0253_V0311_V0334`），所以命令条直接挂 `menuCode` 判权
 * （`CommandBar` / `hasButton` 都按 MenuCode 走）。
 */
export const V0311_EDIT_POWER_ID = 'F5C14DA6-1510-4120-80E9-819E0016B7D5';
export const V0311_EDIT_SEW_GROUP_POWER_ID = '87B0DD69-4C54-49AF-BA0D-2ACB62E287A1';
export const V0311_DELETE_POWER_ID = '9DE0CFF9-00C0-4075-8756-5AFFFD502EDA';
export const V0311_LOCK_POWER_ID = '1319AD59-347F-4569-99C3-0EA7350FB0EE';
