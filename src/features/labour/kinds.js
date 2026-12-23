// The category kind that is quoted but never stocked: labour and other services.

/** A product category of this kind is quoted, not stocked. */
export const isUnstockedKind = (kind) => kind === "service";
