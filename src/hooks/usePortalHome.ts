import { usePathname } from "next/navigation";

/** The portal the current page is in ("/admin" or "/accounts"), for pages that more than one portal shows. */
export function usePortalHome(): string {
  return `/${(usePathname() ?? "").split("/")[1]}`;
}
