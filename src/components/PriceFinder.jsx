import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PriceSearch from "./PriceSearch";
import { cityOptions, locationsForGrade, nearbyDepot } from "./priceFinderData";
import "./PriceFinder.css";

const PRODUCTS = { PE: "Polyethylene (PE)", PP: "Polypropylene (PP)", PVC: "PVC" };
const MODES = { Domestic: "Delivered to my city", "Ex-Depot": "Ex-depot (own transport)" };
const inr = (n) => "Rs " + Number(n).toLocaleString("en-IN");
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
});

function formattedDate(value) {
  const date = value && new Date(value);
  return date && !Number.isNaN(date.getTime()) ? dateFormat.format(date) : "";
}

export default function PriceFinder({ dataUrl = "/prices.json", quoteHref = "/contact", whatsapp }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [product, setProduct] = useState("PE");
  const [mode, setMode] = useState("Domestic");
  const [grade, setGrade] = useState("");
  const [location, setLocation] = useState("");
  const [city, setCity] = useState("");

  useEffect(() => {
    let active = true;
    const load = () => fetch(dataUrl + (dataUrl.includes("?") ? "&" : "?") + "t=" + Date.now(), { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(response.status);
        return response.json();
      })
      .then((next) => {
        if (!next?.meta?.sources || !Array.isArray(next.grades)) throw new Error("Invalid price file");
        if (active) { setData(next); setError(false); }
      })
      .catch(() => { if (active) setError(true); });
    load();
    const timer = window.setInterval(load, 600000);
    return () => { active = false; window.clearInterval(timer); };
  }, [dataUrl]);

  const productRows = useMemo(() => data?.grades.filter((row) => row.product === product) ?? [], [data, product]);
  const rows = useMemo(() => productRows.filter((row) => row.sale_type === mode), [productRows, mode]);
  const gradeOptions = useMemo(() => [...new Set(rows.map((row) => row.grade))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => ({ id: name, label: name })), [rows]);
  const locations = useMemo(() => locationsForGrade(rows, grade), [rows, grade]);
  const depot = useMemo(() => nearbyDepot(productRows.filter((row) => row.sale_type === "Ex-Depot"), grade, city),
    [productRows, grade, city]);
  const hit = locations.find((item) => item.id === location);
  const source = data?.meta.sources[product];
  const updatedDate = formattedDate(data?.meta.updated_at);
  const circularDate = source?.effective_from && (formattedDate(source.effective_from + " UTC") || source.effective_from);

  if (error && !data) return <div className="pf pf-error" role="alert">Prices are temporarily unavailable. Please contact us for the latest rates.</div>;
  if (!data) return <div className="pf">Loading prices…</div>;

  const price = hit ? (hit.prices.length === 1 ? inr(hit.prices[0]) :
    inr(hit.prices[0]) + " to " + inr(hit.prices[hit.prices.length - 1])) : "";
  const quoteMsg = hit
    ? encodeURIComponent(`Please quote ${PRODUCTS[product]} grade ${grade}, ${mode === "Domestic" ? "delivery to" : "ex-depot"} ${hit.label}. Listed price: ${price}/MT excluding GST. Circular ${source.circular_ref}, effective ${source.effective_from}. Please confirm current price and availability.`)
    : "";

  function chooseMode(next) {
    if (next === mode) return;
    setMode(next);
    setLocation("");
    if (!productRows.some((row) => row.sale_type === next && row.grade === grade)) setGrade("");
  }

  return (
    <section className="pf" aria-label="Polymer price finder">
      <div className="pf-heading">
        <h2>Find your polymer price</h2>
        {updatedDate && <p className="pf-updated">Last updated <time dateTime={data.meta.updated_at}>{updatedDate}</time></p>}
      </div>
      {error && <p className="pf-error" role="status">The latest price file could not be refreshed. Please confirm any displayed rate with our team.</p>}

      <p className="pf-group-label">Product</p>
      <div className="pf-tabs" aria-label="Product">
        {Object.entries(PRODUCTS).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={product === key} className={product === key ? "on" : ""}
            onClick={() => { if (product !== key) { setProduct(key); setGrade(""); setLocation(""); } }}>{label}</button>
        ))}
      </div>
      {circularDate && <p className="pf-circular">Price as per {product} Price Circular dated {circularDate}.</p>}

      <p className="pf-group-label">Supply type</p>
      <div className="pf-tabs" aria-label="Supply type">
        {Object.entries(MODES).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={mode === key} className={mode === key ? "on" : ""}
            onClick={() => chooseMode(key)}>{label}</button>
        ))}
      </div>
      <div className="pf-fields">
        <PriceSearch key={product + mode} label="Grade" placeholder="Type a grade code" options={gradeOptions} value={grade}
          onChange={(next) => { setGrade(next); setLocation(""); }} />
        <label className="pf-field">{mode === "Domestic" ? "Delivery location" : "Depot"}
          <select value={location} disabled={!locations.length} onChange={(event) => setLocation(event.target.value)}>
            <option value="">Select {mode === "Domestic" ? "location" : "depot"}…</option>
            {locations.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
      </div>

      {grade && (
        <div className="pf-depot">
          <PriceSearch label="Your city for depot suggestions" placeholder="Type and select your city" options={cityOptions}
            value={city} onChange={setCity} />
          <div aria-live="polite">
            {depot && <>
              <p><strong>Nearest {depot.partial ? "mapped " : ""}listed depot</strong> · {depot.label}</p>
              <p className="pf-note">{depot.distance < 1 ? "Mapped to the selected city area." :
                `About ${Math.round(depot.distance)} km by straight-line distance using locality centres.`} Confirm stock and dispatch with our team. <a href="https://www.geonames.org/export/" target="_blank" rel="noreferrer">Location data by GeoNames</a>.</p>
              <button className="pf-btn alt" type="button" onClick={() => { setMode("Ex-Depot"); setLocation(depot.id); }}>
                Show ex-depot price
              </button>
            </>}
            {city && !depot && <p role="status">No mapped depot is listed for this grade. Contact us to confirm dispatch options.</p>}
          </div>
        </div>
      )}

      {hit && source && (
        <div className="pf-result" aria-live="polite">
          <div className="pf-result-eyebrow">{hit.prices.length === 1 ? "LISTED PRICE" : "LISTED PRICE RANGE"}</div>
          <div className="pf-price">{price} <span>per MT</span></div>
          <div className="pf-sub">{PRODUCTS[product]} · {grade} · {hit.label}</div>
          <div className="pf-note">
            Excluding GST. Circular {source.circular_ref}, effective {source.effective_from}.
            {" "}Confirm the applicable rate, discounts and availability with our team.
          </div>
          <div className="pf-actions">
            <Link className="pf-btn" to={`${quoteHref}?q=${quoteMsg}`}>Request quote</Link>
            {whatsapp && <a className="pf-btn alt" target="_blank" rel="noreferrer"
              href={`https://wa.me/${whatsapp}?text=${quoteMsg}`}>WhatsApp</a>}
          </div>
        </div>
      )}
    </section>
  );
}
