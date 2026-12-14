"use client";
import { AnimateInput, AnimateCheckbox } from "@/components/ui/animated";
import * as Accordion from "@animate-ui/react/primitives/radix-ui/accordion";

import {
  useCallback,
  useEffect,
  useOptimistic,
  useRef,
  useTransition,
  type ChangeEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShopIcon } from "./home/icon";
type Props = {
  values: Record<string, string>;
  categories: { slug: string; name: string }[];
};
export function CatalogFilters({ values, categories }: Props) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  const [selection, setSelection] = useOptimistic(values);
  useEffect(() => {
    if (search.current && document.activeElement !== search.current)
      search.current.value = values.q ?? "";
  }, [values.q]);
  useEffect(() => () => clearTimeout(timer.current), []);
  function apply() {
    clearTimeout(timer.current);
    if (!form.current) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("cursor");
    for (const key of [
      "q",
      "format",
      "category",
      "language",
      "territory",
      "currency",
      "sort",
    ])
      params.delete(key);
    for (const [key, value] of new FormData(form.current)) {
      const text = String(value).trim();
      if (text) params.set(key, text);
      else params.delete(key);
    }
    startTransition(() =>
      router.replace("/books" + (params.size ? "?" + params : ""), {
        scroll: false,
      }),
    );
  }
  function change(event: ChangeEvent<HTMLFormElement>) {
    if (event.target instanceof HTMLInputElement && event.target.name === "q") {
      clearTimeout(timer.current);
      timer.current = setTimeout(apply, 450);
    }
  }
  const choose = useCallback(
    (name: string, value: string, checked: boolean) => {
      clearTimeout(timer.current);
      const params = new URLSearchParams(window.location.search);
      params.delete("cursor");
      if (checked) params.set(name, value);
      else params.delete(name);
      if (search.current?.value.trim())
        params.set("q", search.current.value.trim());
      else params.delete("q");
      startTransition(() => {
        setSelection((current) => ({
          ...current,
          [name]: checked ? value : "",
        }));
        router.replace("/books" + (params.size ? "?" + params : ""), {
          scroll: false,
        });
      });
    },
    [router, setSelection],
  );
  const select = (
    name: string,
    label: string,
    options: [string, string][],
    fallback = "",
  ) => (
    <fieldset className="pine-filter-options" key={values[name] ?? fallback}>
      <legend className="pine-sr-only">{label}</legend>
      {options
        .filter(([value]) => value !== "")
        .map(([value, title]) => (
          <label key={value}>
            <AnimateCheckbox
              name={name}
              value={value}
              checked={(selection[name] ?? fallback) === value}
              onCheckedChange={(checked) =>
                choose(name, value, checked === true)
              }
            />
            <span>{title}</span>
          </label>
        ))}
    </fieldset>
  );
  const sections = [
    {
      title: "Book Format",
      active: !!values.format,
      field: select("format", "Format", [
        ["", "All formats"],
        ["epub", "eBook (EPUB)"],
        ["pdf", "eBook (PDF)"],
        ["paperback", "Paperback"],
        ["hardcover", "Hardcover"],
        ["audiobook", "Audiobook"],
      ]),
    },
    {
      title: "Subjects",
      active: !!values.category,
      field: select("category", "Category", [
        ["", "All categories"],
        ...categories.map(
          (category) => [category.slug, category.name] as [string, string],
        ),
      ]),
    },
    {
      title: "Language",
      active: !!values.language,
      field: select("language", "Language", [
        ["", "All languages"],
        ["en", "English"],
        ["fr", "French"],
        ["es", "Spanish"],
        ["de", "German"],
        ["it", "Italian"],
        ["pt", "Portuguese"],
        ["ur", "Urdu"],
        ["ar", "Arabic"],
        ["hi", "Hindi"],
        ["zh", "Chinese"],
        ["ja", "Japanese"],
      ]),
    },
    {
      title: "Territory",
      active: values.territory === "CA",
      field: select(
        "territory",
        "Territory",
        [
          ["US", "United States"],
          ["CA", "Canada"],
        ],
        "US",
      ),
    },
    {
      title: "Currency",
      active: values.currency === "CAD",
      field: select(
        "currency",
        "Currency",
        [
          ["USD", "USD"],
          ["CAD", "CAD"],
        ],
        "USD",
      ),
    },
    {
      title: "Sort by",
      active: values.sort === "oldest",
      field: select(
        "sort",
        "Sort by",
        [
          ["newest", "Newest"],
          ["oldest", "Oldest"],
        ],
        "newest",
      ),
    },
  ];
  return (
    <aside
      className="pine-catalog-sidebar pine-auto-sidebar"
      aria-label="Book filters"
      aria-busy={pending}
    >
      <div className="pine-auto-filter-heading">
        <h2>Filter books</h2>
        <Link
          href="/books"
          onClick={() => {
            clearTimeout(timer.current);
            if (search.current) search.current.value = "";
          }}
        >
          Clear all
        </Link>
      </div>
      <form
        ref={form}
        method="get"
        action="/books"
        onChange={change}
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <label className="pine-auto-search">
          <span className="pine-sr-only">Title, author or ISBN</span>
          <ShopIcon name="search" size={17} />
          <AnimateInput
            ref={search}
            type="search"
            name="q"
            defaultValue={values.q}
            maxLength={200}
            placeholder="Search books, authors or ISBN"
          />
        </label>
        <Accordion.Root
          key={sections
            .filter((section) => section.active)
            .map((section) => section.title)
            .join("|")}
          type="multiple"
          defaultValue={sections
            .filter((section) => section.active)
            .map((section) => section.title)}
        >
          {sections.map((section) => (
            <Accordion.Item
              key={section.title}
              value={section.title}
              className="pine-auto-filter-section"
            >
              <Accordion.Header style={{ margin: 0 }}>
                <Accordion.Trigger className="pine-motion-accordion-trigger">
                  {section.title}
                  <ShopIcon name="chevron" size={15} />
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content>{section.field}</Accordion.Content>
            </Accordion.Item>
          ))}
        </Accordion.Root>
      </form>
      {pending && (
        <p role="status" className="pine-filter-updating">
          <span />
          Updating books…
        </p>
      )}
    </aside>
  );
}
