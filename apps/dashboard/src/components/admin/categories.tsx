"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Image from "next/image";
import { ApiError, request, type Category } from "@books/api-client";
import { Button } from "@/components/ui/button";
import "./categories.css";

export function AdminCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugChanged, setSlugChanged] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [formError, setFormError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    const result = await request<{ data: Category[] }>(
      "/api",
      "admin/categories",
      { signal },
    );
    setCategories(result.data);
    setLoaded(true);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => load(controller.signal))
      .catch((error) => {
        if (!controller.signal.aborted) setNotice(message(error));
      });
    return () => controller.abort();
  }, [load]);
  function message(error: unknown) {
    return error instanceof ApiError
      ? [error.message, ...Object.values(error.fields).flat()].join(" ")
      : error instanceof Error
        ? error.message
        : "Please try again.";
  }
  function open(category: Category | null) {
    setEditing(category);
    setName(category?.name ?? "");
    setSlug(category?.slug ?? "");
    setSlugChanged(!!category);
    setFormError("");
    setFormKey((value) => value + 1);
    dialog.current?.showModal();
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setFormError("");
    let saved = false;
    try {
      const result = await request<{ data: Category }>(
        "/api",
        editing ? `admin/categories/${editing.id}` : "admin/categories",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify({
            name: name.trim(),
            slug,
            description: form.get("description"),
            icon: form.get("icon"),
            sort_order: Number(form.get("sort_order")),
            active: form.has("active"),
            show_on_home: form.has("show_on_home"),
            remove_image: form.has("remove_image"),
          }),
        },
      );
      saved = true;
      setEditing(result.data);
      const image = form.get("image") as File;
      if (image?.size) {
        const body = new FormData();
        body.set("image", image);
        await request("/api", `admin/categories/${result.data.id}/image`, {
          method: "POST",
          body,
        });
      }
      await load();
      dialog.current?.close();
      setNotice(
        "Category saved. Website, mobile and seller options use the same category list.",
      );
    } catch (error) {
      setFormError(
        `${saved ? "Category saved, but the image or refresh failed. You can retry without creating another category. " : ""}${message(error)}`,
      );
      if (saved) await load().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }
  async function remove(category: Category) {
    if (
      busy ||
      !window.confirm(
        `Delete “${category.name}”? It will disappear from the website, mobile app and seller dropdown. Existing book records will be preserved.`,
      )
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      await request("/api", `admin/categories/${category.id}`, {
        method: "DELETE",
      });
      await load();
      setNotice("Category deleted.");
    } catch (error) {
      setNotice(message(error));
    } finally {
      setBusy(false);
    }
  }
  const visible = categories.filter((category) =>
    `${category.name} ${category.slug}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <section className="category-manager">
      <header className="category-manager-header">
        <div>
          <span>BOOKS / CATALOG</span>
          <h1>Categories</h1>
          <p>
            One category list for your website, mobile app and seller book
            editor.
          </p>
        </div>
        <Button onClick={() => open(null)} disabled={busy}>
          Add category +
        </Button>
      </header>
      <div className="category-manager-summary">
        <div>
          <strong>{categories.length}</strong>
          <span>Total categories</span>
        </div>
        <div>
          <strong>
            {categories.filter((category) => category.active).length}
          </strong>
          <span>Active</span>
        </div>
        <div>
          <strong>
            {
              categories.filter(
                (category) => category.active && category.show_on_home,
              ).length
            }
          </strong>
          <span>On home pages</span>
        </div>
      </div>
      {notice ? (
        <p role="status" className="category-manager-notice">
          {notice}
        </p>
      ) : null}
      <div className="category-manager-toolbar">
        <label>
          Search categories
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or slug…"
          />
        </label>
        <Button
          variant="outline"
          onClick={() =>
            void load().catch((error) => setNotice(message(error)))
          }
          disabled={busy}
        >
          Refresh
        </Button>
      </div>
      <div className="category-manager-table">
        <table>
          <thead>
            <tr>
              <th>Category</th>
              <th>Slug</th>
              <th>Order</th>
              <th>Visibility</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((category) => (
              <tr key={category.id}>
                <td>
                  <div className="category-manager-identity">
                    {category.image_url ? (
                      <Image
                        src={`/api/admin/categories/${category.id}/image?v=${encodeURIComponent(category.image_url)}`}
                        alt=""
                        width={54}
                        height={54}
                        unoptimized
                      />
                    ) : (
                      <span className="category-manager-placeholder">
                        {category.name.slice(0, 1)}
                      </span>
                    )}
                    <div>
                      <strong>{category.name}</strong>
                      <small>{category.description || "No description"}</small>
                    </div>
                  </div>
                </td>
                <td>{category.slug}</td>
                <td>{category.sort_order}</td>
                <td>
                  <span
                    className={`category-manager-status ${category.active ? "is-active" : ""}`}
                  >
                    {category.active
                      ? category.show_on_home
                        ? "Website + mobile home"
                        : "Catalog only"
                      : "Hidden"}
                  </span>
                </td>
                <td>
                  <div className="category-manager-actions">
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => open(category)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      className="category-manager-delete"
                      onClick={() => void remove(category)}
                    >
                      Delete
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length ? (
          <p className="category-manager-empty">
            {!loaded
              ? notice
                ? "Categories could not be loaded. Use Refresh to retry."
                : "Loading categories…"
              : search
                ? "No matching categories."
                : "Add your first category to get started."}
          </p>
        ) : null}
      </div>
      <dialog
        ref={dialog}
        className="category-manager-dialog"
        aria-labelledby="category-editor-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <header>
          <h2 id="category-editor-title">
            {editing ? "Edit category" : "Add category"}
          </h2>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Close
          </Button>
        </header>
        <form key={formKey} onSubmit={(event) => void save(event)}>
          <fieldset disabled={busy}>
            <label>
              Category name
              <input
                required
                maxLength={100}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (!slugChanged)
                    setSlug(
                      event.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-|-$/g, ""),
                    );
                }}
              />
            </label>
            <label>
              Slug
              <input
                required
                maxLength={100}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                value={slug}
                onChange={(event) => {
                  setSlug(event.target.value);
                  setSlugChanged(true);
                }}
              />
              <small>Used in category links. Example: children</small>
            </label>
            <label className="category-manager-wide">
              Description
              <textarea
                name="description"
                maxLength={250}
                defaultValue={editing?.description ?? ""}
                placeholder="A short line for the category card"
              />
            </label>
            <label>
              Icon
              <select name="icon" defaultValue={editing?.icon ?? "book"}>
                {["book", "star", "sun", "gift", "leaf", "tag"].map((icon) => (
                  <option key={icon} value={icon}>
                    {icon}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Display order
              <input
                name="sort_order"
                type="number"
                min={0}
                max={10000}
                required
                defaultValue={editing?.sort_order ?? categories.length}
              />
            </label>
            <label className="category-manager-wide">
              Category image
              <input name="image" type="file" accept=".jpg,.jpeg,.png,.webp" />
              <small>
                JPG, PNG or WebP · up to 5 MB · 100–4000 pixels. Shared by
                website and mobile.
              </small>
            </label>
            {editing?.image_url ? (
              <label className="category-manager-check">
                <input name="remove_image" type="checkbox" />
                Remove current image
              </label>
            ) : null}
            <label className="category-manager-check">
              <input
                name="active"
                type="checkbox"
                defaultChecked={editing?.active ?? true}
              />
              Active / available to sellers
            </label>
            <label className="category-manager-check">
              <input
                name="show_on_home"
                type="checkbox"
                defaultChecked={editing?.show_on_home ?? true}
              />
              Show on website and mobile home
            </label>
            {formError ? (
              <p
                role="alert"
                className="category-manager-error category-manager-wide"
              >
                {formError}
              </p>
            ) : null}
            <Button type="submit" className="category-manager-wide">
              {busy ? "Saving…" : "Save category"}
            </Button>
          </fieldset>
        </form>
      </dialog>
    </section>
  );
}
