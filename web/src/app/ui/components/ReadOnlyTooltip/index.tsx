import { Placement } from "@floating-ui/react";
import Tooltip from "@reearth/app/lib/reearth-ui/components/Tooltip";
import { styled } from "@reearth/services/theme";
import { FC, ReactNode } from "react";

export type ReadOnlyTooltipProps = {
  /** When false the children render unchanged, with no tooltip. */
  active: boolean;
  /** e.g. "Readers can't create projects. Ask an Owner or Admin." */
  text: string;
  placement?: Placement;
  width?: number;
  /** Stretch to the parent's width, for full-width buttons. */
  extendWidth?: boolean;
  children: ReactNode;
};

/**
 * Explains why a control is disabled for the user's role. Wraps the control
 * so the tooltip still opens on hover even though the control itself is
 * disabled and ignores pointer events. The wrapper is focusable and labelled
 * with the explanation, so keyboard users can reach it too (the tooltip opens
 * on focus); the control inside stays disabled.
 */
const ReadOnlyTooltip: FC<ReadOnlyTooltipProps> = ({
  active,
  text,
  placement = "bottom-start",
  width = 220,
  extendWidth,
  children
}) => {
  if (!active) return <>{children}</>;
  return (
    <Tooltip
      type="custom"
      text={text}
      placement={placement}
      width={width}
      extendTriggerWidth={extendWidth}
      triggerComponent={
        <TriggerWrapper
          extendWidth={extendWidth}
          tabIndex={0}
          aria-label={text}
          data-testid="read-only-tooltip-trigger"
        >
          {children}
        </TriggerWrapper>
      }
    />
  );
};

export default ReadOnlyTooltip;

const TriggerWrapper = styled("div", {
  shouldForwardProp: (prop) => prop !== "extendWidth"
})<{ extendWidth?: boolean }>(({ extendWidth }) => ({
  display: extendWidth ? "flex" : "inline-flex",
  width: extendWidth ? "100%" : undefined,
  cursor: "not-allowed"
}));
