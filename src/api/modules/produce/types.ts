/**
 * 打样单（PLM 打样管理 > 打样单）业务类型。
 *
 * 字段名与后端 `/produce/dy/**` 的响应一一对应：列表行来自 `/order/list`，
 * 详情来自 `/order/info`。两者是同一张表的不同投影，共用 `DyOrderRow` 的公共段。
 *
 * ⚠️ 这批接口目前**没有 zod schema**：静态逆向只能确认字段名，确认不了类型
 * （后端可能把数量和布尔位返回成字符串/0-1）。等拿到可登录账号实测一次响应后，
 * 再按实测结果补 `src/api/schemas/produce/`，不要凭字段名猜 schema ——
 * 猜错会让 `fetchParsed` 直接抛「响应格式不符合约定」，整页不可用。
 */

import type {DyOrderColorSize, DyOrderSewItem} from "@/api/schemas/plm/dyOrder.ts";

/** 列表查询条件（字段名就是后端入参名） */
export type DyOrderQuery = {
    StartDate?: string;
    EndDate?: string;
    /** 打样单号 */
    StyleCode?: string;
    /** 业务员 */
    Ywy?: string;
    /** 打样师（姓名，不是工号） */
    DyUser?: string;
    /** TD 工号 */
    TD?: string;
    SimpleTypeID?: string;
    OrderCode?: string;
    /** 0=全部，1=未审核 */
    AuditStatus?: number;
};

/** 新增 / 编辑 / 复制的提交体 */
export type DyOrderSavePayload = {
    DyOrderID?: string;
    StyleCode?: string;
    ProductName?: string;
    SimpleTypeID?: string;
    EndDate?: string;
    Ywy?: string;
    YwyNo?: string;
    DyUser?: string;
    YPLevel?: string;
    WorkPlace?: string;
    ProductType?: string;
    OrderCode?: string;
    Customer?: string;
    CustomerMemo?: string;
    DyeMemo?: string;
    SewMemo?: string;
    Memo?: string;
    Image?: string;
    ExtendFile?: string;
    ExtendFileName?: string;
    ColorSize?: DyOrderColorSize[];
    SewItems?: DyOrderSewItem[];
};