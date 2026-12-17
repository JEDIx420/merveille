// A build choice shared by Next.js and the Worker. Never read this from a
// request, organization record, user preference or browser storage.
export const directDelivery = process.env.NEXT_PUBLIC_STUDIO_DELIVERY === "direct";

export function commercialRoute(path: string) {
  return /^\/(?:api\/)?(?:finance|invoices|admin\/commercial-mode|projects\/[^/]+\/(?:finance|clearance))(?:\/|$)/i.test(path);
}
