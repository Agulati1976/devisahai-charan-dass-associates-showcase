import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type Supply = "Domestic" | "Ex-Depot";
type Source = { circular_ref: string; effective_from: string };
type Pdf = { id: string; name: string; uploaded_at: string };
type Sample = { grade: string; plant: string; location: string; state: string; price: number };
type Preview = {
  token: string;
  product: string;
  source: Source;
  previous: Source;
  prices: Record<Supply, number>;
  samples: Record<Supply, Sample>;
  excluded: number;
};

const modes: Supply[] = ["Domestic", "Ex-Depot"];
const amount = new Intl.NumberFormat("en-IN");

async function pricingFetch(action: string, body = new FormData()) {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session && "access_token" in session ? session.access_token : null;
  if (typeof token !== "string") throw new Error("Sign in as an admin to manage pricing.");
  const response = await fetch(`/dscda-api/prices-admin.php?action=${action}`, {
    method: "POST", credentials: "same-origin", body,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || "The pricing service is unavailable.");
  }
  return response;
}

async function pricingRequest<T>(action: string, body?: FormData): Promise<T> {
  return (await pricingFetch(action, body)).json();
}

export default function AdminPricing({ teamPortal = false }: { teamPortal?: boolean }) {
  const navigate = useNavigate();
  const [product, setProduct] = useState("PE");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, setPending] = useState<"preview" | "publish" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [access, setAccess] = useState<{ admin: boolean } | null>(null);
  const [files, setFiles] = useState<Pdf[]>([]);
  const [editors, setEditors] = useState<string[]>([]);
  const [teamEmail, setTeamEmail] = useState("");
  const [libraryPending, setLibraryPending] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [libraryNotice, setLibraryNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { session } } = await supabase.auth.getSession();
      if (teamPortal && !session) { if (active) navigate("/pricing-team/login", { replace: true }); return; }
      const role = await pricingRequest<{ admin: boolean }>("access");
      if (!active) return;
      setAccess(role);
      const [pdfs, team] = await Promise.all([pricingRequest<Pdf[]>("files"),
        role.admin ? pricingRequest<string[]>("team") : Promise.resolve([])]);
      if (active) { setFiles(pdfs); setEditors(team); }
    }
    load().catch((cause) => { if (active) setLibraryError(cause.message); });
    return () => { active = false; };
  }, [navigate, teamPortal]);

  async function libraryAction(action: () => Promise<void>) {
    setLibraryError("");
    setLibraryNotice("");
    setLibraryPending(true);
    try { await action(); }
    catch (cause) { setLibraryError(cause instanceof Error ? cause.message : "The request failed."); }
    finally { setLibraryPending(false); }
  }

  function changeAccess(email: string, operation: "add" | "remove") {
    return libraryAction(async () => {
      const body = new FormData();
      body.append("email", email);
      body.append("operation", operation);
      setEditors(await pricingRequest<string[]>("team", body));
      if (operation === "add") setTeamEmail("");
      setLibraryNotice(operation === "add" ? "Pricing access granted." : "Pricing access removed.");
    });
  }

  function resetPreview() {
    setPreview(null);
    setError("");
    setNotice("");
  }

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || pending) return;
    resetPreview();
    if (file.size > 5 * 1024 * 1024) {
      setError("Choose a PDF circular under 5 MB.");
      return;
    }
    setPending("preview");
    const body = new FormData();
    body.append("product", product);
    body.append("circular", file);
    try {
      setPreview(await pricingRequest<Preview>("preview", body));
      pricingRequest<Pdf[]>("files").then(setFiles).catch(() => {});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The circular could not be read.");
    } finally {
      setPending(null);
    }
  }

  async function publish() {
    if (!preview || pending) return;
    setPending("publish");
    setError("");
    const body = new FormData();
    body.append("token", preview.token);
    try {
      await pricingRequest<{ published: boolean }>("publish", body);
      setNotice(`${preview.product} prices effective ${preview.source.effective_from} are live.`);
      setPreview(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Prices could not be published.");
    } finally {
      setPending(null);
    }
  }

  if (teamPortal && !access) return <main className="mx-auto max-w-3xl p-6">
    <h1 className="text-2xl font-extrabold">Team pricing</h1>
    {libraryError ? <p role="alert" className="mb-4 text-destructive">{libraryError}</p> : <p role="status">Checking access…</p>}
    <Link className="underline" to="/pricing-team/login">Sign in with another account</Link>
  </main>;

  return (
    <div className={teamPortal ? "mx-auto max-w-3xl space-y-5 p-6" : "max-w-3xl space-y-5"}>
      <div>
        <h1 className="text-2xl font-extrabold text-foreground">Pricing</h1>
        <p className="mt-1 text-sm text-muted-foreground">Upload a Reliance price circular, review the extracted rates, then publish them to the Price Finder.</p>
        {teamPortal && <Button variant="outline" className="mt-3" onClick={async () => { await supabase.auth.signOut(); navigate("/pricing-team/login"); }}>Sign out</Button>}
      </div>
      <form onSubmit={inspect} className="space-y-4 rounded-xl border bg-card p-5">
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="pricing-product">Product</label>
          <select id="pricing-product" className="w-full rounded-md border bg-background p-2 sm:w-60" value={product}
            disabled={pending !== null} onChange={(event) => { setProduct(event.target.value); resetPreview(); }}>
            <option value="PE">Polyethylene (PE)</option>
            <option value="PP">Polypropylene (PP)</option>
            <option value="PVC">PVC</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium" htmlFor="pricing-pdf">Reliance price circular (PDF)</label>
          <input id="pricing-pdf" type="file" accept="application/pdf,.pdf" required disabled={pending !== null}
            className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-foreground"
            onChange={(event) => { setFile(event.target.files?.[0] ?? null); resetPreview(); }} />
        </div>
        <Button type="submit" disabled={!file || pending !== null}>
          {pending === "preview" ? "Reading circular…" : "Preview prices"}
        </Button>
      </form>

      {preview && (
        <section className="space-y-4 rounded-xl border bg-card p-5" aria-labelledby="pricing-preview">
          <div>
            <h2 id="pricing-preview" className="text-lg font-bold">Review {preview.product} prices</h2>
            <p className="text-sm">{preview.source.circular_ref} · Effective {preview.source.effective_from}</p>
            <p className="mt-1 text-sm text-muted-foreground">Currently published {preview.previous.circular_ref} · {preview.previous.effective_from}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {modes.map((mode) => {
              const sample = preview.samples[mode];
              return (
                <div key={mode} className="rounded-lg border p-3 text-sm">
                  <p className="font-semibold">{mode === "Domestic" ? "Delivered" : "Ex-depot"}</p>
                  <p>{amount.format(preview.prices[mode])} prices</p>
                  <p className="mt-2 text-muted-foreground">
                    {sample.grade} · {sample.location}{sample.state ? `, ${sample.state}` : ""}<br />
                    {sample.plant} · ₹{amount.format(sample.price)}/MT excluding GST
                  </p>
                </div>
              );
            })}
          </div>
          {preview.excluded > 0 && <p className="text-sm">{preview.excluded} prices have no location in the PDF and are excluded from this update.</p>}
          <Button type="button" disabled={pending !== null} onClick={publish}>
            {pending === "publish" ? "Publishing…" : `Publish ${preview.product} prices`}
          </Button>
        </section>
      )}
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg border bg-card p-3 text-sm">{notice} <a href="/prices" className="text-primary underline">Open Price Finder</a></p>}

      {access && <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="text-lg font-bold">Pricing PDFs</h2>
        <form onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const body = new FormData(form);
          void libraryAction(async () => {
            await pricingRequest<Pdf>("archive", body);
            form.reset();
            setFiles(await pricingRequest<Pdf[]>("files"));
            setLibraryNotice("Reference PDF uploaded.");
          });
        }} className="space-y-2">
          <label htmlFor="pricing-reference" className="block text-sm font-medium">Reference PDF</label>
          <input id="pricing-reference" name="circular" type="file" accept="application/pdf,.pdf" required className="block max-w-full text-sm" />
          <Button type="submit" variant="outline" disabled={libraryPending}>Upload reference PDF</Button>
        </form>
        {files.length > 0 && <ul className="divide-y text-sm">
          {files.map((pdf) => <li key={pdf.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>{pdf.name}</span>
            <Button type="button" variant="outline" size="sm" disabled={libraryPending} onClick={() => void libraryAction(async () => {
              const body = new FormData();
              body.append("id", pdf.id);
              const url = URL.createObjectURL(await (await pricingFetch("download", body)).blob());
              const link = document.createElement("a");
              link.href = url;
              link.download = pdf.name;
              link.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            })}>Download</Button>
          </li>)}
        </ul>}
      </section>}
      {access?.admin && <section className="space-y-3 rounded-xl border bg-card p-5">
        <h2 className="text-lg font-bold">Team upload access</h2>
        <p className="text-sm text-muted-foreground">Add a team member’s verified website account email and share the <Link className="text-primary underline" to="/pricing-team/login">team pricing sign-in</Link>.</p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void changeAccess(teamEmail, "add"); }}>
          <label className="text-sm font-medium">Team email
            <input type="email" required maxLength={254} value={teamEmail} onChange={(event) => setTeamEmail(event.target.value)}
              className="mt-1 block rounded-md border bg-background p-2" />
          </label>
          <Button type="submit" disabled={libraryPending}>Grant pricing access</Button>
        </form>
        <ul className="divide-y text-sm">{editors.map((email) => <li key={email} className="flex flex-wrap items-center justify-between gap-2 py-2">
          {email} <Button type="button" variant="outline" size="sm" disabled={libraryPending} onClick={() => void changeAccess(email, "remove")}>Remove access</Button>
        </li>)}</ul>
      </section>}
      {libraryError && <p role="alert" className="text-sm text-destructive">{libraryError}</p>}
      {libraryNotice && <p role="status" className="text-sm">{libraryNotice}</p>}
    </div>
  );
}
