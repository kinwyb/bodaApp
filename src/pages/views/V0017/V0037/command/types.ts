import type {UserAccount} from '@/api';
import type {CommandContext, CommandFactory} from '@/components/commands';
import type {UserDialogKind} from '../types';

/**
 * 用户管理命令条的业务依赖。
 *
 * `message` / `modal` / `tableRef` 由通用层提供，这里只声明本页自己的：
 * 选中行、能不能分配组织、重查、打开弹窗。
 */
export type UserCommandDeps = {
    /** 当前选中的用户（命令的 disabled 与操作目标都读它） */
    activeRow: UserAccount | null;
    /** 是否选中了一行（旧客户端 edit/del/resetPwd/roleSet 的 Enabled） */
    hasSelection: boolean;
    /** 能不能分配组织：选中行不是超级管理员工号 000000（旧客户端 orgSetBtn.Enabled） */
    canOrgSet: boolean;
    /** 重新取用户列表（刷新命令与测试用） */
    reload: () => Promise<void>;
    /** 打开弹窗：edit（record=null 是新增）/ changePassword / roleSet / orgSet */
    openDialog: (kind: UserDialogKind, record: UserAccount | null) => void;
};

export type UserCommandContext = CommandContext<UserCommandDeps>;
export type UserCommandFactory = CommandFactory<UserCommandContext>;
