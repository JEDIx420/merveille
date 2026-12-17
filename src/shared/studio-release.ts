// Public label shared by the session response and the installed app.
export const STUDIO_RELEASE = "2026.12.17.5";
// Stamp every Worker build, including hotfixes with the same visible label.
export const STUDIO_BUILD = process.env.NEXT_PUBLIC_STUDIO_BUILD || STUDIO_RELEASE;
