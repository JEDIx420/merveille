"use client";
import {
  Children,
  isValidElement,
  useId,
  useRef,
  useEffect,
  useState,
  type KeyboardEvent,
  type OptionHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown, ListFilter, Search, X } from "lucide-react";
import styles from "./view-controls.module.css";

type Choice = { value: string; label: string; disabled: boolean };
type PickerProps = Pick<
  SelectHTMLAttributes<HTMLSelectElement>,
  | "id"
  | "name"
  | "disabled"
  | "required"
  | "title"
  | "defaultValue"
  | "value"
  | "children"
  | "className"
  | "style"
  | "aria-label"
  | "aria-busy"
> & {
  caption?: string;
  editable?: boolean;
  placeholder?: string;
  "data-tour"?: string;
  onChange?: (event: { target: { value: string } }) => void;
};

function options(children: ReactNode) {
  const result: Choice[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement<OptionHTMLAttributes<HTMLOptionElement>>(child)) return;
    const { value, children: text, disabled, label } = child.props;
    const name = label || Children.toArray(text).join("").trim();
    result.push({
      label: name || String(value ?? ""),
      value: String(value ?? name),
      disabled: !!disabled,
    });
  });
  return result;
}

/** One app-owned listbox for pointer, touch, keyboard and searchable fields.
 * The trigger keeps focus while navigating. Forms retain native constraint
 * validation and FormData without invoking a platform option picker. */
