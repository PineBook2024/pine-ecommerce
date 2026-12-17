import { NewCatalogBook } from "@/components/catalog-editor";
import { identity, api } from "@/lib/session";
import { redirect } from "next/navigation";
import Link from "next/link";
export default async function Create() {
  if (!(await identity())) redirect("/login");
  await api("seller/dashboard");
  return (
    <main className="book-studio studio-create">
      <Link className="studio-back" href="/seller/books">
        ← Book library
      </Link>
      <header className="studio-header">
        <div>
          <span className="studio-eyebrow">LET’S START YOUR NEXT CHAPTER</span>
          <h1>A new story starts here.</h1>
          <p>A few details now. A world of possibilities next.</p>
        </div>
        <span className="studio-private">Private draft</span>
      </header>
      <div className="studio-create-layout">
        <section className="studio-create-card">
          <div className="studio-card-title">
            <span className="studio-step-number">01</span>
            <div>
              <h2>The essentials</h2>
              <p>Introduce your book to its future readers.</p>
            </div>
          </div>
          <NewCatalogBook />
        </section>
        <aside className="studio-guide">
          <span className="studio-eyebrow">FROM IDEA TO BOOKSHELF</span>
          <h2>Your publishing journey</h2>
          <ol>
            <li>
              <strong>Start with your story</strong>
              <p>
                Add a title, author, and synopsis to create your private draft.
              </p>
            </li>
            <li>
              <strong>Make it your own</strong>
              <p>
                Choose editions, upload your cover and book files, and declare
                your rights.
              </p>
            </li>
            <li>
              <strong>Ready for readers</strong>
              <p>
                Review your checklist and send your finished book to our team.
              </p>
            </li>
          </ol>
          <div className="studio-guide-note">
            Take your time. Your book stays private until it has been reviewed
            and approved.
          </div>
        </aside>
      </div>
    </main>
  );
}
