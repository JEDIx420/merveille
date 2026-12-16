"use client";
import { StudioSelect } from "@/components/workspace/view-controls";
import { useState } from "react";
import {
  DragDropProvider,
  DragOverlay,
  useDraggable,
  useDroppable,
} from "@dnd-kit/react";
import { motion, useReducedMotion } from "motion/react";
import {
  GripVertical,
  CircleCheck,
  Circle,
  Clock3,
  UserRound,
} from "lucide-react";
import { useAppearance } from "@/components/experience/provider";
import { Avatar } from "./studio-controls";
import { formatBusinessDate } from "@/shared/config";
import styles from "./workspace.module.css";
import flow from "./task-flow.module.css";
import { taskPresentation } from "@/shared/task-presentation";
export function StudioBoard({
  items,
  columns,
  readOnly,
  canMove,
  move,
  open,
}: {
  items: any[];
  columns: string[][];
  readOnly: boolean;
  canMove: (t: any, s: string) => boolean;
  move: (t: any, s: string) => void;
  open: (t: any) => void;
}) {
  const [drag, setDrag] = useState<any>(null);
  const osReduce = useReducedMotion();
  const { appearance } = useAppearance();
  const reduce = osReduce || appearance.celebrations !== "full";
  return (
    <DragDropProvider
      onDragStart={(e) =>
        setDrag(items.find((t) => t.id === e.operation.source?.id))
      }
      onDragEnd={(e) => {
        const source = items.find((t) => t.id === e.operation.source?.id),
          target = String(e.operation.target?.id || "");
        if (!e.canceled && source && target && canMove(source, target))
          move(source, target);
        setDrag(null);
      }}
    >
      <div className={`${styles.board} ${flow.board}`}>
        {columns.map(([key, label]) => (
          <Column
            key={key}
            id={key}
            label={`${label} · ${items.filter((t) => t.status === key && (!t.parentTaskId || !items.some((p) => p.id === t.parentTaskId))).length}`}
            disabled={!drag || !canMove(drag, key)}
          >
            {items
              .filter(
                (t) =>
                  t.status === key &&
                  (!t.parentTaskId ||
                    !items.some((p) => p.id === t.parentTaskId)),
              )
              .map((t) => (
                <Card
                  key={t.id}
                  task={t}
                  childrenTasks={items.filter((c) => c.parentTaskId === t.id)}
                  columns={columns}
                  disabled={
                    readOnly ||
                    !columns.some(([s]) => s !== t.status && canMove(t, s))
                  }
                  canMove={canMove}
                  move={move}
                  open={open}
                />
              ))}
            {!items.some(
              (t) =>
                t.status === key &&
                (!t.parentTaskId ||
                  !items.some((p) => p.id === t.parentTaskId)),
            ) && <p className={styles.columnEmpty}>No tasks here</p>}
          </Column>
        ))}
      </div>
      <DragOverlay
        dropAnimation={
          reduce ? null : { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" }
        }
      >
        {drag && <div className={styles.dragPreview}>{drag.title}</div>}
      </DragOverlay>
    </DragDropProvider>
  );
}
function Column({
  id,
  label,
  disabled,
  children,
}: {
  id: string;
  label: string;
  disabled: boolean;
  children: React.ReactNode;
}) {
  const { ref, isDropTarget } = useDroppable({ id, disabled });
  return (
    <section
      ref={ref}
      className={styles.column}
      data-status={id}
      data-drop={isDropTarget}
      aria-label={label}
    >
      <h3>
        <span className={styles.statusDot} />
        {label}
      </h3>
      {children}
    </section>
  );
}
function Card({
  task: t,
  childrenTasks,
  columns,
  disabled,
  canMove,
  move,
  open,
}: any) {
  const { ref, handleRef, isDragging } = useDraggable({ id: t.id, disabled });
  const osReduce = useReducedMotion();
  const { appearance } = useAppearance();
  const reduce = osReduce || appearance.celebrations !== "full";
  return (
    <motion.article
      layout={!reduce}
      transition={{ layout: { duration: 0.22 } }}
      ref={ref}
      className={styles.card}
      data-dragging={isDragging}
    >
      <div className={styles.cardHeading}>
        <button className={styles.taskTitle} onClick={() => open(t)}>
          {t.title}
        </button>
        <button
          hidden={disabled}
          disabled={disabled}
          ref={handleRef}
          className={styles.dragHandle}
          aria-label={`Drag ${t.title}`}
        >
          <GripVertical size={16} />
        </button>
      </div>
      {t.projectName && (
        <small className={styles.projectChip}>{t.projectName}</small>
      )}
      {t.priority && (
        <span className={flow.priority} data-priority={t.priority}>
          {t.priority[0] + t.priority.slice(1).toLowerCase()}
        </span>
      )}
      <div className={styles.cardMeta}>
        <span className={styles.muted}>
          {taskPresentation(t).date
            ? formatBusinessDate(taskPresentation(t).date!)
            : "No due date"}
          {taskPresentation(t).dateRequested && (
            <small className={flow.hint}>Requested date</small>
          )}
        </span>
        <span className={flow.identity} title={taskPresentation(t).person}>
          {taskPresentation(t).person === "No person selected" ? (
            <UserRound size={15} aria-hidden="true" />
          ) : (
            <Avatar name={taskPresentation(t).person} />
          )}
          <span>
            {taskPresentation(t).person}
            {taskPresentation(t).requested && (
              <small className={flow.hint}>Awaiting manager</small>
            )}
          </span>
        </span>
      </div>
      {taskPresentation(t).requested && t.allowedActions?.assign && (
        <button
          className={flow.review}
          onClick={() => open({ ...t, target: "ASSIGN" })}
        >
          Review assignment
        </button>
      )}
      {!!childrenTasks?.length && (
        <div className={styles.boardChildren}>
          <small>
            {childrenTasks.filter((c: any) => c.status === "COMPLETED").length}/
            {childrenTasks.length} subtasks
          </small>
          {childrenTasks.map((c: any) => (
            <div key={c.id}>
              <button
                className={flow.complete}
                aria-label={`${c.status === "COMPLETED" ? "Reopen" : "Complete"} ${c.title}`}
                disabled={
                  !canMove(c, c.status === "COMPLETED" ? "TODO" : "COMPLETED")
                }
                onClick={() =>
                  move(c, c.status === "COMPLETED" ? "TODO" : "COMPLETED")
                }
              >
                {c.status === "COMPLETED" ? (
                  <CircleCheck size={16} />
                ) : c.status === "PENDING_ASSIGNMENT" ? (
                  <Clock3 size={16} />
                ) : (
                  <Circle size={16} />
                )}
              </button>
              <button onClick={() => open(c)}>{c.title}</button>
            </div>
          ))}
        </div>
      )}
      {!disabled && (
        <StudioSelect
          aria-label={`Move ${t.title}`}
          value={t.status}
          onChange={(e) => move(t, e.target.value)}
        >
          {columns
            .filter(([s]: string[]) => s === t.status || canMove(t, s))
            .map(([v, l]: string[]) => (
              <option value={v} key={v}>
                {l}
              </option>
            ))}
        </StudioSelect>
      )}
    </motion.article>
  );
}
