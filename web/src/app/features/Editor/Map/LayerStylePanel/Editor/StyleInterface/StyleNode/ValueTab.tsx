import { Icon } from "@reearth/app/lib/reearth-ui";
import { styled, useTheme } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { FC } from "react";

import { AppearanceField, StyleSimpleValue } from "../types";

import Field from "./Field";

type Props = {
  field: AppearanceField;
  value: StyleSimpleValue;
  editMode?: boolean;
  valueOptions?: { value: string; label: string }[];
  emptyWarning?: string;
  onUpdate: (value: StyleSimpleValue) => void;
};

const ValueTab: FC<Props> = ({
  field,
  value,
  editMode,
  valueOptions,
  emptyWarning,
  onUpdate
}) => {
  const theme = useTheme();
  return (
    <Wrapper>
      <Field
        field={field}
        value={value}
        editMode={editMode}
        options={valueOptions}
        onUpdate={onUpdate}
      />
      {emptyWarning && (value === undefined || value === "") && (
        <Warning>
          <Icon icon="warning" color={theme.warning.main} size="small" />
          {emptyWarning}
        </Warning>
      )}
    </Wrapper>
  );
};

export default ValueTab;

const Wrapper = styled("div")(({ theme }) => ({
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  gap: theme.spacing.smallest,
  minHeight: 28
}));

const Warning = styled("div")(({ theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.flexStart,
  gap: theme.spacing.smallest,
  color: theme.warning.main,
  fontSize: theme.fonts.sizes.footnote,
  ["& > svg"]: { flexShrink: 0, marginTop: 2 }
}));
