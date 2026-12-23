import {
  useFloating,
  autoUpdate,
  offset,
  flip,
  shift,
  useClick,
  useDismiss,
  useInteractions,
  useHover,
  useFocus,
  safePolygon,
  arrow
} from "@floating-ui/react";
import { useCallback, useContext, useMemo, useRef, useState } from "react";

import { PopoverContext } from "./context";

import { PopupProps } from ".";

export const usePopover = ({
  placement = "bottom",
  open: controlledOpen,
  offset: offsetProps,
  shift: shiftProps,
  onOpenChange,
  triggerOnHover = false,
  triggerOnFocus = false
}: Omit<PopupProps, "children" | "trigger">) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);

  const isControlled = controlledOpen !== undefined;
  const arrowRef = useRef(null);

  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = useCallback(
    (newOpen: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(newOpen);
      }

      onOpenChange?.(newOpen);
    },
    [isControlled, onOpenChange]
  );

  const data = useFloating({
    placement,
    open,
    onOpenChange: setOpen,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(offsetProps),
      flip({
        crossAxis: placement.includes("-"),
        fallbackAxisSideDirection: "start"
      }),
      shift(shiftProps),
      arrow({ element: arrowRef })
    ]
  });

  const context = data.context;

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const hover = useHover(context, {
    enabled: triggerOnHover,
    handleClose: safePolygon()
  });

  const focus = useFocus(context, { enabled: triggerOnFocus });

  const interactions = useInteractions([hover, focus, click, dismiss]);

  return useMemo(
    () => ({
      open,
      setOpen,
      arrowRef,
      ...interactions,
      ...data
    }),
    [open, setOpen, interactions, data]
  );
};

export const usePopoverContext = () => {
  const context = useContext(PopoverContext);

  if (context === null) {
    throw new Error("Popover components must be wrapped in <Popover.Root />");
  }
  return context;
};
