import { Placement } from "@floating-ui/react";
import { Icon, IconName, Popup, Typography } from "@reearth/app/lib/reearth-ui";
import { useT } from "@reearth/services/i18n/hooks";
import { styled, useTheme } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { FC, ReactNode, useMemo } from "react";

type TooltipProps = {
  type: "experimental" | "custom";
  icon?: IconName;
  text?: string;
  offset?: number;
  iconColor?: string;
  placement?: Placement;
  width?: number;
  // Darker panel (and arrow) background: theme.bg[0] instead of theme.bg[2].
  darkBackground?: boolean;
  triggerComponent?: ReactNode;
  // Stretch the trigger to its parent's width (for full-width controls).
  extendTriggerWidth?: boolean;
};

const Tooltip: FC<TooltipProps> = ({
  type,
  icon,
  text,
  offset = 6,
  iconColor,
  placement,
  triggerComponent,
  width,
  darkBackground,
  extendTriggerWidth
}) => {
  const theme = useTheme();
  const background = darkBackground ? theme.bg[0] : theme.bg[2];
  const t = useT();

  const tooltipIcon: IconName | undefined = useMemo(
    () => (type === "experimental" ? ("flask" as const) : icon),
    [type, icon]
  );

  const tooltipText = useMemo(
    () =>
      type === "experimental"
        ? t(
            "This function is currently experimental and remains somewhat unstable."
          )
        : text,
    [type, text, t]
  );

  const trigger = useMemo(() => {
    if (triggerComponent) return triggerComponent;
    if (tooltipIcon) {
      return (
        <IconWrapper>
          <Icon
            icon={tooltipIcon}
            color={type === "experimental" ? theme.warning.weak : iconColor}
          />
        </IconWrapper>
      );
    }
    return <Typography size="footnote">TIPS</Typography>; // TODO: support tigger as text
  }, [triggerComponent, tooltipIcon, type, theme.warning.weak, iconColor]);

  return (
    <Popup
      offset={offset}
      placement={placement}
      trigger={trigger}
      triggerOnHover
      triggerOnFocus
      extendTriggerWidth={extendTriggerWidth}
      tooltip
      tooltipBackground={background}
    >
      <TipPanel width={width} background={background}>
        <Typography
          size="footnote"
          color={
            type === "experimental" ? theme.warning.weak : theme.content.strong
          }
          otherProperties={{
            whiteSpace: "pre-line"
          }}
        >
          {tooltipText}
        </Typography>
      </TipPanel>
    </Popup>
  );
};

export default Tooltip;

const IconWrapper = styled("div")(() => ({
  display: css.display.flex,
  justifyContent: css.justifyContent.center,
  alignItems: css.alignItems.center
}));

const TipPanel = styled("div", {
  shouldForwardProp: (prop) => prop !== "background"
})<{ width?: number; background: string }>(({ theme, width, background }) => ({
  maxWidth: width ? `${width}px` : "150px",
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  gap: theme.spacing.small,
  padding: `${theme.spacing.smallest}px ${theme.spacing.small}px`,
  background,
  color: theme.content.main,
  boxShadow: theme.shadow.tooltip,
  borderRadius: theme.radius.normal
}));
