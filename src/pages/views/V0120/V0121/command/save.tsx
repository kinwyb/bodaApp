import {SaveOutlined} from '@ant-design/icons';
import type {OrderInfoCommandFactory} from './types';

import {createPageTranslator} from '@/i18n';

const t = createPageTranslator("V0120_V0121");


export const saveCommand: OrderInfoCommandFactory = ({editing, loading, saving, save}) => ({
    key: 'save',
    label: t("保存"),
    icon: <SaveOutlined/>,
    permission: '编辑',
    disabled: !editing || loading || saving,
    menuCode: '6F0A5EA8-DA14-4606-8C9C-D2C0C1080CB0',
    onClick: () => {
        void save();
    },
});
