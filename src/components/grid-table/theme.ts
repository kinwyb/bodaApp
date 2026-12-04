/** 表格主题（配色与选中态） */
import { themes } from '@visactor/vtable';

/**
 * 数据行的单元格内边距 `[上下, 左右]`。
 *
 * 提出来是因为**展开行要用它做补偿**（见 expandable.ts 的 expandedRowCellStyle）：
 * 把下内边距加高到展开区高度后，内容区就只剩「原行高」那一段，文字自然还在原来的
 * 垂直位置居中 —— 跟其它行对齐，不会因为行被撑高就飘到中间、或者贴到顶上。
 * 改这里就等于同时改数据行与展开行的对齐，别再往别处抄一份。
 */
export const BODY_CELL_PADDING: [number, number] = [2, 8];

/**
 * 编辑态下不可编辑单元格的底色。
 *
 * 比统计行 / 组行的 `#fafafa` 再深一档，让「这格不能改」和「这是汇总行」区分开。
 */
export const READONLY_CELL_BG_COLOR = '#f5f5f5';

/** 不可编辑单元格的文字色：比正文浅一档，选中行被蓝色高亮盖住底色时仍能分辨。 */
export const READONLY_CELL_TEXT_COLOR = '#6b6b6b';

export const THEME: themes.TableTheme = themes.DEFAULT.extends({
  underlayBackgroundColor: '#ffffff',
  // 内容没撑满容器时，横向滚动条也贴到容器边缘，避免停在数据行下方
  scrollStyle: { barToSide: true },
  defaultStyle: {
    bgColor: '#ffffff',
    color: '#1f1f1f',
    fontSize: 12,
    padding: BODY_CELL_PADDING,
    borderColor: '#f0f0f0',
    borderLineWidth: 1,
  },
  headerStyle: {
    bgColor: '#fafafa',
    color: '#1f1f1f',
    fontSize: 12,
    fontWeight: 'bold',
    padding: [4, 8],
    // 表头默认居中（vtable 自身默认是左对齐）：标题居中、单元格跟随 dataType 对齐，
    // 视觉上比「标题靠左 + 数字靠右」更整齐。个别列要左/右对齐，用列上的 `headerAlign`
    // 或 `columnProps.headerStyle.textAlign` 覆盖 —— 列级配置优先级高于主题。
    textAlign: 'center',
    frameStyle: { borderColor: '#e8e8e8', borderLineWidth: 1 },
  },
  bodyStyle: {
    bgColor: '#ffffff',
    color: '#1f1f1f',
    fontSize: 12,
    padding: BODY_CELL_PADDING,
    // 选中整行 / 悬停整行的高亮色，横向滚动时也能看清选中的是哪一行
    select: { inlineRowBgColor: '#e6f4ff', cellBgColor: '#e6f4ff' },
    hover: { inlineRowBgColor: '#f5f8ff' },
    frameStyle: { borderColor: '#f0f0f0', borderLineWidth: 1 },
  },
  selectionStyle: {
    cellBorderColor: '#1677ff',
    cellBorderLineWidth: 1,
    cellBgColor: 'rgba(22,119,255,0.10)',
    // 多个选中范围（Ctrl 多选）时，isCellSelected 只有在这一项等于 'replace' 时才会给范围内的格子上色，
    // 主题默认是 'overlay'，结果就是多选一格都不上色、只剩范围边框
    selectionFillMode: 'replace',
  },
  frameStyle: { borderColor: '#e8e8e8', borderLineWidth: 1 },
});
