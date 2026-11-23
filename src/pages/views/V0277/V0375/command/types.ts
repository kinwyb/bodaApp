import type {CommandContext, CommandFactory} from '@/components/commands';

/**
 * 工艺包 BOM 矩阵保存菜单权限编码。
 *
 * 与 V0354 是同一个 GUID（C# V0375.savePowerID 与 V0354 完全一致）：
 * 编辑 / 发布两个按钮都归它管。沿用 V0354 的 menuCode 写法（后台菜单 action
 * 的 MenuCode 就是这个 GUID），不另按中文名查。
 */
export const PROCESS_PACK_BOM_SAVE_MENU_CODE = '63C31683-31D1-403F-83EC-C929B48F17E8';

/**
 * 本页命令的业务依赖。
 *
 * 命令作用的对象是**当前物料转出来的那份 BOM 矩阵**（focusedBom），不是主表选中行：
 * 选工艺包 → 选物料 → convertBom 落地之后才有矩阵，编辑 / 发布都对着它。
 */
export interface ProcessPackBomCommandDeps {
    /** 矩阵加载出来了没有（编辑按钮的 disabled） */
    hasMatrix: boolean;
    /** 矩阵落库了没有（发布按钮的 disabled：BomMatrixID 非空，与 C# buildBtn 一致） */
    canPublish: boolean;
    /** 打开编辑弹窗（页面把当前 focusedBom 传进去） */
    openEdit: () => void;
    /** 打开发布弹窗（页面按当前矩阵主键取规则） */
    openPush: () => void;
}

/** 本页命令上下文 = 框架能力（message / modal / tableRef）+ 本页业务依赖 */
export type ProcessPackBomCommandContext = CommandContext<ProcessPackBomCommandDeps>;

/** 本页命令工厂：接 context 返回一个命令项 */
export type ProcessPackBomCommandFactory = CommandFactory<ProcessPackBomCommandContext>;
