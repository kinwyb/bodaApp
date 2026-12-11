import {
  cloneElement,
  type ComponentProps,
  createElement,
  type CSSProperties,
  type ReactElement,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {ConfigProvider, DatePicker, Input, InputNumber, Select} from 'antd';
import zhCN from 'antd/locale/zh_CN';
import dayjs, {type Dayjs} from 'dayjs';
import {DATE_FORMAT, toDayjs, toNumberOrNull} from '@/utils';
import './editors.css';

// ─── @visactor/vtable IEditor 接口（与 @visactor/vtable-editors 保持兼容） ──────────────

export interface EditContext<V = any> {
    container: HTMLElement;
    referencePosition: {
        rect: { left: number; top: number; width: number; height: number };
    };
    value: V;
    endEdit: () => void;
    table: any;
    col: number;
    row: number;
}

/**
 * validateValue 的返回值：`true` = 放行（值提交进表格并退出编辑），
 * `false` = 拦下并**留在编辑态**（值不写进表格，用户改对才能出去）。
 *
 * 没有用 @visactor/vtable 那套 `'validate-not-exit'` 字符串枚举：它以 enum 声明，是标称类型，
 * 字符串字面量赋不进去（`register.editor` 会报 TS2345）。而运行时 `false` 与它走的是
 * 同一个分支 —— 见 `es/edit/edit-manager.js` 的 `dealWithValidateValue`：
 * `false` 落到最后那个兜底分支、`'validate-not-exit'` 走它自己的分支，两者都是
 * `resolve(false)` 且返回 false，即**都不退出编辑**。
 *
 * 用 `false` 还省掉一个依赖：`ValidateEnum` 只在 `@visactor/vtable-editors` 里，
 * 而那是 vtable 自己的依赖，不属于本项目的直接依赖。
 */
export type ValidateValueResult = boolean;

/**
 * 编辑器值校验：返回提示文案表示**不通过**（会拦住这次提交），返回 undefined 表示通过。
 *
 * 与表格的整行校验共用同一份规则，避免「编辑器拦一套、保存校验另一套」两边漂移。
 *
 * 第二个参数是**当前编辑行**的访问器 —— 与 onStart / onCommit / onEnd 拿到的是同一个口，
 * 所以规则里可以读本行其他字段，例如「某列填了，这一列就必填」：
 *
 * ```ts
 * validator: (value, row) =>
 *     isBlank(value) && !isBlank(row.getField('StyleCode')) ? '款式编码填了，描述也要填' : undefined
 * ```
 *
 * ⚠️ 它只看得到**本行**：
 * - `row.getField()` 读的是**编辑前**的值（本次的新值在第一个参数 `value` 里）；
 * - 查重、尺码合计这类**跨行 / 跨字段**规则在这里判不了，放整表校验
 *   （`services/yupai.ts` 的 `validateYupaiOrderDetailRows`），别两处各写一份。
 *
 * 也可以返回 **Promise**（异步校验，例如要去后端查这个值是否已被占用）：
 *
 * ```ts
 * validator: async (value) => (await api.exists(value) ? '该编码已被占用' : undefined)
 * ```
 *
 * vtable 原生支持（`IEditor.validateValue` 的类型就是
 * `boolean | ValidateEnum | Promise<boolean | ValidateEnum>`，`completeEdit` 里有 `isPromise` 分支）：
 * 等待期间它会用 `isValidatingValue` 挡住重复触发，所以**用户等结果时反复点别处不会重复调接口**；
 * 结果回来后才决定提交还是留在编辑态 —— 不会出现「值先写进去、后来才发现不合法」。
 * 等待期间界面上显示「校验中…」（`setPending`）。
 */
export type EditorValidator<V = any> = (
    value: V,
    row: EditorRowAccessor,
) => string | undefined | Promise<string | undefined>;

export interface IEditor<V = any> {
    onStart: (context: EditContext<V>) => void;
    onEnd: () => void;
    getValue: () => V;
    /**
     * 退出编辑前的校验。@visactor/vtable 的 edit-manager 在 completeEdit（失焦 / 回车 / 点到别处）时调它，
     * 拿到的就是 getValue() 的值 —— 即「值提交进表格之前」的最后一道闸。
     *
     * 可以返回 Promise（异步校验）：edit-manager 的 completeEdit 里有 `isPromise` 分支，
     * 会等它 resolve 再决定退出还是留在编辑态，等待期间用 `isValidatingValue` 挡重复触发。
     */
    validateValue?: (
        newValue?: V,
        oldValue?: V,
        position?: unknown,
        table?: unknown,
        isClickOnTable?: boolean,
    ) => ValidateValueResult | Promise<ValidateValueResult>;
    isEditorElement?: (target: HTMLElement) => boolean;
    getInputElement?: () => HTMLElement;
}

// ─── 编辑器行访问：所有编辑器共享的「当前行」读写口 ──────────────────────────

/**
 * 正在编辑的那一行的读写口 —— 注册编辑器时通过 validator / onStart / onCommit / onEnd 拿到，
 * 四个钩子拿到的都是这一个口。
 *
 * 这是本项目所有 antd 编辑器共用的能力（Input / InputNumber / Select / DatePicker 都一样），
 * 用来解决两类需求：
 *
 * - 读：校验规则要参考本行其他字段（`validator` 的第二个参数）；
 * - 写：「选一行数据、把它的字段填进本行其他列」——
 *   Input + onSearch 打开用户列表弹窗，选完把姓名/部门填回本行；
 *   Select 的选项本身是一张表的行，选中后带出款式名称、面料等字段。
 *
 * 不需要在页面里另外维护 `value -> 整行` 的字典，也不需要自己查表格坐标。
 *
 * ⚠️ 关于「什么时候不能用」：
 *
 * - `record` / `recordIndex` / `getField` 是**拿到访问器那一刻的快照**，onEnd 之后就不要再读
 *   （`record` 会变 undefined，读到的也是旧值）；
 * - `setField` / `setFields` 不一样：它们锚定在**行对象**上（EditSession），写回时按对象身份
 *   在数据源里重新定位下标 —— 所以「弹窗开着、编辑被回车之类提前结束、选完再回填」照样写得进去，
 *   行对象已经不在表里则放弃（不会写到别的行）。
 *
 * 即便如此也别长期持有（挂到全局 / 模块级变量）：下一次编辑会覆盖写回锚点。
 */
export interface EditorRowAccessor {
    /** 当前编辑行的原始记录（就是表格数据源里那一个对象，@visactor/vtable 编辑时也改它） */
    readonly record: Record<string, unknown> | undefined;
    /** 数据行下标（不含表头）；拿不到时为 null */
    readonly recordIndex: number | null;
    /**
     * 正在编辑的**列字段名**（取自列定义，与 `editableFields` / 校验规则里用的那个名字一致）。
     *
     * 什么时候需要它：一个编辑器实例被多列共用，而规则/联动要按列走不同分支 ——
     * 例如 `validator` 里 `row.field === 'Qty'` 才查库存。按字段具名注册的写法用不上它
     * （字段名在注册处就是常量）。
     *
     * 取值方式与 `record` 相同，是**拿到访问器那一刻的快照**：正常编辑期间恒为当列，
     * 表格拿不到列定义时是空串（同 `recordIndex` 为 null 的降级口径）。
     */
    readonly field: string;
    /**
     * 读本行某一列。
     *
     * 读的是**编辑前**的值 —— 这一格的新值还没写进表格，它在 validator 的第一个参数 /
     * onCommit 的 `payload.value` 里。别拿它跟当前输入比对，会永远差一格。
     */
    getField: (field: string) => unknown;
    /** 写本行某一列 */
    setField: (field: string, value: unknown) => void;
    /** 一次写本行多列；值为 undefined 的字段跳过（不拿它把本行冲成空） */
    setFields: (fields: Record<string, unknown>) => void;
    /**
     * 结束本次编辑 —— 等价于用户点到别处（照样会走 validateValue）。
     * 「弹窗选完就收工」的场景用它，免得编辑态与回填的数据对不上。
     */
    endEdit: () => void;
}

/** 提交时回传给业务的上下文（各控件给的东西不一样） */
export interface EditorCommitPayload<V = unknown> {
    /** 本次提交的值 */
    value: V;
    /** 只有 Select 类控件有：被选中的那个 option 对象本身（原始行挂在上面即可取到） */
    option?: Record<string, unknown>;
    /**
     * 编辑前这一格的值。
     *
     * 用来区分「用户真的改了什么」和「值没变就回车」——比如「直接输入编码后回车就去查基础资料」
     * 这种联动，值没变时不该再发一次请求。
     */
    previousValue?: V;
}

/**
 * 编辑器的扩展能力，注册时一次性给定（编辑器实例是全局共享的，同名幂等）。
 *
 * 三个钩子拿到的都是 EditorRowAccessor，可以在里面直接改本行其他列 ——
 * 写回走的是表格的 changeCellValueByRecord，**会照常派发 change_cell_value**，
 * 所以页面 onCellValueChange 那份 records 会自动跟着更新，页面侧不用改任何东西。
 */
export interface EditorOptions<V = unknown> {
    /**
     * 提交前校验，返回文案即拦住提交；不传则不做校验。
     *
     * 签名 `(value, row)` —— `value` 是本次要提交的值，`row` 是当前编辑行（只能读本行，
     * 跨行规则请放整表校验）。
     */
    validator?: EditorValidator<V>;
    /**
     * 进入编辑、拿到本行之后调用。
     * 需要「编辑期间异步回填」的场景（如 Input 的 onSearch 打开弹窗），
     * 在这里把访问器存到页面闭包里，等用户选完再写回。
     */
    onStart?: (row: EditorRowAccessor) => void;
    /** 提交时（校验通过后）调用 */
    onCommit?: (payload: EditorCommitPayload<V>, row: EditorRowAccessor) => void;
    /** 编辑结束时调用，含按 ESC 放弃的那种（此时 onCommit 不会走） */
    onEnd?: (row: EditorRowAccessor) => void;
}

// ─── 工具类型：从 antd 组件 Props 中排除受控属性 ────────────────────────────

type OmitControlled<P> = Omit<P, 'value' | 'onChange' | 'defaultValue'>;

/**
 * Input 编辑器的 props。
 *
 * 在 antd `Input` 的基础上多了一个 `onSearch`：antd 只有 `Input.Search` 才有这个事件，
 * 普通 `Input` 是没有的。传了它就渲染成 `Input.Search`（自带搜索按钮），
 * 用来做「回车 / 点搜索图标 → 打开选择弹窗」这类交互。
 *
 * 只想要回车触发、不希望多一个搜索按钮的话，用 antd 原生的 `onPressEnter` 即可
 * （那是普通 Input 的能力，照常透传）。
 */
export type AntdInputEditorProps = OmitControlled<
    ComponentProps<typeof Input>
> & {
    /** 回车或点搜索图标时触发；**传了它就渲染 `Input.Search`** */
    onSearch?: (value: string) => void;
};

export type AntdInputNumberEditorProps = OmitControlled<
    ComponentProps<typeof InputNumber>
>;
export type AntdSelectEditorProps = OmitControlled<ComponentProps<typeof Select>>;

// ─── 内部：受控包装组件 ──────────────────────────────────────────────────────

/**
 * 校验提示条：贴在输入框下方，允许溢出单元格。
 *
 * wrapper 没有设 overflow，所以能显示到格子外面；pointerEvents 关掉是为了不挡住
 * 表格的双击 / 右键（提示只看不点）。
 */
const ERROR_TIP_STYLE: CSSProperties = {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: 2,
    padding: '2px 6px',
    background: '#fff2f0',
    border: '1px solid #ffccc7',
    borderRadius: 4,
    color: '#cf1322',
    fontSize: 12,
    lineHeight: '18px',
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
};

/**
 * 异步校验进行中的提示条：**中性配色**（不是错误）。
 *
 * 去后端查一次可能几百毫秒到几秒，不给反馈用户会以为「点了没反应」；
 * 用错误红又像是已经判错了，所以灰底灰字。
 */
const PENDING_TIP_STYLE: CSSProperties = {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: 2,
    padding: '2px 6px',
    background: '#fafafa',
    border: '1px solid #f0f0f0',
    borderRadius: 4,
    color: '#8c8c8c',
    fontSize: 12,
    lineHeight: '18px',
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
};

/**
 * 将 antd 组件包装为受控组件：
 * - 首次渲染时将 initialValue 写入 valueRef
 * - onChange 统一处理 Input（ChangeEvent）和 InputNumber/Select（直接值）两种签名
 * - 通过 forceUpdate 触发重渲染，保持组件受控且不丢失焦点
 * - 额外承载校验提示：errorRef 里有文案时把控件标红并显示提示条
 */
function EditorShell({
                         element,
                         initialValue,
                         valueRef,
                         optionRef,
                         errorRef,
                         pendingRef,
                         onRerender,
                     }: {
    element: ReactElement;
    initialValue: unknown;
    valueRef: { current: unknown };
    /**
     * 受控控件 onChange 的**第二个**参数（Select 才会给，就是被选中的那个 option 本身）。
     * 只在需要「选中项带出其他字段」的编辑器上传，其余不传。
     */
    optionRef?: { current: unknown };
    /** 校验失败的提示文案（由编辑器类在 validateValue 里写入） */
    errorRef: { current: string | undefined };
    /** 异步校验进行中（显示「校验中…」） */
    pendingRef?: { current: boolean };
    /** 把「触发重渲染」的出口交给编辑器类，用于把校验结果刷到界面上 */
    onRerender?: (rerender: () => void) => void;
}) {
    const [, forceUpdate] = useState(0);
    const mounted = useRef(false);

    useEffect(() => {
        onRerender?.(() => forceUpdate((n) => n + 1));
    }, [onRerender]);

    if (!mounted.current) {
        valueRef.current = initialValue;
        mounted.current = true;
    }

    const handleChange = useCallback(
        (newValue: unknown, extra?: unknown) => {
            // Input 的 onChange 传 ChangeEvent，取 target.value
            // InputNumber / Select 的 onChange 直接传值
            const isChangeEvent =
                newValue !== null &&
                typeof newValue === 'object' &&
                'target' in newValue;
            const resolved = isChangeEvent
                ? (newValue as { target: { value: unknown } }).target.value
                : newValue;
            valueRef.current = resolved;
            // Select 会多给一个「选中的 option」，联动要用它带出的原始行
            if (optionRef) optionRef.current = extra;
            forceUpdate((n) => n + 1);
        },
        [valueRef, optionRef],
    );

    const error = errorRef.current;
    const pending = pendingRef?.current === true;
    const injectedProps = {
        value: valueRef.current,
        onChange: handleChange,
        autoFocus: true,
        style: {width: '100%', height: '100%', boxSizing: 'border-box' as const},
        // 校验没过时把控件本身也标红（Input / InputNumber / Select 都吃 status）；
        // 「校验中」不标红，等结果回来再说
        ...(error ? {status: 'error' as const} : {}),
    };

    return (
        <>
            {cloneElement(element, injectedProps as Record<string, unknown>)}
            {error ? (
                <div style={ERROR_TIP_STYLE}>{error}</div>
            ) : pending ? (
                <div style={PENDING_TIP_STYLE}>校验中…</div>
            ) : null}
        </>
    );
}

// ─── 校验：三个编辑器共用的部分 ──────────────────────────────────────────────

/**
 * 与 vtable 的 `isPromise`（`es/tools/helper.js`）同款判断：有 `then` 就当 Promise。
 * 不用 `instanceof Promise` —— 业务可能返回别的 thenable（或跨 realm 的 Promise）。
 */
function isPromiseLike<T>(value: T | Promise<T>): value is Promise<T> {
    return Boolean(
        value != null && typeof (value as { then?: unknown }).then === 'function',
    );
}

/**
 * 编辑器通用的校验执行：把结果落到错误态上，并给出 @visactor/vtable 要的返回值。
 *
 * 不通过时返回 `false` —— 值不写进表格、编辑态也不退出，
 * 用户改对之前点哪都没用（想放弃就按 ESC，见 bindEscapeToCancel）。
 *
 * `row` 是当前编辑行的访问器，会一起交给业务的 validator ——
 * 这样规则除了拿到 `value`，还能读本行其他字段。
 *
 * 业务返回 Promise 时**原样把它交给 @visactor/vtable**：edit-manager 的 completeEdit 有 `isPromise`
 * 分支，会等它 resolve 再 `dealWithValidateValue`，等待期间 `isValidatingValue` 为真、
 * 重复的 completeEdit 直接被挡掉（省得我们自己做防重入）。我们只负责两件事：
 * - 等待期间挂上 `pending`（界面上显示「校验中…」）；
 * - **永不 reject** —— reject 会让 vtable 把异常抛给 completeEdit 的调用方，
 *   所以失败一律按「校验不通过」处理（留在编辑态 + 提示）。
 */
function runValidator(
    validator: EditorValidator | undefined,
    value: unknown,
    row: EditorRowAccessor,
    setError: (message: string | undefined) => void,
    setPending: (pending: boolean) => void,
): ValidateValueResult | Promise<ValidateValueResult> {
    const result = validator?.(value, row);

    if (!isPromiseLike(result)) {
        setError(result);
        // 有提示文案 = 不通过：拦下这次提交并留在编辑态
        return !result;
    }

    // 新一轮校验：先把上一轮的结论清掉，否则会顶着上一条错误文案等结果（用户以为又错了）
    setError(undefined);
    setPending(true);
    return Promise.resolve(result).then(
        (message) => {
            setPending(false);
            setError(message);
            return !message;
        },
        (error: unknown) => {
            setPending(false);
            setError(error instanceof Error ? error.message : '校验失败，请重试');
            return false;
        },
    );
}

/**
 * 让 ESC 成为「放弃编辑」的出口。
 *
 * 没有它的话，值校验不过时用户就被困在编辑态了：点哪都会触发一次 completeEdit、
 * 都会被拦下来（edit-manager 自己不看 Escape，扫描过 es/edit 目录，里面没有键盘处理）。
 *
 * 「怎么放弃」交给调用方在 `onCancel` 里做（见 `BaseAntdEditor.cancelEdit`）——
 * 关键是**光置一次「跳过校验」不够**：completeEdit 走完流程照样会把 `getValue()`
 * 写进单元格（实测过：输入非法值按 ESC，非法值真的进了表格）。
 *
 * ⚠️ 监听挂在 **window 的捕获阶段**，不是 wrapper 上 —— keydown 的目标是
 * `document.activeElement`：校验没过时编辑态会保持，但用户只要点过别处，焦点就不在编辑器里了。
 * 挂在 wrapper（冒泡阶段）的监听那时收不到，`stopPropagation()` 也没机会执行，
 * 这一下 ESC 会被 antd Modal 当成「关弹窗」，整单编辑白做（实测：弹窗数 1 → 0）。
 * 挂 window 捕获的好处：比 antd 挂在 document 上的监听（不管它用哪个阶段）都先执行。
 *
 * 返回解绑函数：**必须**由调用方在编辑结束（onEnd）时调用，否则每编辑一格就残留一个全局监听。
 */
function bindEscapeToCancel(
    onCancel: () => void,
    /** 本次 ESC 是否真的算「放弃编辑」；不传就一律算（Select 用它挡掉『关下拉』那一下） */
    shouldCancel?: () => boolean,
): () => void {
    const handler = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return;
        if (shouldCancel && !shouldCancel()) return;
        // 拦住，别再往下传 —— 否则 Modal 会把整个弹窗一起关掉
        event.stopPropagation();
        onCancel();
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
}

// ─── 定位容器 ────────────────────────────────────────────────────────────────

interface Rect {
    left: number;
    top: number;
    width: number;
    height: number;
}

/**
 * 图标按钮在输入框外额外占的宽度（antd 默认尺寸按钮 32px + 两侧边框与间距）。
 * 实测 34 在部分缩放比例下仍会挤掉一两个字符，取 38 留点余量。
 *
 * 编辑器容器默认与单元格同宽，而带搜索按钮的输入框（物料 / 辅助属性 / 单位 / 供应商
 * 这类弹窗式编辑器）把按钮也算进这格宽度里 —— 60~90px 的窄列扣掉按钮，文字区只剩
 * 十几像素，用户看不到自己在输什么。
 *
 * 所以按「单元格宽 + 按钮宽」给编辑框，让**输入区回到和单元格一样宽**，
 * 多出来的部分临时盖住右边相邻列（编辑结束就消失）。
 */
const ADDON_WIDTH = 38;

/**
 * 编辑框最大宽度：到这儿就不再往外扩。
 *
 * 再宽就是单纯盖住右边更多列，收益不大；超过这个宽度的列直接按单元格宽，不再外扩。
 */
const MAX_EDITOR_WIDTH = 150;

function createWrapper(
    container: HTMLElement,
    rect: Rect,
    extraWidth = 0,
): { wrapper: HTMLDivElement; root: Root } {
    const wrapper = document.createElement('div');
    wrapper.className = 'gt-cell-editor';
    /*
     * z-index 只能「压过表格自己」，不能压过 antd 的浮层。
     *
     * 原先是 10000，结果点搜索按钮打开弹窗时，编辑框会浮在弹窗**上面**（用户报的
     * 「输入出现在弹窗前面」）：编辑器的祖先链上没有任何元素创建层叠上下文（vtable 容器
     * 是普通 div，antd 弹窗则是 portal 到 body 的 .ant-modal-wrap，z-index 1000），
     * 于是这个 10000 直接和弹窗的 1000 比大小，赢了。
     *
     * 实际需要盖住的只有表格自己的画布（canvas 没有 z-index，本来就按 DOM 顺序在上面）
     * 与行展开覆盖层（1）、加载遮罩（2），所以 10 够用。
     * ⚠️ 别再往大改：antd 的浮层基线是 1000（Modal / Drawer 的 mask 与 wrap），
     * 超过它编辑器就会跑到所有弹窗前面。
     */
    /*
     * 输入区维持单元格宽，按钮另加；两头上限：
     * - 不超过 MAX_EDITOR_WIDTH（除非列本身就更宽，那就原样）；
     * - 不超过容器剩余宽度（最后一列贴右边缘时向右扩会被裁掉）。
     */
    const ceiling = Math.max(rect.width, MAX_EDITOR_WIDTH);
    const needed = Math.min(rect.width + extraWidth, ceiling);
    const restWidth = Math.max(rect.width, container.clientWidth - rect.left);
    const width = Math.min(needed, restWidth);
    wrapper.style.cssText =
        `position:absolute;` +
        `left:${rect.left}px;top:${rect.top}px;` +
        `width:${width}px;height:${rect.height}px;` +
        `z-index:10;background:#fff;padding:0;box-sizing:border-box;`;
    container.appendChild(wrapper);
    return {wrapper, root: createRoot(wrapper)};
}

// ─── 从编辑上下文里解析「本行」 ──────────────────────────────────────────────

/**
 * 当前编辑单元格对应的**数据行下标**（不含表头）。
 *
 * 编辑器 context 里的 col/row 是 @visactor/vtable 坐标（含表头行），不能直接当 recordIndex 用；
 * 交给表格自己换算，合并单元格时它是数组，取第一个。
 * 拿不到（坐标异常 / 表格不支持）返回 null，调用方据此放弃写回。
 */
function resolveRecordIndex(context: EditContext<unknown>): number | null {
    const table = context.table;
    if (!table || typeof table.getRecordIndexByCell !== 'function') return null;
    const index = table.getRecordIndexByCell(context.col, context.row);
    const recordIndex = Array.isArray(index) ? index[0] : index;
    return typeof recordIndex === 'number' && recordIndex >= 0 ? recordIndex : null;
}

/**
 * 当前编辑行对应的原始记录对象。
 *
 * ⚠️ 优先从数据源里按行下标直接取**真实那一个对象**，`getCellRawRecord` 只作回退。
 *
 * 原因（2026-10-23 实测踩到）：`CachedDataSource.getRawRecord` 对**本次改动过的行**
 * 会先查 `beforeChangedRecordsMap` —— 里面存的是 `changeFieldValueByRecordIndex` 写之前
 * 做的 `cloneDeep` 快照，且**整个会话里一直留着**。于是同一行第二次进入编辑时，
 * `getCellRawRecord` 返回的是那份副本，不是 `records` 数组里的对象：
 * 拿它当写回锚点，`indexOf` 永远找不到（副本不在数组里），表现就是
 * 「第一次改没问题，改第二次没反应」。
 */
function resolveRecord(
    context: EditContext<unknown>,
    recordIndex: number | null,
): Record<string, unknown> | undefined {
    const table = context.table;
    if (!table) return undefined;
    const rows = table.dataSource?.dataSourceObj?.records;
    if (Array.isArray(rows) && recordIndex !== null) {
        const row = rows[recordIndex];
        if (row && typeof row === 'object') return row as Record<string, unknown>;
    }
    if (typeof table.getCellRawRecord !== 'function') return undefined;
    const record = table.getCellRawRecord(context.col, context.row);
    if (!record || typeof record !== 'object') return undefined;
    if (typeof (record as { then?: unknown }).then === 'function') return undefined;
    return record as Record<string, unknown>;
}

/**
 * 当前编辑的单元格对应的**字段名**（取自列定义）。
 *
 * 用来判断 `setField` / `setFields` 是不是正好改了「用户正在编辑的那一格」——
 * 是的话要把输入框的值一起换掉（见 BaseAntdEditor.writeRow）。拿不到返回空串。
 */
function resolveEditField(context: EditContext<unknown>): string {
    const table = context.table;
    if (!table || typeof table.getBodyColumnDefine !== 'function') return '';
    const define = table.getBodyColumnDefine(context.col, context.row) as
        | { field?: unknown }
        | undefined;
    return typeof define?.field === 'string' ? define.field : '';
}

/**
 * 一次编辑的写回锚点。
 *
 * 为什么不直接用 `tableRef` / `recordIndexRef`：那两个在 onEnd 时会被清空，而
 * vtable 结束编辑的路径比想象中多（回车、点到别处、表格 release、`getEditor` 的缓存清理…），
 * 只要有一条提前触发，「弹窗选完回填」就会变成静默空操作。锚点存在**行对象**上：
 * 写回时按对象身份在数据源里重新定位下标（见 resolveLiveRecordIndex），
 * 对象不在了就放弃 —— 比索引可信，也不会串行。
 */
interface EditSession {
    table: any;
    record: Record<string, unknown> | undefined;
    recordIndex: number | null;
}

/**
 * 这行记录**现在**在数据源里的下标。
 *
 * 先试编辑时记下的下标（快路径），再按对象身份 `indexOf` 兜底 ——
 * 排序 / 增删行之后下标会变，但对象引用不会变，所以对象身份才是可信的锚。
 * 找不到返回 null（说明这行已经不在表里了，宁可放弃也不能写到别的行上）。
 */
function resolveLiveRecordIndex(
    table: any,
    record: Record<string, unknown>,
    preferred: number | null,
): number | null {
    const rows = table?.dataSource?.dataSourceObj?.records;
    if (!Array.isArray(rows)) return null;
    if (preferred !== null && rows[preferred] === record) return preferred;
    const found = rows.indexOf(record);
    return found >= 0 ? found : null;
}

// ─── 基础编辑器：三个 antd 编辑器共用的骨架 ──────────────────────────────────

/**
 * antd 编辑器基类：把 onStart / onEnd / 校验 / ESC / 行访问这些**与控件无关**的流程
 * 收在一处，子类只需要回答三件事 —— 用什么控件、初始值怎么归一化、
 * ESC 算不算放弃（Select 需要挡掉「关下拉」那一下）。
 *
 * 四个钩子（validator / onStart / onCommit / onEnd）拿到的都是 EditorRowAccessor，
 * 所以校验规则能读本行其他字段，提交与收尾时能 setField / setFields 改本行其他列。
 */
export abstract class BaseAntdEditor<V = unknown> implements IEditor<V> {
    /** 注册时给定的扩展能力（校验 + 生命周期钩子），全局共享 */
    protected readonly options: EditorOptions<V>;
    /** 受控值：控件 onChange 后写它，@visactor/vtable 提交时由 getValue 读走 */
    protected readonly valueRef: { current: unknown } = {current: undefined};
    /** Select 类控件 onChange 的第二个参数（选中的 option），只有 acceptsOption 为真时收集 */
    protected readonly optionRef: { current: unknown } = {current: undefined};
    /** 校验失败的提示文案；undefined 表示通过 */
    private readonly errorRef: { current: string | undefined } = {current: undefined};
    /** 异步校验进行中（界面上显示「校验中…」） */
    private readonly pendingRef: { current: boolean } = {current: false};
    /** 触发一次重渲染（由 EditorShell 注册进来），用来把校验提示刷到界面上 */
    private rerender: (() => void) | null = null;
    /** ESC 放弃编辑时置位，让这一次 completeEdit 跳过校验（见 cancelEdit） */
    private readonly skipNextValidation: { current: boolean } = {current: false};
    /**
     * 程序化回填（setFields 写中当前编辑格）之后紧跟的那次提交不是用户输入，
     * 吞掉它 —— 否则业务会把「弹窗选完 → endEdit」当成一次手工输入再查一遍接口。
     * 置位在 writeRow，消费在 commit。
     */
    private readonly suppressCommitRef: { current: boolean } = {current: false};
    /** 进入编辑时的原值：ESC 放弃时用它还原，别让当前值被写进表格 */
    private readonly initialValueRef: { current: unknown } = {current: undefined};
    private readonly endEditRef: { current: (() => void) | null } = {current: null};
    /** ESC 监听的解绑函数（见 bindEscapeToCancel），onEnd 里必须调，否则全局监听会累积 */
    private readonly unbindEscapeRef: { current: (() => void) | null } = {current: null};
    /** 子类额外绑定的解绑函数（见 bindWrapperEvents），同样在 onEnd 里调 */
    private readonly unbindWrapperRef: { current: (() => void) | null } = {current: null};
    /** 以下三样只在编辑期间有效，onEnd 里一并清掉 */
    private readonly tableRef: { current: any } = {current: null};
    private readonly recordIndexRef: { current: number | null } = {current: null};
    private readonly recordRef: { current: Record<string, unknown> | undefined } = {
        current: undefined,
    };
    /** 本次编辑的字段名：setFields 写中它时要把输入框的值一起换掉 */
    private readonly editFieldRef: { current: string } = {current: ''};
    /**
     * 本次编辑的写回锚点。**onEnd 不清空** —— 业务手里的访问器（弹窗选完才用）
     * 靠它继续工作；写回时按行对象身份定位，不会因为「编辑已经结束」而静默丢写。
     * 下一次 onStart 直接覆盖。
     */
    private readonly sessionRef: { current: EditSession | null } = {current: null};
    protected wrapper: HTMLDivElement | null = null;
    private root: Root | null = null;

    constructor(options: EditorOptions<V> = {}) {
        this.options = options;
    }

    /** 子类：创建受控的 antd 控件（不要自己接 value/onChange，由 EditorShell 注入） */
    protected abstract createControl(): ReactElement;

    /** 子类：把单元格原值归一化成控件的初始值 */
    protected abstract toInitialValue(value: unknown): unknown;

    /** 子类：ESC 是否算「放弃编辑」，默认算 */
    protected shouldCancelOnEscape(_wrapper: HTMLElement): boolean {
        return true;
    }

    /** 子类：是否需要收下 onChange 的第二个参数（只有 Select 有这个概念） */
    protected acceptsOption(): boolean {
        return false;
    }

    /**
     * 子类：wrapper 就绪后的额外绑定（返回解绑函数，onEnd 会自动调）。
     *
     * 目前只有 Input 的 `onSearch` 用它 —— 回车必须只触发「打开选择弹窗」，
     * 不能同时被表格当成「提交并退出编辑」（见 AntdInputEditor 的实现）。
     */
    protected bindWrapperEvents(_wrapper: HTMLDivElement): (() => void) | undefined {
        return undefined;
    }

    private setError = (message: string | undefined): void => {
        this.errorRef.current = message;
        this.rerender?.();
    };

    private setPending = (pending: boolean): void => {
        this.pendingRef.current = pending;
        this.rerender?.();
    };

    /**
     * 放弃本次编辑（ESC）：把值还原成进入编辑时的原值，再跳过校验走完 completeEdit。
     *
     * 为什么不能只「跳过校验」：completeEdit 走完流程后照样会 `getValue()` 并写进单元格，
     * 那样 ESC 实际是「绕过校验强行提交」（实测过：输入非法值按 ESC，非法值真的进了表格）。
     * 还原成原值之后 doExit 写回的就是原值，而且 `oldValue === changedValue`，
     * vtable 不会派发 `change_cell_value` —— 页面 state 天然不受影响。
     */
    private cancelEdit(): void {
        // 校验等待期间按 ESC 也算放弃：pending 一并清掉
        this.setPending(false);
        this.valueRef.current = this.initialValueRef.current;
        this.skipNextValidation.current = true;
        this.rerender?.();
        this.endEditRef.current?.();
    }

    /**
     * 这一种编辑器需要比单元格宽多少。
     *
     * 默认 0：数字框、下拉、日期框自己就能在单元格里显示完整。
     * 只有「输入框 + 图标按钮」那种（Input.Search）才需要把按钮占的宽补回来，
     * 由子类按自己的 props 判断（见 AntdInputEditor）。
     */
    protected extraWidth(): number {
        return 0;
    }

    onStart(context: EditContext<V>): void {
        const {container, referencePosition, value} = context;
        const {wrapper, root} = createWrapper(container, referencePosition.rect, this.extraWidth());
        this.wrapper = wrapper;
        this.root = root;
        // 每次开始编辑都清掉上一轮的状态，否则会跟着残留下来
        this.errorRef.current = undefined;
        this.pendingRef.current = false;
        this.skipNextValidation.current = false;
        this.suppressCommitRef.current = false;
        this.optionRef.current = undefined;
        // 记下原值：ESC 放弃时还原用它（见 cancelEdit）
        this.initialValueRef.current = value;
        this.endEditRef.current = context.endEdit;
        this.tableRef.current = context.table;
        this.recordIndexRef.current = resolveRecordIndex(context);
        this.recordRef.current = resolveRecord(context, this.recordIndexRef.current);
        this.editFieldRef.current = resolveEditField(context);
        // 写回锚点：行对象是稳定锚，下标与表格随时可能失效（见 EditSession）
        this.sessionRef.current = {
            table: context.table,
            record: this.recordRef.current,
            recordIndex: this.recordIndexRef.current,
        };
        // 上一轮万一把监听留下来了（正常不会），先收掉，免得叠出多个
        this.unbindEscapeRef.current?.();
        this.unbindEscapeRef.current = bindEscapeToCancel(
            () => this.cancelEdit(),
            () => this.shouldCancelOnEscape(wrapper),
        );
        root.render(
            // ConfigProvider 不能省：编辑器是 createRoot 挂到单元格里的**独立 React 树**，
            // 拿不到 App 里那层 ConfigProvider 的 context —— 不套这一层，DatePicker 的面板
            // （月份/星期/"今天"）和 Select 的空状态文案都会退回英文。
            // 只传 locale，不传 theme：独立树没有父级 token 可继承，默认主题与 App 一致。
            <ConfigProvider locale={zhCN}>
                <EditorShell
                    element={this.createControl()}
                    initialValue={this.toInitialValue(value)}
                    valueRef={this.valueRef}
                    optionRef={this.acceptsOption() ? this.optionRef : undefined}
                    errorRef={this.errorRef}
                    pendingRef={this.pendingRef}
                    onRerender={(rerender) => {
                        this.rerender = rerender;
                    }}
                />
            </ConfigProvider>,
        );
        // 子类的额外绑定（wrapper 已进 DOM，捕获阶段能挡在表格容器之前）
        this.unbindWrapperRef.current = this.bindWrapperEvents(wrapper) ?? null;
        this.options.onStart?.(this.createRow());
    }

    validateValue(newValue?: V, oldValue?: V): ValidateValueResult | Promise<ValidateValueResult> {
        if (this.skipNextValidation.current) {
            this.skipNextValidation.current = false;
            return true;
        }
        const validated = runValidator(
            this.options.validator,
            newValue,
            this.createRow(),
            this.setError,
            this.setPending,
        );
        if (isPromiseLike(validated)) {
            // 异步校验：把 Promise 交给 vtable（它会等结果再决定退出还是留在编辑态，
            // 等待期间挡住重复触发）。业务回调也跟着延后到结果回来之后。
            return validated.then((passed) => {
                if (passed) this.commit(newValue, oldValue);
                return passed;
            });
        }
        // 校验通过才回调：ESC 与校验失败都提前 return 了，业务不会拿到「半截」的提交
        if (validated) this.commit(newValue, oldValue);
        return validated;
    }

    /** 校验通过后回调业务（异步校验时等结果回来才走） */
    private commit(value: V | undefined, previousValue?: V): void {
        // 程序化回填（setFields 写中当前编辑格）之后的那次「提交」不是用户输入，
        // 别让业务把它当成一次手工输入再查一遍接口。见 writeRow。
        if (this.suppressCommitRef.current) {
            this.suppressCommitRef.current = false;
            return;
        }
        this.options.onCommit?.(
            {
                value: value as V,
                option: this.optionRef.current as Record<string, unknown> | undefined,
                previousValue,
            },
            this.createRow(),
        );
    }

    getValue(): V {
        return this.valueRef.current as V;
    }

    onEnd(): void {
        // 先把收尾钩子给业务（此时表格与行下标还都在）
        this.options.onEnd?.(this.createRow());
        this.rerender = null;
        // ESC 监听挂在 window 上，必须在这里解绑：留着的话编辑都结束了它还拦着 ESC，
        // 用户就再也关不掉弹窗了
        this.unbindEscapeRef.current?.();
        this.unbindEscapeRef.current = null;
        // 子类绑在 wrapper 上的监听同理：wrapper 下一个微任务就删了，但解绑仍然要做
        this.unbindWrapperRef.current?.();
        this.unbindWrapperRef.current = null;
        // 异步校验可能还在飞：结果回来时编辑器已经收工，写回会被下面的清空挡掉，
        // 这里把「校验中」一并复位，免得下次进来带着上一轮的提示
        this.pendingRef.current = false;
        this.endEditRef.current = null;
        this.tableRef.current = null;
        this.recordIndexRef.current = null;
        this.recordRef.current = undefined;
        this.editFieldRef.current = '';
        this.suppressCommitRef.current = false;
        this.optionRef.current = undefined;

        // ⚠️ wrapper / root 不能在这里同步清理。
        //
        // 表格卸载时 React 清理 effect → `table.release()`，而 BaseTable.release() 的最后
        // 会调 `editorManager.editingEditor.onEnd()`（见 `es/core/BaseTable.js:1060`）——
        // 整条链都在 React 的渲染 / 提交过程中。此刻再同步 unmount 另一个 root，React 会报
        // 「Attempted to synchronously unmount a root while React was already rendering」。
        //
        // 推到微任务里做：那时当前这次渲染已经结束（执行上下文已出 Render/Commit 阶段），
        // 卸载就不会跟 React 打架。闭包里拿的是这一轮的实例，用户很快再次编辑也不会误删新的。
        const root = this.root;
        const wrapper = this.wrapper;
        this.root = null;
        this.wrapper = null;
        queueMicrotask(() => {
            root?.unmount();
            wrapper?.remove();
        });
    }

    isEditorElement(target: HTMLElement): boolean {
        return this.wrapper?.contains(target) ?? false;
    }

    getInputElement(): HTMLElement {
        return this.wrapper!;
    }

    /**
     * 本行访问器。每次调用都新造一个，里面的 `record` / `recordIndex` 是**那一刻的快照**；
     * `setField` / `setFields` 走的是**创建时捕获的写回锚点**（见 EditSession），
     * 所以「弹窗选完再回填」这种跨事件、甚至编辑已经结束的场景也能写进去。
     *
     * ⚠️ 但不要长期持有（比如挂到全局变量上）：下一次编辑会覆盖锚点，
     * 旧访问器虽然不会写错行（按对象身份定位），却也写不回你期望的那一行。
     */
    protected createRow(): EditorRowAccessor {
        const record = this.recordRef.current;
        const session = this.sessionRef.current;
        return {
            record,
            recordIndex: this.recordIndexRef.current ?? session?.recordIndex ?? null,
            // editFieldRef 在 onStart 里就解析好了（早于 options.onStart），onEnd 也是先给回调再清空，
            // 所以四个钩子拿到的都是当列
            field: this.editFieldRef.current,
            getField: (field: string) => record?.[field],
            setField: (field: string, value: unknown) => this.writeRow([[field, value]], session),
            setFields: (fields: Record<string, unknown>) =>
                this.writeRow(
                    Object.entries(fields).filter(([, value]) => value !== undefined),
                    session,
                ),
            endEdit: () => this.endEditRef.current?.(),
        };
    }

    /**
     * 把字段写回本行。
     *
     * 走 `table.changeCellValueByRecord` 而不是直接改 record 对象：它会照常派发
     * `change_cell_value`，页面 onCellValueChange 因此能拿到并同步自己的 records
     * （见 GridTable.tsx 的 change_cell_value 处理）—— 直接改对象的话，数组引用没变，
     * 页面不会重渲染，改完只有表格自己知道。
     *
     * 逐列写时不刷新（autoRefresh: false），全部写完统一 refreshAfterSourceChange 一次：
     * 每次写都刷会把整表重绘好几遍。
     *
     * ⚠️ 写中的如果正是「用户正在编辑的那一格」，必须把输入框的值（valueRef）一起换掉：
     * vtable 结束编辑时（doExit）会把 `getValue()` 写回这一格，而 getValue 读的是
     * valueRef —— 不同步的话，「弹窗选完 → setFields → endEdit」最后又被输入框里的
     * 旧内容盖回去，只有这一格看着没变（其余列已经是新值），极难排查。
     *
     * ⚠️ 定位「哪一行」一律按**行对象身份**（resolveLiveRecordIndex），不用 onEnd 之后可能
     * 已经被清掉的下标：编辑被提前结束（回车、表格释放、缓存清理…）时下标是 null，
     * 但行对象还在数据源里，照样写得上；对象不在表里就放弃，绝不写到别的行。
     */
    private writeRow(
        entries: Array<[string, unknown]>,
        session?: EditSession | null,
    ): void {
        if (entries.length === 0) return;
        const record = session?.record ?? this.recordRef.current;
        const table = session?.table ?? this.tableRef.current;
        if (!record) return;
        const preferred = session?.recordIndex ?? this.recordIndexRef.current;
        const recordIndex = table ? resolveLiveRecordIndex(table, record, preferred) : null;
        if (!table || recordIndex === null || table.isReleased) {
            // 行已经不在表里（或表格已释放）：只能改对象，界面不会跟着变，但不会串行
            Object.assign(record, Object.fromEntries(entries));
            return;
        }
        let touchedEditingCell = false;
        entries.forEach(([field, value]) => {
            table.changeCellValueByRecord(
                recordIndex,
                field,
                (value ?? null) as string | number | null,
                {autoRefresh: false},
            );
            if (field === this.editFieldRef.current) {
                this.valueRef.current = value ?? null;
                touchedEditingCell = true;
            }
        });
        table.refreshAfterSourceChange?.();
        // 同步了输入框的值就刷一下，别让界面上的控件还显示旧内容
        if (touchedEditingCell) {
            // 这次回填让「值变了」，随后的 endEdit 会走一次 commit —— 那不是用户输入，吞掉
            this.suppressCommitRef.current = true;
            this.rerender?.();
        }
    }
}

// ─── AntdInputEditor ─────────────────────────────────────────────────────────

export class AntdInputEditor extends BaseAntdEditor<string> {
    private props: AntdInputEditorProps;

    constructor(props: AntdInputEditorProps = {}, options: EditorOptions<string> = {}) {
        super(options);
        this.props = props;
    }

    /** 渲染成 Input.Search 时按钮会挤占单元格宽度，把这块补回来 */
    protected extraWidth(): number {
        return this.props.onSearch ? ADDON_WIDTH : 0;
    }

    /**
     * 只处理**输入法组词中的回车**（`isComposing` / keyCode 229）——那是「确认候选词」，
     * 表格不该把它当成「提交单元格」，否则一选词就退出编辑。挡一下传播，别的什么都不做。
     *
     * 正常回车**放行**：照旧由表格 `completeEdit` 提交退出（手工输入编码 + 回车必须能用）。
     * 「打开选择弹窗」只走搜索按钮，见下面 createControl 里对 onSearch 的包装。
     */
    protected bindWrapperEvents(wrapper: HTMLDivElement): (() => void) | undefined {
        const onSearch = this.props.onSearch;
        if (!onSearch) return undefined;
        const handler = (event: KeyboardEvent) => {
            if (event.key !== 'Enter') return;
            if (event.isComposing || event.keyCode === 229) {
                event.stopPropagation();
            }
        };
        wrapper.addEventListener('keydown', handler, true);
        return () => wrapper.removeEventListener('keydown', handler, true);
    }

    protected createControl(): ReactElement {
        const {onSearch, ...inputProps} = this.props;
        // 传了 onSearch 就换成 antd 的 Input.Search —— 普通 Input 没有 onSearch 事件，
        // 直接透传只会得到一个「永远不触发」的属性
        if (onSearch) {
            return createElement(Input.Search, {
                ...inputProps,
                allowClear: true,
                // ⚠️ 只有**点搜索按钮**才打开弹窗，回车和清空都不打开：
                // - 回车必须留给表格「提交并退出编辑」（用户要能手工输入编码后回车确认）；
                // - 清空（点 X）只是把内容抹掉，不该顺手弹一个选择框出来。
                // antd 把触发来源放在参数上：键盘是 event.type === 'keydown'，
                // 清空按钮是 info.source === 'clear'，搜索按钮两者都不是。
                onSearch: (
                    value: string,
                    event?: unknown,
                    info?: { source?: 'input' | 'clear' },
                ) => {
                    if (info?.source === 'clear') return;
                    const type = (event as { type?: string } | undefined)?.type;
                    if (type === 'keydown') return;
                    onSearch(value);
                },
            } as ComponentProps<typeof Input.Search>) as ReactElement;
        }
        return createElement(Input, {...this.props, allowClear: true}) as ReactElement;
    }

    protected toInitialValue(value: unknown): unknown {
        return !value ? '' : String(value);
    }
}

// ─── AntdInputNumberEditor ───────────────────────────────────────────────────

export class AntdInputNumberEditor extends BaseAntdEditor<number | null> {
    private props: AntdInputNumberEditorProps;

    constructor(
        props: AntdInputNumberEditorProps = {},
        options: EditorOptions<number | null> = {},
    ) {
        super(options);
        this.props = props;
    }

    protected createControl(): ReactElement {
        return createElement(InputNumber, {
            ...this.props,
            controls: false,
        }) as ReactElement;
    }

    protected toInitialValue(value: unknown): unknown {
        return toNumberOrNull(value);
    }
}

// ─── AntdSelectEditor：把数据值对齐到 options 的 value 类型 ──────────────────

/** 从 antd Select 的 options（含分组）里收集所有 value */
function collectOptionValues(options: unknown): unknown[] {
    if (!Array.isArray(options)) return [];
    const values: unknown[] = [];
    const walk = (list: unknown[]) => {
        list.forEach((item) => {
            if (!item || typeof item !== 'object') return;
            const option = item as { value?: unknown; options?: unknown };
            if (option.value !== undefined) values.push(option.value);
            if (Array.isArray(option.options)) walk(option.options);
        });
    };
    walk(options);
    return values;
}

/**
 * 把数据里的值对齐到 options 的 value 类型，业务侧不必关心两边类型是否一致：
 * 先全等匹配，再按字符串比较（数据可能是 '2'，而 options 里写的是 2，或反之）。
 * 找不到匹配、或 options 尚未加载时原样返回（antd 会退回显示原值本身）。
 */
function alignToOptionValue(value: unknown, options: unknown): unknown {
    const values = collectOptionValues(options);
    if (values.length > 0) {
        const exact = values.find((item) => item === value);
        if (exact !== undefined) return exact;
        const loose =
            value === null || value === undefined || value === ''
                ? undefined
                : values.find((item) => String(item) === String(value));
        if (loose !== undefined) return loose;
    }
    // 空值交给 antd 显示 placeholder；不在候选项里的值原样返回，不做类型转换
    if (value === null || value === undefined || value === '') return undefined;
    return value;
}

export class AntdSelectEditor extends BaseAntdEditor<unknown> {
    private props: AntdSelectEditorProps;

    constructor(props: AntdSelectEditorProps = {}, options: EditorOptions<unknown> = {}) {
        super(options);
        this.props = props;
    }

    protected createControl(): ReactElement {
        return createElement(Select, {
            showSearch: true,
            getPopupContainer: (trigger: HTMLElement) =>
                trigger.parentElement || document.body,
            ...this.props,
        }) as ReactElement;
    }

    protected toInitialValue(value: unknown): unknown {
        return alignToOptionValue(value, this.props.options);
    }

    /** Select 才有「选中的 option」这个概念，onCommit 拿它带出整行 */
    protected acceptsOption(): boolean {
        return true;
    }

    /** ESC 在下拉展开时是「关下拉」，不该顺带把编辑也取消掉 */
    protected shouldCancelOnEscape(wrapper: HTMLElement): boolean {
        return wrapper.querySelector('.ant-select-open') == null;
    }

    isEditorElement(target: HTMLElement): boolean {
        // antd Select 下拉弹层渲染在 wrapper 外，需额外判断
        return super.isEditorElement(target) || target.closest('.ant-select-dropdown') != null;
    }
}

// ─── AntdDatePickerEditor：日期值在「字符串」与「dayjs」之间转换 ──────────────

/**
 * 日期编辑器的 props。
 *
 * 在 antd `DatePicker` 的基础上多了一个 `valueFormat`。
 *
 * **表格里存的是日期字符串，控件要的是 dayjs**，两边转换由编辑器负责（业务不用管）：
 * - 进编辑：`toDayjs(单元格值)` —— 空值 / 后端的 `0001-01-01` 占位都会变成「没选」；
 * - 提交时：把 dayjs 按 `valueFormat`（默认 `DATE_FORMAT`）格式化成字符串，空则给空串。
 *
 * 要「日期 + 时间」就同时给 `showTime` 和 `valueFormat`（如 `'YYYY-MM-DD HH:mm:ss'`）——
 * 只给 `showTime` 的话写回表格的值会被截到日（默认格式只到天）。
 */
export type AntdDatePickerEditorProps = OmitControlled<
    ComponentProps<typeof DatePicker>
> & {
    /** 写回表格的日期格式，默认 `DATE_FORMAT`（YYYY-MM-DD） */
    valueFormat?: string;
};

export class AntdDatePickerEditor extends BaseAntdEditor<string> {
    private props: AntdDatePickerEditorProps;
    /** 面板是否展开：展开时 ESC 只该关面板，别顺带把编辑也取消掉 */
    private panelOpenRef: { current: boolean } = {current: false};

    constructor(
        props: AntdDatePickerEditorProps = {},
        options: EditorOptions<string> = {},
    ) {
        super(options);
        this.props = props;
    }

    protected createControl(): ReactElement {
        const {onOpenChange, valueFormat, ...dateProps} = this.props;
        // valueFormat 是本编辑器自己的参数（提交时格式化用），别透传给 antd
        void valueFormat;
        // 每次开始编辑都重置：上一次编辑结束时面板要是没关干净，别把状态带进来
        this.panelOpenRef.current = false;
        return createElement(DatePicker, {
            // 面板挂在单元格里（与 Select 一致），点面板不会被当成「点到别处」
            getPopupContainer: (trigger: HTMLElement) =>
                trigger.parentElement || document.body,
            ...dateProps,
            // 面板开合自己也要知道：ESC 在面板展开时是「关面板」
            onOpenChange: (open: boolean) => {
                this.panelOpenRef.current = open;
                onOpenChange?.(open);
            },
        }) as ReactElement;
    }

    protected toInitialValue(value: unknown): unknown {
        return toDayjs(value);
    }

    /**
     * 覆盖基类的 getValue：控件里是 dayjs，表格里要字符串。
     *
     * 这个返回值就是「写进单元格的值」—— edit-manager 在 completeEdit 里取它当
     * changedValue，也把它传给 validateValue，所以校验规则拿到的也是字符串。
     */
    getValue(): string {
        // 直接读 valueRef：基类 getValue 的返回类型是 V（这里即 string），
        // 而控件里存的其实是 dayjs，类型对不上，不能走 super.getValue()
        const value = this.valueRef.current as Dayjs | null | undefined;
        if (!value || !dayjs.isDayjs(value)) return '';
        return value.format(this.props.valueFormat ?? DATE_FORMAT);
    }

    /** 面板展开时 ESC 是「关面板」，不该顺带把编辑也取消掉 */
    protected shouldCancelOnEscape(): boolean {
        return !this.panelOpenRef.current;
    }

    isEditorElement(target: HTMLElement): boolean {
        // 面板默认挂在单元格内（见 getPopupContainer）；业务把它改挂到 body 时靠这个兜底
        return super.isEditorElement(target) || target.closest('.ant-picker-dropdown') != null;
    }
}
