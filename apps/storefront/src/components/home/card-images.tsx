"use client";
import { useState, type ReactNode } from "react";
import Image from "next/image";

export function CardImages({
  primary,
  secondary,
  children,
}: {
  primary?: { url: string; alt: string };
  secondary?: string;
  children: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="pine-card-images">
      {primary ? (
        <Image
          src={primary.url}
          alt={primary.alt}
          width={220}
          height={330}
          unoptimized
          className="pine-book-cover"
        />
      ) : (
        children
      )}
      {secondary && !failed ? (
        <Image
          src={secondary}
          alt=""
          width={220}
          height={330}
          unoptimized
          className="pine-book-cover pine-card-image-secondary"
          data-ready={ready}
          onLoad={() => setReady(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
    </div>
  );
}
