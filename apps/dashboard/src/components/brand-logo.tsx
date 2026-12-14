import Image from "next/image";

export function BrandLogo() {
  return (
    <span className="pine-logo-mark">
      <Image
        src="/brand/pine-book-logo.webp"
        alt=""
        width={240}
        height={105}
        priority
      />
    </span>
  );
}
