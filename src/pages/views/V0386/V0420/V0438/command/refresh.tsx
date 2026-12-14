import {ReloadOutlined} from '@ant-design/icons';
import {createPageTranslator} from '@/i18n';
import type {StyleListCommandFactory} from './types';

const t = createPageTranslator('V0386_V0420_V0438');

/** 刷新：按当前查询条件重查（旧站翻页 / 查询之外的唯一入口） */
export const refreshCommand: StyleListCommandFactory = ({reload, message}) => ({
    key: 'refresh',
    label: t('刷新'),
    icon: <ReloadOutlined/>,
    onClick: () => {
        void reload().catch((error: unknown) => {
            void message.error(error instanceof Error ? error.message : String(error));
        });
    },
});
