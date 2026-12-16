export function contextualHelp(path: string): string {
  if(path==="/finance")return "/help#commercial-history";
  if(path.startsWith("/enquiries"))return "/help#leads";
  if(path.includes("/onboarding"))return "/help#existing-handover";
  if(path.startsWith("/notifications"))return "/help#inbox";
  if(path.startsWith("/insights"))return "/help#work-insights";
  if(path.includes("/automations"))return "/help#automations";
  if(path.endsWith("/timeline"))return "/help#dependencies";
  if(path.startsWith("/waiting"))return "/help#tasks-create";
  if(path.includes("/drawings")||path.startsWith("/reviews"))return "/help#drawings";
  if(path.includes("/updates"))return "/help#updates";
  if(path==="/trash")return "/help#trash";
  if(path==="/profile")return "/help#profile";
  if(path.startsWith("/projects"))return "/help#projects";
  return "/help#first-day";
}
