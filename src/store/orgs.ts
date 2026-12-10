import {toStringOrEmpty} from "@/utils";

export const ORG_BJ = '0001E610000000KO20VW';
export const ORG_VN = '0001E610000000KWHO9D';

/** 组织机构 id -> 工厂名 */
export const ORGS: Record<string, string> = {
    [ORG_BJ]: '义乌工厂',
    [ORG_VN]: '越南工厂',
    '0001E610000000KKY2HO': '供应链',
    '0001E610000000KZ5SLF': '顺杰',
    '0001E610000000KWBIIM': '硕杰',
};

/**
 * 获取组织名称
 * @param id
 * @constructor
 */
export const ORG_NAME = (id: unknown): string => ORGS[toStringOrEmpty(id)] ?? toStringOrEmpty(id);

/**
 * 获取组织ID
 * @param name
 * @constructor
 */
export const ORG_ID = (name: unknown): string => {
    const entry = Object.entries(ORGS).find(([, value]) => value === name);
    return toStringOrEmpty(entry?.[0]);
};

/**
 * 组织select选择项
 */
export const ORG_SELECT_OPTIONS = Object.entries(ORGS).map((k) => ({value: k[0], label: k[1]}));