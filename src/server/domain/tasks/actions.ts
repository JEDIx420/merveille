import { UserPrincipal, hasCapability } from "@/server/auth/principal";
export function taskActions(actor: UserPrincipal, task: any, archived = false) {
  const manager = hasCapability(actor, "MANAGER", task.project_id);
  const active =
    !task.trashed_at &&
    !archived &&
    !["COMPLETED", "CANCELLED"].includes(task.status);
  const worker = manager || task.assignee_user_id === actor.id;
  const ownRequest = active && task.creator_user_id === actor.id &&
    task.status === "PENDING_ASSIGNMENT" && !task.assignee_user_id;
  return {
    followUp: ownRequest && !manager && !!task.manager_name,
    withdrawRequest: ownRequest && !task.snag_id && !task.change_request_id &&
      !task.unblocks_count && !task.unresolved_dependencies,
    trash:
      !archived &&
      !task.trashed_at &&
      !task.snag_id &&
      !task.change_request_id &&
      (manager ||
        (task.creator_user_id === actor.id &&
          task.status === "PENDING_ASSIGNMENT" &&
          !task.assignee_user_id)),
    start: active && worker && !task.unresolved_dependencies && ["TODO", "BLOCKED"].includes(task.status),
    complete:
      active &&
      worker &&
      !task.unresolved_dependencies &&
      ["TODO", "IN_PROGRESS", "BLOCKED"].includes(task.status),
    block: active && worker && ["TODO", "IN_PROGRESS"].includes(task.status),
    reopen: !archived && manager && task.status === "COMPLETED",
    assign: active && manager,
    deadline: active && manager && task.status !== "PENDING_ASSIGNMENT",
    cancel: active && manager,
    edit: !archived && task.status !== "CANCELLED",
  };
}
