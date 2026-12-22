"use client";

import * as Popover from "@radix-ui/react-popover";
import {
  CheckCircle2,
  ChevronDown,
  FolderPlus,
  Megaphone,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { useSession } from "../session";
import { hasCapability } from "@/server/auth/principal";
import styles from "./create-menu.module.css";

export function CreateMenu({ internal }: { internal: boolean }) {
  const { principal } = useSession();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const creating = useRef(false);
  const admin = hasCapability(principal, "ADMIN");
  const canPrepare = admin || hasCapability(principal, "MANAGER");
  const choices = [
    {
      allowed: internal,
      title: "Task",
      icon: CheckCircle2,
      color: "var(--studio-teal)",
      href: "/waiting",
      action: "new-task",
      description: "Private or shared with a project",
    },
    {
      allowed:
        admin || hasCapability(principal, "OWNER") || principal?.intakeAccess,
      title: "Project",
      icon: FolderPlus,
      color: "var(--studio-accent)",
      href: "/projects/new",
      description: "Set up a new project workspace",
    },
    {
      allowed: canPrepare,
      title: "Team announcement",
      icon: Megaphone,
      color: "var(--ui-warning)",
      href: "/notifications",
      action: "team-announcement",
      description: "Draft for the whole team, no project needed",
    },
  ].filter((choice) => choice.allowed);
  if (!choices.length) return null;
  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => {
        if (value) creating.current = false;
        setOpen(value);
      }}
    >
      <Popover.Trigger
        type="button"
        className={styles.trigger}
        aria-label="Create"
        title="Create"
        data-tour={canPrepare ? "announce" : "create"}
      >
        <Plus size={17} aria-hidden />
        <span>Create</span>
        <ChevronDown size={13} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={styles.menu}
          sideOffset={8}
          align="start"
          collisionPadding={10}
          aria-label="Create in this workspace"
          onCloseAutoFocus={(e) => {
            if (creating.current) e.preventDefault();
          }}
        >
          {choices.map(
            ({ title, href, action, icon: Icon, color, description }) => (
              <Link
                key={title}
                href={action ? href + "?action=" + action : href}
                aria-label={title}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  creating.current = true;
                  setOpen(false);
                  if (path === href && action) {
                    e.preventDefault();
                    // The shell can hydrate before Inbox or My Tasks. If no
                    // mounted composer handles this yet, use its arrival URL.
                    const unhandled = window.dispatchEvent(
                      new Event("workspace:" + action, { cancelable: true }),
                    );
                    if (unhandled) window.location.assign(e.currentTarget.href);
                  }
                }}
              >
                <span style={{ color }}>
                  <Icon size={18} aria-hidden />
                </span>
                <div>
                  <strong>{title}</strong>
                  <small>{description}</small>
                </div>
              </Link>
            ),
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
