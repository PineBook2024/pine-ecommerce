import { referenceCovers } from "@books/api-client";
export { referenceCovers };
export function ReferenceCover({
  slug,
  title,
}: {
  slug: string;
  title: string;
}) {
  const position = referenceCovers[slug];
  if (!position) return null;
  return (
    <span
      role="img"
      aria-label={title + " cover"}
      className="pine-reference-cover"
      style={{
        backgroundPosition: `${(position[0] / (1190 - 120)) * 100}% ${(position[1] / (1322 - 168)) * 100}%`,
      }}
    />
  );
}
