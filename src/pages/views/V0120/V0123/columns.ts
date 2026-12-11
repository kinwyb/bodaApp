import type {AppColumnDef} from '@/components/grid-table';

export const PRODUCTION_MONITOR_COLUMNS: AppColumnDef[] = [
    {
        field: 'Status',
        title: '状态',
        width: 104,
        dataType: 'tag',
        sortable: false,
        filterType: 'enum',
        style: {
            textAlign: 'center',
        },
        tagMap: {
            审核: {label: '审核', color: '#cf1322'},
            调整: {label: '调整', color: '#389e0d'},
        },
    },
    {field: 'DateStartShift', title: '开始时间', width: 105, dataType: 'date', sortable: true, filterType: 'date'},
    {field: 'RoomCode', title: '厂别', width: 80, sortable: true, filterType: 'enum'},
    {
        field: 'MachCode',
        title: '机台号',
        width: 80,
        dataType: 'int',
        sortable: true,
        filterType: 'number',
        style: {color: '#1677ff'}
    },
    {field: 'GroupCode2', title: '班组', width: 80, sortable: true},
    {field: 'Shift2', title: '班次', width: 70, sortable: true, filterType: 'enum'},
    {field: 'OpeCode', title: '员工编号', width: 83, sortable: true,},
    {field: 'OpeName', title: '员工姓名', width: 90, sortable: true, filterType: 'text'},
    {field: 'OrderCode', title: '订单号', width: 86, sortable: true, filterType: 'text'},
    {field: 'DispatchNo', title: '派工单号', width: 138, sortable: true, filterType: 'text'},
    {field: 'ProductName', title: '产品名称', width: 173, sortable: true, filterType: 'text'},
    {field: 'Color', title: '颜色', width: 129, sortable: true, filterType: 'text'},
    {field: 'StSize', title: '尺码', width: 70, sortable: true, filterType: 'text'},
    {field: 'TimeOn', title: '开机时间', width: 90, dataType: 'double', sortable: true},
    {
        field: 'LiLunQty',
        title: '理论产量',
        width: 90,
        dataType: 'int',
        sortable: true,
        aggregate: 'sum'
    },
    {
        field: 'MacPieces',
        title: '机器产量',
        width: 90,
        dataType: 'int',
        sortable: true,
        aggregate: 'sum'
    },
    {
        field: 'ChangePieces',
        title: '调整产量',
        width: 90,
        dataType: 'int',
        sortable: true,
        style: {color: '#cf1322'}
    },
    {
        field: 'Pieces',
        title: '正品产量',
        width: 90,
        dataType: 'int',
        sortable: true,
        aggregate: 'sum',
        style: {bgColor: '#e6fffb'}
    },
    {field: 'TargetPieces', title: '计划数', width: 80, dataType: 'int', sortable: true},
    {field: 'Cycle', title: '单件下机时间', width: 110, dataType: 'double', sortable: true},
    {
        field: 'ZPTime',
        title: '正品用时',
        width: 90,
        dataType: 'double',
        sortable: true,
        aggregate: 'sum'
    },
    {field: 'CycleTime', title: '标准下机时间', width: 100, dataType: 'double', sortable: true},
    {field: 'Price', title: '单价', width: 80, dataType: 'double', sortable: true},
    {field: 'Salary', title: '金额', width: 90, dataType: 'double', sortable: true},
    {field: 'OpeCode2', title: '踩毛边员工编号', width: 120, sortable: true},
    {field: 'OpeName2', title: '踩毛边员工名称', width: 120, sortable: true, filterType: 'text'},
    {field: 'ReallyPrice', title: '踩毛边单价', width: 100, dataType: 'double', sortable: true},
    {field: 'ReallySalary', title: '踩毛边金额', width: 100, dataType: 'double', sortable: true},
    {field: 'CpQty', title: '次品数', width: 80, dataType: 'double', sortable: true},
    {field: 'Discards', title: '废品数', width: 80, dataType: 'double', sortable: true},
    {field: 'PiecesRate', title: '正品达成率', width: 100, dataType: 'double', sortable: true},
    {field: 'DiscardsRate', title: '废品率', width: 80, dataType: 'double', sortable: true},
    {field: 'BZSunHao', title: '标准损耗', width: 90, dataType: 'double', sortable: true},
    {field: 'CSunHao', title: '超损耗', width: 80, dataType: 'double', sortable: true},
    {field: 'FChkDate', title: '审核日期', width: 172, dataType: 'datetime', sortable: true},
];
