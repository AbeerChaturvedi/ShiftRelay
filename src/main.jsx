import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRightLeft,
  Plus,
  RefreshCw,
  Search,
  Check,
  CornerUpLeft,
  ArrowRight,
  UserRound,
  X,
  Flag,
} from "lucide-react";
import "./style.css";

const filters = ["All", "Open", "Claimed", "Resolved"];
async function request(path = "", data, key) {
  const response = await fetch(
    "/api/items" + path,
    data
      ? {
          method: path ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
            ...(key ? { "Idempotency-Key": key } : {}),
          },
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  if (!data && response.headers.get("X-Has-More") === "true") {
    const offset = Number(new URLSearchParams(path).get("offset") || 0);
    return result.concat(await request("?offset=" + (offset + result.length)));
  }
  return result;
}
function Handoff({ item, act, busy }) {
  const { stage, title, details, priority, updatedAt, owner } = item;
  const urgent = priority === "Urgent";
  return (
    <article>
      <div className="meta">
        <span className={stage}>{stage}</span>
        {urgent && (
          <strong>
            <Flag size={14} fill="currentColor" />
            Urgent
          </strong>
        )}
        <time dateTime={updatedAt}>
          Updated{" "}
          {new Date(updatedAt).toLocaleString("en-GB", {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </time>
      </div>
      <h2>{title}</h2>
      <p>{details}</p>
      <footer>
        <small>
          <UserRound />
          {owner || "Unassigned"}
        </small>
        <button disabled={busy} onClick={() => act(item)}>
          {stage === "Open" ? (
            <>
              Claim <ArrowRight />
            </>
          ) : stage === "Claimed" ? (
            <>
              <Check /> Resolve
            </>
          ) : (
            <>
              <CornerUpLeft /> Reopen
            </>
          )}
        </button>
      </footer>
    </article>
  );
}
function Board() {
  const [items, setItems] = useState([]),
    [filter, setFilter] = useState("All"),
    [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [target, setTarget] = useState(null);
  const modal = useRef(null);
  const creation = useRef(null);
  async function sync(path, data) {
    setBusy(true);
    setError("");
    try {
      if (data) {
        if (!path && creation.current?.body !== JSON.stringify(data))
          creation.current = {
            body: JSON.stringify(data),
            key: crypto.randomUUID(),
          };
        const saved = await request(
          path,
          data,
          path ? null : creation.current.key,
        );
        creation.current = null;
        setItems((rows) => [saved, ...rows.filter((x) => x._id !== saved._id)]);
        modal.current.close();
        setFilter("All");
        setQuery("");
      } else setItems(await request());
    } catch (e) {
      setError(e.message || "Unable to reach the board.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    sync();
  }, []);
  function show(item) {
    creation.current = null;
    setTarget(item);
    setError("");
    modal.current.showModal();
  }
  function act(item) {
    if (item.stage === "Open") return show(item);
    sync("/" + item._id, {
      version: item.version,
      stage: item.stage === "Claimed" ? "Resolved" : "Open",
    });
  }
  function submit(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    if (target)
      sync("/" + target._id, {
        ...values,
        version: target.version,
        stage: "Claimed",
      });
    else sync("", values);
  }
  const shown = items.filter(
    (x) =>
      (filter === "All" || x.stage === filter) &&
      [x.title, x.details, x.owner]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const warning = error && <p role="alert">{error}</p>;
  return (
    <>
      <header>
        <div>
          <b>
            <ArrowRightLeft /> ShiftRelay
          </b>
          <button disabled={busy} onClick={() => sync()}>
            <RefreshCw /> Refresh
          </button>
        </div>
      </header>
      <main aria-busy={busy}>
        <section>
          <div>
            <label className="eyebrow">OPERATIONS</label>
            <h1>Shift handoffs</h1>
          </div>
          <button
            className="primary"
            disabled={busy}
            onClick={() => show(null)}
          >
            <Plus />
            New handoff
          </button>
        </section>
        <nav>
          <div>
            {filters.map((f) => (
              <button
                key={f}
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {f}{" "}
                <em>
                  {f === "All"
                    ? items.length
                    : items.filter((x) => x.stage === f).length}
                </em>
              </button>
            ))}
          </div>
          <label className="search">
            <Search />
            <input
              aria-label="Search handoffs"
              placeholder="Search handoffs"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </nav>
        {warning}
        <div className="grid">
          {shown.map((item) => (
            <Handoff key={item._id} {...{ item, act, busy }} />
          ))}
        </div>
        {!shown.length && !error && (
          <p role="status" className="empty">
            {busy
              ? "Loading…"
              : items.length
                ? "No matches. Try another search or status."
                : "No handoffs yet. Create one to get started."}
          </p>
        )}
      </main>
      <dialog
        aria-labelledby="handoff-title"
        ref={modal}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => modal.current.querySelector("form").reset()}
      >
        <form onSubmit={submit} key={target?._id || "new"}>
          <section>
            <h2 id="handoff-title">
              {target ? "Claim handoff" : "New handoff"}
            </h2>
            <button
              type="button"
              disabled={busy}
              aria-label="Close"
              onClick={() => modal.current.close()}
            >
              <X />
            </button>
          </section>
          {target ? (
            <>
              <p>{target.title}</p>
              <label>
                Your name
                <input name="owner" required maxLength="32" pattern=".*\S.*" />
              </label>
            </>
          ) : (
            <>
              <label>
                Title
                <input required name="title" maxLength="90" pattern=".*\S.*" />
              </label>
              <label>
                Context
                <textarea rows="4" name="details" maxLength="600" />
              </label>
              <label>
                Priority
                <select name="priority">
                  <option>Normal</option>
                  <option>Urgent</option>
                </select>
              </label>
            </>
          )}
          {warning}
          <button className="primary" disabled={busy}>
            {target ? "Confirm claim" : "Create handoff"}
          </button>
        </form>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Board />);
