// The school or college this copy belongs to. Set per deployment; changes need a redeploy.
// Safe for the browser: none of this is secret.

const text = (value: string | undefined) => value?.trim() || "";

/** A file in /public ("/logo.svg") or a full https address. Anything else stops the build. */
export function parseLogoUrl(value: string | undefined): string {
  const url = text(value);
  if (!url) return "/logo.svg";
  if (!/^(\/(?!\/)|https:\/\/)/.test(url)) {
    throw new Error(`NEXT_PUBLIC_INSTITUTION_LOGO_URL must start with "/" or "https://", not "${url}"`);
  }
  return url;
}

const name = text(process.env.NEXT_PUBLIC_INSTITUTION_NAME);

export const BRAND = {
  name: name || "University ERP",
  /** Under the app's icon on a phone, where long names get cut off. */
  shortName: text(process.env.NEXT_PUBLIC_INSTITUTION_SHORT_NAME) || name || "Uni ERP",
  address: text(process.env.NEXT_PUBLIC_INSTITUTION_ADDRESS),
  logoUrl: parseLogoUrl(process.env.NEXT_PUBLIC_INSTITUTION_LOGO_URL),
};
