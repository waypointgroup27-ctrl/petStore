import { useId } from "react";
import { useFetcher } from "react-router";

import type { NewsletterResult } from "~/routes/api.newsletter";

export function NewsletterForm() {
  const fetcher = useFetcher<NewsletterResult>();
  const inputId = useId();
  const statusId = useId();
  const submitting = fetcher.state !== "idle";
  const result = fetcher.data;

  return (
    <fetcher.Form method="post" action="/api/newsletter" className="w-full" noValidate={false}>
      <label htmlFor={inputId} className="sr-only">
        Email address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id={inputId}
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="Email address"
          aria-describedby={statusId}
          aria-invalid={result?.ok === false ? true : undefined}
          className="border-on-inverse/60 text-on-inverse placeholder:text-on-inverse/60 focus-visible:outline-on-inverse h-12 flex-1 !rounded-[2px] !border !bg-transparent px-4 !text-base"
        />
        <button
          type="submit"
          disabled={submitting}
          className="bg-surface text-on-surface hover:bg-surface-secondary focus-visible:outline-on-inverse h-12 shrink-0 cursor-pointer rounded-[2px] px-6 text-[0.9375rem] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 motion-safe:transition-colors"
        >
          {submitting ? "Subscribing…" : "Subscribe"}
        </button>
      </div>
      <p
        id={statusId}
        role="status"
        aria-live="polite"
        className={`mt-3 min-h-5 text-sm ${result?.ok === false ? "text-on-inverse" : "text-on-inverse/85"}`}
      >
        {result?.message ?? ""}
      </p>
    </fetcher.Form>
  );
}
