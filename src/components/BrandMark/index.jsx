// The Sydpro logo (public/brand/sydpro-electrical.png, wide), used wherever the brand shows. `size` is its height.

const ICON_URL = "/brand/sydpro-electrical.png";

export default function BrandMark({ size = 36, className = "" }) {
  return (
    <img
      src={ICON_URL}
      alt=""
      aria-hidden="true"
      height={size}
      className={`unit-logo ${className}`.trim()}
      style={{ height: size, width: "auto", display: "block", flexShrink: 0 }}
    />
  );
}
