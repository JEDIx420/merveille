"use client";
import {
  useRef,
  useEffect,
  useState,
  type SelectHTMLAttributes,
  type ReactNode,
} from "react";
import * as Popover from "@radix-ui/react-popover";
import { ChevronDown, ListFilter, X } from "lucide-react";
import styles from "./view-controls.module.css";

/** Keeps native keyboard/typeahead behavior while sharing one visual treatment. */
export function StudioSelect({
  children,
  caption,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { caption?: string }) {
  const field = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    // In browsers with customizable selects, Escape on an option bubbles to
    // Radix's document capture listener and the draft shortcut. Give the native
    // picker first dismissal, leaving its parent open and restoring field focus.
    const select = field.current;
    if (!select || !CSS.supports("appearance", "base-select")) return;
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        event.target instanceof HTMLOptionElement &&
        select.contains(event.target)
      ) {
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, []);
  const control = (
    <span className={styles.select}>
      <select ref={field} {...props}>
        {children}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </span>
  );
  return caption ? (
    <label>
      {caption}
      {control}
    </label>
  ) : (
    control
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
          align={icon ? "end" : "start"}
        >
          <div className={styles.heading}>
            {icon || <ListFilter size={16} aria-hidden="true" />}
            <strong>{label}</strong>
            <Popover.Close type="button" aria-label={`Close ${label}`}>
              <X size={16} />
            </Popover.Close>
          </div>
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
