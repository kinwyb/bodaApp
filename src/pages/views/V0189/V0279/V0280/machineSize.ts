import {YupaiMachineSizeHeader} from '@/api/modules/yupai';

/**
 * 尺码列标题是「寸/针」简写：12/960 = 12 寸 960 针机型。
 *
 * 这里只解释一次「怎么读」：字段与标题的对应（MCSize1 ↔ 12/960 …）在列目录里
 * 本来就是同一行，逐字段再写一遍列提示是同一事实的重复，不再生成 17 条列提示。
 * 用户口语常说「12寸960针」「960针的12寸机器」，agent 要能把这类说法
 * 映射到对应的 MCSize 字段，而不是按字段序号猜。
 */
const [firstSize] = YupaiMachineSizeHeader;
const [firstInch, firstNeedles] = firstSize.split('/').map((part) => part.trim());

/** 页面术语：只讲标题的读法与口语说法，字段对应关系交给列目录本身 */
export const MACHINE_SIZE_GUIDE_TERM =
    `尺码列标题是「寸/针」机型简写：${firstSize} 即 ${firstInch} 寸 ${firstNeedles} 针机型；` +
    `字段与标题在列目录里同一行对应（${firstSize} 那行就是 MCSize1）。` +
    `用户说「${firstInch}寸${firstNeedles}针」「${firstNeedles}针${firstInch}寸机器」时都是这一列。`;
