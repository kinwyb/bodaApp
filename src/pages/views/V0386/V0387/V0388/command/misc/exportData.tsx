import {FileExcelOutlined} from '@ant-design/icons';
import type {DayangCommandFactory} from '../types';

/**
 * 导出数据。
 *
 * 旧系统导出的是 32 列原值 xlsx（`columns.ts` 的 `EXPORT_HEADERS`）。
 * 这里先走表格自带的导出（屏幕 36 列、带单元格格式），差异已记在计划的风险项里：
 * 要做到 1:1 得手写 CSV 或引 xlsx 依赖，等业务确认模板要求再定。
 */
export const exportDataCommand: DayangCommandFactory = ({rows, tableRef, message}) => ({
    key: 'exportData',
    label: '导出数据',
    icon: <FileExcelOutlined/>,
    disabled: rows.length === 0,
    onClick: async () => {
        await tableRef.current?.exportExcel('打样数据');
        void message.success('已导出当前列表');
    },
});
