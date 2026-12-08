/**
 * Host half of the image-format-fix bundle. All behavior lives in the Client
 * module, which repairs image uploads in the browser before they reach the
 * Host, so this entry only makes the bundle installable.
 */

/** No Host-side behavior; the Client module owns the repair. */
export function apply() {}
