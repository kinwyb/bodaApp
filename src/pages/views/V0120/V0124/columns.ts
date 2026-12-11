import type {AppColumnDef} from '@/components/grid-table';

/**
 * 工资明细列定义。
 *
 * 旧客户端通过 `SalaryDetail` 上的 `GridViewColumn` 特性生成列，这里按
 * `VisibleIndex` 还原；`ID` 没有显示特性，不渲染。
 */
export const SALARY_DETAIL_COLUMNS: AppColumnDef[] = [
    {
        field: 'DateStartShift',
        title: '开始日期',
        width: 150,
        dataType: 'datetime',
        sortable: true,
        filterType: 'date',
        aggregate: 'count'
    },
    {field: 'RoomCode', title: '厂别', width: 90, sortable: true, filterType: 'enum'},
    {field: 'GroupCode', title: '车间', width: 90, sortable: true, filterType: 'enum'},
    {field: 'MachCode', title: '机台号', width: 90, dataType: 'int', sortable: true, filterType: 'number'},
    {field: 'DispatchNo', title: '派工单号', width: 130, sortable: true, filterType: 'text'},
    {field: 'OrderCode', title: '订单号', width: 115, sortable: true, filterType: 'text'},
    {field: 'StyleCode', title: '款号', width: 110, sortable: true, filterType: 'text'},
    {field: 'ProductName', title: '产品名称', width: 150, sortable: true, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 100, sortable: true, filterType: 'text'},
    {field: 'Size', title: '尺码', width: 80, sortable: true, filterType: 'text'},
    {field: 'Shift2', title: '班次', width: 80, sortable: true, filterType: 'enum'},
    {field: 'GroupCode2', title: '班组', width: 90, sortable: true},
    {field: 'McSize', title: '机器尺寸', width: 90, sortable: true},
    {field: 'OpeCode', title: '员工编号', width: 95, sortable: true},
    {field: 'OpeName', title: '员工姓名', width: 95, sortable: true, filterType: 'text'},
    {field: 'TargetPieces', title: '计划数', width: 85, dataType: 'int', sortable: true},
    {field: 'PlanPieces', title: '计划产量', width: 90, dataType: 'int', sortable: true},
    {field: 'Gj', title: '标准工价', width: 90, dataType: 'double', sortable: true},
    {field: 'Gs', title: '标准工时', width: 90, dataType: 'double', sortable: true},
    {field: 'WorkTime', title: '班次工时', width: 90, dataType: 'double', sortable: true},
    {field: 'ATimeOn', title: '实际开机时间', width: 110, dataType: 'double', sortable: true},
    {field: 'LTimeOn', title: '理论开始时间', width: 110, dataType: 'double', sortable: true},
    {field: 'Cycle', title: '单件下机时间', width: 110, dataType: 'double', sortable: true},
    {field: 'CycleTime', title: '标准下机时间', width: 110, dataType: 'double', sortable: true},
    {field: 'NANDU', title: '难度系数', width: 90, sortable: true},
    {field: 'StandardPieces', title: '标准产量', width: 90, dataType: 'int', sortable: true},
    {field: 'Pieces', title: '正品产量', width: 90, dataType: 'int', sortable: true},
    {field: 'PiecesTime', title: '正品工时', width: 90, dataType: 'double', sortable: true},
    {field: 'PiecesRate', title: '正品达成率', width: 105, dataType: 'double', sortable: true},
    {field: 'StopWaitMaterial', title: '停工待料', width: 95, dataType: 'double', sortable: true},
    {field: 'Price', title: '单价', width: 90, dataType: 'double', sortable: true},
    {
        field: 'Salary',
        title: '金额',
        width: 105,
        dataType: 'double',
        sortable: true,
        aggregate: 'sum'
    },
    {field: 'OpeCode2', title: '踩毛边工编号', width: 110, sortable: true},
    {field: 'OpeName2', title: '踩毛边工姓名', width: 110, sortable: true, filterType: 'text'},
    {field: 'ShowTime', title: '踩毛边标准工时', width: 120, dataType: 'double', sortable: true},
    {field: 'ReallyPrice', title: '踩毛边单价', width: 100, dataType: 'double', sortable: true},
    {
        field: 'ReallySalary',
        title: '踩毛边金额',
        width: 105,
        dataType: 'double',
        sortable: true,
        aggregate: 'sum'
    },
    {
        field: 'Discards',
        title: '折算废品',
        width: 90,
        dataType: 'double',
        sortable: true,
        aggregate: 'sum'
    },
    {
        field: 'CpQty',
        title: '次品数',
        width: 85,
        dataType: 'double',
        sortable: true,
        aggregate: 'sum'
    },
    {field: 'DiscardsRate', title: '废次率', width: 85, dataType: 'double', sortable: true},
    {field: 'BZSunHao', title: '标准损耗率', width: 100, dataType: 'double', sortable: true},
    {field: 'SunHaoRate', title: '超损率', width: 85, dataType: 'double', sortable: true},
    {field: 'TimeOn', title: '开机时间', width: 90, dataType: 'double', sortable: true},
    {field: 'Discards1', title: '废次品数', width: 90, dataType: 'int', sortable: true},
    {field: 'OpeCode3', title: '毛坯全检工编号', width: 115, sortable: true},
    {field: 'OpeName3', title: '毛坯全检工姓名', width: 115, sortable: true, filterType: 'text'},
    {field: 'MpPrice', title: '毛坯全检单价', width: 110, dataType: 'double', sortable: true},
    {
        field: 'MpSalary',
        title: '毛坯全检金额',
        width: 115,
        dataType: 'double',
        sortable: true,
        aggregate: 'sum'
    },
    {field: 'OpeCode4', title: '机修工编号', width: 100, sortable: true},
    {field: 'OpeName4', title: '机修工姓名', width: 100, sortable: true, filterType: 'text'},
];
