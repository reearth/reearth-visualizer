import {
  useMergeRefs,
  FloatingPortal,
  FloatingFocusManager,
  Placement,
  OffsetOptions,
  ShiftOptions,
  FloatingArrow
} from "@floating-ui/react";
import { Button } from "@reearth/app/lib/reearth-ui";
import { styled, useTheme } from "@reearth/services/theme";
import {
  forwardRef,
  SyntheticEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type HTMLProps,
  type ReactNode
} from "react";

import { PopoverContext } from "./context";
import { usePopover, usePopoverContext } from "./hooks";

type TriggerProps = {
  children?: ReactNode;
  disabled?: boolean;
  extendWidth?: boolean;
};

const Trigger = forwardRef<HTMLElement, HTMLProps<HTMLElement> & TriggerProps>(
  function PopoverTrigger(
    { children, disabled, extendWidth, ...props },
    propRef
  ) {
    const context = usePopoverContext();
    const childrenRef =
      typeof children === "object" && children !== null && "ref" in children
        ? (children as { ref?: React.Ref<HTMLElement> }).ref
        : undefined;
    const ref = useMergeRefs([context.refs.setReference, propRef, childrenRef]);

    return (
      <TriggerWrapper
        disabled={disabled}
        extendWidth={extendWidth}
        ref={ref}
        aria-expanded={context.context.open ? "true" : "false"}
        aria-haspopup="true"
        {...context.getReferenceProps(props)}
      >
        {typeof children === "string" ? <Button title={children} /> : children}
      </TriggerWrapper>
    );
  }
);

const Content = forwardRef<
  HTMLDivElement,
  HTMLProps<HTMLDivElement> & {
    tooltip?: boolean;
    tooltipBackground?: string;
    ariaLabelledby?: string;
    ariaDescribedby?: string;
    dataTestid?: string;
  }
>(function Content(
  {
    style,
    tooltip,
    tooltipBackground,
    ariaLabelledby,
    ariaDescribedby,
    dataTestid,
    ...props
  },
  propRef
) {
  const { context: floatingContext, ...context } = usePopoverContext();

  const ref = useMergeRefs([context.refs.setFloating, propRef]);

  const theme = useTheme();

  if (!floatingContext.open) return null;

  return (
    <FloatingPortal>
      <FloatingFocusManager
        context={floatingContext}
        initialFocus={-1}
        modal={false}
      >
        <ContentWrapper
          ref={ref}
          style={{
            ...context.floatingStyles,
            ...style
          }}
          role={tooltip ? "tooltip" : "menu"}
          aria-labelledby={ariaLabelledby}
          aria-describedby={ariaDescribedby}
          data-testid={dataTestid}
          {...context.getFloatingProps(props)}
        >
          {tooltip && (
            <FloatingArrow
              ref={context.arrowRef}
              context={floatingContext}
              style={{
                fill: tooltipBackground ?? theme.bg[2]
              }}
              width={8}
              height={6}
            />
          )}

          {props.children}
        </ContentWrapper>
      </FloatingFocusManager>
    </FloatingPortal>
  );
});

export type PopupProps = {
  children?: ReactNode;
  trigger?: ReactNode;
  disabled?: boolean;
  triggerOnHover?: boolean;
  /** Also opens when focus moves into the trigger (keyboard users). */
  triggerOnFocus?: boolean;
  extendTriggerWidth?: boolean;
  extendContentWidth?: boolean;
  autoClose?: boolean;
  placement?: Placement;
  open?: boolean;
  offset?: OffsetOptions;
  shift?: ShiftOptions;
  nested?: boolean;
  tooltip?: boolean;
  // Arrow color for tooltips, matching the tooltip's background.
  tooltipBackground?: string;
  onOpenChange?: (open: boolean) => void;
  ariaLabelledby?: string;
  ariaDescribedby?: string;
  dataTestid?: string;
};

export const Popup = ({
  children,
  trigger,
  disabled,
  triggerOnHover,
  extendTriggerWidth,
  extendContentWidth,
  autoClose,
  tooltip,
  tooltipBackground,
  ariaLabelledby,
  ariaDescribedby,
  dataTestid,
  ...restOptions
}: PopupProps) => {
  const popover = usePopover({ ...restOptions, triggerOnHover });

  const handleAutoClose = useCallback(() => {
    if (autoClose && popover.open) {
      popover.setOpen(false);
    }
  }, [autoClose, popover]);

  const triggerRef = useRef<HTMLElement>(null);

  const [extendedWidth, setExtendedWidth] = useState(0);

  useEffect(() => {
    const currentTrigger = triggerRef.current;
    if (!currentTrigger) return;
    const observer = new ResizeObserver(() => {
      setExtendedWidth(currentTrigger.clientWidth ?? 0);
    });
    observer.observe(currentTrigger);
    return () => {
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerRef.current]);

  const contentStyle = useMemo(
    () => (extendContentWidth ? { width: extendedWidth } : {}),
    [extendContentWidth, extendedWidth]
  );

  const handleContentClick = useCallback(
    (e: SyntheticEvent) => {
      if (tooltip) {
        e.stopPropagation();
        return;
      }
      handleAutoClose();
    },
    [handleAutoClose, tooltip]
  );

  return (
    <PopoverContext.Provider value={{ ...popover, setOpen: popover.setOpen }}>
      <Trigger
        ref={triggerRef}
        disabled={disabled}
        extendWidth={extendTriggerWidth}
      >
        {trigger}
      </Trigger>
      <Content
        tooltip={tooltip}
        tooltipBackground={tooltipBackground}
        onClick={handleContentClick}
        style={contentStyle}
        ariaLabelledby={ariaLabelledby}
        ariaDescribedby={ariaDescribedby}
        dataTestid={dataTestid}
      >
        {children}
      </Content>
    </PopoverContext.Provider>
  );
};

const TriggerWrapper = styled("div", {
  shouldForwardProp: (prop) => prop !== "extendWidth"
})<{
  disabled?: boolean;
  extendWidth?: boolean;
}>(({ disabled, extendWidth }) => ({
  width: extendWidth ? "100%" : "fit-content",
  pointerEvents: disabled ? "none" : "auto"
}));

const ContentWrapper = styled("div")(({ theme }) => ({
  zIndex: theme.zIndexes.editor.popover
}));