export function StudioSelect({
  children,
  caption,
  value,
  defaultValue,
  name,
  onChange,
  required,
  disabled,
  editable,
  placeholder,
  ...props
}: PickerProps) {
  const id = useId();
  const wrapper = useRef<HTMLSpanElement>(null);
  const field = useRef<HTMLButtonElement | HTMLInputElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [container, setContainer] = useState<HTMLElement>();
  const [local, setLocal] = useState(defaultValue);
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState("");
  const [typing, setTyping] = useState(false);
  const choices = options(children);
  const selected =
    choices.find((c) => c.value === String(value ?? local)) ||
    choices.find((c) => !c.disabled);
  const current = editable ? String(value ?? "") : (selected?.value ?? "");
  const searchable = !editable && choices.length >= 8;
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? choices.filter((c) => c.label.toLowerCase().includes(needle))
    : choices;
  const enabled = shown.filter((c) => !c.disabled);
  const active = enabled.find((c) => c.value === cursor) || enabled[0];
  const activeId = active ? id + "-" + shown.indexOf(active) : undefined;
  const label =
    props["aria-label"] ||
    caption ||
    field.current?.labels?.[0]?.firstChild?.textContent?.trim() ||
    "Options";

  useEffect(() => {
    const form = field.current?.form;
    if (!form) return;
    const reset = () => {
      setLocal(defaultValue);
      setInvalid(false);
      setOpen(false);
    };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue]);
  useEffect(() => {
    if (!open || !activeId) return;
    const box = list.current;
    const row = document.getElementById(activeId);
    if (!box || !row) return;
    const bounds = box.getBoundingClientRect(),
      item = row.getBoundingClientRect();
    if (item.bottom > bounds.bottom)
      box.scrollTop += item.bottom - bounds.bottom;
    else if (item.top < bounds.top) box.scrollTop -= bounds.top - item.top;
  }, [open, activeId, query]);
  function show() {
    if (disabled) return;
    setContainer(wrapper.current?.closest("dialog") || undefined);
    setCursor(current);
    setQuery("");
    setTyping(false);
    setOpen(true);
  }
  function commit(next: string) {
    setInvalid(false);
    if (value === undefined) setLocal(next);
    onChange?.({ target: { value: next } });
  }
  function choose(choice: Choice) {
    if (choice.disabled) return;
    setOpen(false);
    field.current?.focus({ preventScroll: true });
    if (choice.value !== current) commit(choice.value);
  }
  const typeahead = useRef({ time: 0, text: "" });
  function handleKey(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
    const textInput = e.target instanceof HTMLInputElement;
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        field.current?.focus();
      }
      return;
    }
    if (e.key === "Enter" || (!textInput && e.key === " ")) {
      if (!open && textInput) return;
      e.preventDefault();
      e.stopPropagation();
      if (!open) show();
      else if (active && (!editable || typing)) choose(active);
      else setOpen(false);
      return;
    }
    if (
      ["ArrowDown", "ArrowUp"].includes(e.key) ||
      (!textInput && ["Home", "End"].includes(e.key))
    ) {
      e.preventDefault();
      e.stopPropagation();
      if (!open) show();
      const available = open ? enabled : choices.filter((c) => !c.disabled);
      if (!available.length) return;
      const index = available.findIndex(
        (c) => c.value === (open ? active?.value : current),
      );
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? available.length - 1
            : (index + (e.key === "ArrowDown" ? 1 : -1) + available.length) %
              available.length;
      setCursor(available[next].value);
      setTyping(true);
      return;
    }
    if (!textInput && e.key.length === 1 && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      const sequence =
        (now - typeahead.current.time < 650 ? typeahead.current.text : "") +
        e.key.toLowerCase();
      typeahead.current = { time: now, text: sequence };
      if (!open) show();
      if (searchable) {
        setQuery(sequence);
        search.current?.focus();
      } else {
        const match = choices.find(
          (c) => !c.disabled && c.label.toLowerCase().startsWith(sequence),
        );
        if (match) setCursor(match.value);
      }
    }
  }
  const shared = {
    ...props,
    role: "combobox",
    disabled,
    "aria-required": required,
    "aria-invalid": invalid || undefined,
    "aria-describedby": invalid ? id + "-error" : undefined,
    "aria-controls": open ? id : undefined,
    "aria-expanded": open,
    "aria-activedescendant": open ? activeId : undefined,
    "data-studio-select": "",
    "data-empty": !current,
    className: [styles.field, props.className].filter(Boolean).join(" "),
    onKeyDown: handleKey,
  };
  const control = (
    <span ref={wrapper} className={styles.select}>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Anchor asChild>
          {editable ? (
            <input
              {...shared}
              ref={(node) => {
                field.current = node;
              }}
              name={name}
              value={current}
              required={required}
              placeholder={placeholder}
              autoComplete="off"
              aria-autocomplete="list"
              onClick={() => {
                if (!open) show();
              }}
              onChange={(e) => {
                const text = e.target.value;
                commit(text);
                if (!open) show();
                setQuery(text);
                setTyping(false);
              }}
            />
          ) : (
            <button
              {...shared}
              ref={(node) => {
                field.current = node;
              }}
              type="button"
              value={current}
              aria-haspopup="listbox"
              onClick={() => (open ? setOpen(false) : show())}
            >
              <span>{selected?.label || placeholder || "Choose…"}</span>
            </button>
          )}
        </Popover.Anchor>
        <ChevronDown size={14} aria-hidden="true" />
        {!editable && (name || required) && (
          <input
            hidden
            tabIndex={-1}
            aria-hidden="true"
            type="text"
            name={name}
            autoComplete="off"
            value={current}
            onChange={() => {}}
            disabled={disabled}
            required={required}
            onInvalid={(event) => {
              event.preventDefault();
              setInvalid(true);
              field.current?.focus();
            }}
          />
        )}
        <Popover.Portal container={container}>
          <Popover.Content
            role="presentation"
            className={styles.picker}
            data-studio-picker=""
            sideOffset={6}
            collisionBoundary={container}
            collisionPadding={12}
            align="start"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              if (searchable && window.matchMedia("(pointer: fine)").matches)
                search.current?.focus({ preventScroll: true });
            }}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onEscapeKeyDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              field.current?.focus({ preventScroll: true });
            }}
            onInteractOutside={(event) => {
              if (wrapper.current?.contains(event.target as Node))
                event.preventDefault();
            }}
          >
            {searchable && (
              <div className={styles.find}>
                <Search size={15} aria-hidden="true" />
                <input
                  ref={search}
                  autoComplete="off"
                  type="text"
                  placeholder="Find an option…"
                  aria-label={"Search " + label}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls={id}
                  aria-expanded="true"
                  aria-activedescendant={activeId}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKey}
                />
              </div>
            )}
            <div
              id={id}
              role="listbox"
              ref={list}
              aria-label={label + " options"}
              className={styles.choices}
            >
              {shown.map((choice, index) => (
                <div
                  key={index}
                  id={id + "-" + index}
                  role="option"
                  aria-selected={choice.value === current}
                  aria-disabled={choice.disabled || undefined}
                  data-value={choice.value}
                  data-highlight={choice === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(choice)}
                >
                  <span>{choice.label}</span>
                  {choice.value === current && <Check size={15} aria-hidden />}
                </div>
              ))}
              {!shown.length && (
                <p role="status">
                  {editable ? "Type a new heading" : "No matching options"}
                </p>
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {invalid && (
        <small role="alert" id={id + "-error"}>
          Choose an option.
        </small>
      )}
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
  shortLabel,
  children,
  icon,
  open,
  onOpenChange,
  description,
}: {
  icon?: ReactNode;
  shortLabel?: string;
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
        data-short={shortLabel}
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
          collisionBoundary={container}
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
