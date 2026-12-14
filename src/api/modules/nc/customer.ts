import {http} from '../../request';
import type {ApiResponse} from '../../types';
import {
    type NCCustClassTree,
    type NCCustomer,
    NCCustClassTreeSchema,
    NCCustomerSchema,
} from '../../schemas/nc/customer.ts';

/**
 * NC 客户档案。
 *
 * 旧站款式库的「客户」有两处入口：查询条与详情页的放大镜弹窗 ——
 * 左侧客户分类树 + 右侧客户表，双击回填客户简称（`shortname`）。
 */

export type CustomerQuery = {
    /** 客户编码，传了就按编码查 */
    custCode?: string;
    /** 客户名称，传了就按名称查（模糊） */
    custName?: string;
    /** 客户分类 PK，点左侧树节点时传 */
    pkCustclass?: string;
};

export const ncCustomerApi = {
    /** GET /nc/customer/custClassTree —— 客户分类树（节点：pkCustclass / name / children） */
    classTree: (): Promise<ApiResponse<NCCustClassTree[]>> =>
        http.getSchema('/nc/customer/custClassTree', NCCustClassTreeSchema.array()),

    /** POST /nc/customer/query —— body 里的三个条件互相独立，全空 = 查全部 */
    query: (body: CustomerQuery): Promise<ApiResponse<NCCustomer[]>> =>
        http.postSchema('/nc/customer/query', NCCustomerSchema.array(), body),
};

export type {NCCustClassTree, NCCustomer} from '../../schemas/nc/customer.ts';
