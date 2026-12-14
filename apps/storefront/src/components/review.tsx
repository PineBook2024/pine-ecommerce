import { ActionForm } from "./forms";
export function Review({ bookId }: { bookId: number }) {
  return (
    <section className="panel" style={{ marginTop: 48 }}>
      <h2>Share your reading experience</h2>
      <p>
        Reviews are available to verified purchasers and are moderated before
        publication.
      </p>
      <ActionForm
        endpoint={"books/" + bookId + "/reviews"}
        fields={[
          {
            name: "stars",
            label: "Rating (1–5)",
            type: "number",
            required: true,
          },
          {
            name: "review",
            label: "Your review",
            type: "textarea",
            required: true,
          },
        ]}
        label="Submit review"
      />
    </section>
  );
}
