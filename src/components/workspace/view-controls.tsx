"use client";
import {
  useRef,
  useState,
  type SelectHTMLAttributes,
  type ReactNode,
} from "react";
import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, X } from "lucide-react";
import styles from "./view-controls.module.css";

/** Keeps native keyboard/typeahead behavior while sharing one visual treatment. */
export function StudioSelect({
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={styles.select}>
      <select {...props}>{children}</select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );
}
export function ToolPopover({
  label,
  children,
  icon,
  open,
  onOpenChange,
  description,
}: {
  icon?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  description?: string;
  label: string;
  children: ReactNode;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | undefined>();
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setContainer(trigger.current?.closest("dialog") || undefined);
        onOpenChange?.(next);
      }}
    >
      <Popover.Trigger
        ref={trigger}
        type="button"
        className={styles.trigger}
        aria-label={label}
        title={icon ? label : undefined}
        data-icon={!!icon}
      >
        {icon}
        <span>{label}</span>
        {!icon && <ChevronDown size={14} aria-hidden="true" />}
      </Popover.Trigger>
      <Popover.Portal container={container}>
        <Popover.Content
          aria-label={description || label}
          className={styles.popover}
          sideOffset={8}
          collisionPadding={16}
          align="start"
        >
          <div className={styles.heading}>
            <strong>{label}</strong>
            <Popover.Close aria-label={`Close ${label}`}>
              <X size={16} />
            </Popover.Close>
          </div>
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
