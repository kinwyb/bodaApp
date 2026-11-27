import type {DesktopMenu} from '@/api/modules/power';
import type {CommandBaseContext, CommandFactory} from '@/components/commands';

/** 保存 / 删除 / 移动的结果：界面用它弹提示，界面桥用它决定回执成败 */
export type MenuActionResult = {ok: boolean; message: string};

/** 本页命令的业务依赖 */
export interface MenuCommandDeps {
    /** 树上当前选中的节点；选中虚拟根时是 rootMenu(...)，不是真实功能 */
    activeNode: DesktopMenu | null;
    isRootSelected: boolean;
    /** 旧客户端 addBtn / editBtn / saveBtn / delBtn / preBtn / nextBtn 的 Enabled 组合 */
    canAdd: boolean;
    canEdit: boolean;
    canSave: boolean;
    canDelete: boolean;
    canMoveUp: boolean;
    canMoveDown: boolean;
    /** 进入新增态：把当前节点作为父级，表单清空等填写 */
    startAdd: () => void;
    /** 进入编辑态：表单带出当前节点的值，允许改 */
    startEdit: () => void;
    /** 保存右侧表单（新增与修改同一个接口） */
    save: () => Promise<MenuActionResult>;
    /** 删除当前选中的功能（命令里弹确认框，页面负责真正发请求） */
    remove: () => Promise<MenuActionResult>;
    /** 上移 / 下移：改 SortIndex 并保存，成功后本地挪树节点 */
    move: (direction: 'up' | 'down') => Promise<MenuActionResult>;
    /** 重新取功能树 */
    reload: () => Promise<void>;
}

/**
 * 本页命令上下文。
 * 左侧是功能树、右侧是表单，整页没有 GridTable，所以不继承 `tableRef`。
 */
export type MenuCommandContext = Omit<CommandBaseContext, 'tableRef'> & MenuCommandDeps;

export type MenuCommandFactory = CommandFactory<MenuCommandContext>;
