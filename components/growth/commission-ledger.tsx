"use client";
import Link from "next/link";
import {
  calculateCommission,
  type growthReport,
  type RevenueInput,
  type GrowthRecord,
} from "@/lib/growth/model";
import { useFinancialMoney } from "@/lib/hooks/use-financial-privacy";
export type LedgerFilters = {
  search: string;
  status: string;
  transactionType: string;
  sort: string;
  ledgerFrom: string;
  ledgerTo: string;
};
export const EMPTY_LEDGER: LedgerFilters = {
  search: "",
  status: "",
  transactionType: "",
  sort: "recent",
  ledgerFrom: "",
  ledgerTo: "",
};
export function CommissionLedger({
  data,
  filters,
  onChange,
  onReview,
  onPage,
  contactNames,
}: {
  data: ReturnType<typeof growthReport> & { canEdit: boolean };
  filters: LedgerFilters;
  onChange: (next: LedgerFilters) => void;
  onReview: (row: GrowthRecord<RevenueInput>) => void;
  onPage: (page: number) => void;
  contactNames: Record<string, string>;
}) {
  const money = useFinancialMoney();
  const field = (key: keyof LedgerFilters, value: string) =>
    onChange({ ...filters, [key]: value });
  return (
    <section className="growth-ledger">
      <header>
        <div>
          <h2>Transactions & commissions</h2>
          <p>
            {data.recordCount} matching{" "}
            {data.recordCount === 1 ? "record" : "records"}
          </p>
        </div>
      </header>
      <div className="growth-ledger-toolbar">
        <label className="growth-ledger-search">
          Search
          <input
            type="search"
            aria-label="Search commission records"
            placeholder="Property or reference"
            maxLength={200}
            value={filters.search}
            onChange={(e) => field("search", e.target.value)}
          />
        </label>
        <label>
          Status
          <select
            aria-label="Commission status"
            value={filters.status}
            onChange={(e) => field("status", e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="potential">Potential</option>
            <option value="pending">Under contract</option>
            <option value="closed">Confirmed closed</option>
            <option value="canceled">Canceled</option>
          </select>
        </label>
        <label>
          Type
          <select
            aria-label="Transaction type filter"
            value={filters.transactionType}
            onChange={(e) => field("transactionType", e.target.value)}
          >
            <option value="">All types</option>
            {[
              "buyer",
              "seller",
              "rental",
              "commercial-sale",
              "commercial-lease",
              "other",
            ].map((t) => (
              <option key={t} value={t}>
                {t.replaceAll("-", " ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort
          <select
            aria-label="Sort commission records"
            value={filters.sort}
            onChange={(e) => field("sort", e.target.value)}
          >
            <option value="recent">Recently updated</option>
            <option value="closing-asc">Closing date · earliest</option>
            <option value="closing-desc">Closing date · latest</option>
            <option value="net-desc">Net commission · highest</option>
            <option value="net-asc">Net commission · lowest</option>
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            aria-label="Commission closing date from"
            value={filters.ledgerFrom}
            max={filters.ledgerTo || undefined}
            onChange={(e) => field("ledgerFrom", e.target.value)}
          />
        </label>
        <label>
          To
          <input
            type="date"
            aria-label="Commission closing date to"
            value={filters.ledgerTo}
            min={filters.ledgerFrom || undefined}
            onChange={(e) => field("ledgerTo", e.target.value)}
          />
        </label>
        <button type="button" onClick={() => onChange(EMPTY_LEDGER)}>
          Clear filters
        </button>
      </div>
      <p className="growth-ledger-help">
        Ledger filters apply to these records and their CSV export. Performance
        totals above remain period-wide. Moving a Pipeline card never confirms
        commission or payment.
      </p>
      {!data.records.length ? (
        <p className="growth-ledger-empty">
          No transactions match this view. Adjust your filters or record a
          transaction.
        </p>
      ) : (
        <div className="growth-table-scroll">
          <table className="growth-ledger-table" role="table">
            <thead>
              <tr>
                <th>Property & relationship</th>
                <th>Type / status</th>
                <th>Gross</th>
                <th>Net</th>
                <th>Closing date</th>
                <th>Payment</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.records.map((row) => {
                const p = row.payload,
                  c = calculateCommission(p),
                  date = p.actualCloseDate ?? p.expectedCloseDate;
                return (
                  <tr key={row.id}>
                    <td data-label="Property & relationship">
                      <strong>{p.propertyAddress}</strong>
                      <small>{p.reference}</small>
                      <small className="growth-mobile-transaction-meta">
                        {p.transactionType.replaceAll("-", " ")} ·{" "}
                        {p.status === "pending"
                          ? "Under contract"
                          : p.status === "closed"
                            ? "Confirmed closed"
                            : p.status}{" "}
                        · {p.paymentStatus}
                      </small>
                      {p.contactId && (
                        <Link href={`/dashboard/contacts/${p.contactId}`}>
                          {contactNames[p.contactId] ??
                            "Open associated contact"}
                        </Link>
                      )}
                    </td>
                    <td data-label="Type / status">
                      <span>{p.transactionType.replaceAll("-", " ")}</span>
                      <small
                        className={`growth-ledger-status growth-ledger-status--${p.status}`}
                      >
                        {p.status === "pending"
                          ? "Under contract"
                          : p.status === "closed"
                            ? "Confirmed closed"
                            : p.status}
                      </small>
                    </td>
                    <td data-label="Gross">{money(c.grossCents)}</td>
                    <td data-label="Net">
                      <strong>{money(c.netCents)}</strong>
                    </td>
                    <td data-label="Closing date">
                      {date ? (
                        <time dateTime={date}>
                          {new Date(date + "T12:00:00Z").toLocaleDateString(
                            "en-US",
                            { month: "short", day: "numeric", year: "numeric" },
                          )}
                        </time>
                      ) : (
                        "Date needed"
                      )}
                      <small>{p.actualCloseDate ? "Actual" : "Expected"}</small>
                    </td>
                    <td data-label="Payment">
                      {p.paymentStatus.replaceAll("-", " ")}
                    </td>
                    <td>
                      <button
                        type="button"
                        disabled={!data.canEdit}
                        onClick={() => onReview(row)}
                        aria-label={`Review transaction ${p.reference}`}
                      >
                        Review transaction
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {data.pages > 1 && (
        <nav aria-label="Commission records pages">
          <button
            disabled={data.page <= 1}
            onClick={() => onPage(data.page - 1)}
          >
            Previous
          </button>
          <span>
            {data.page} / {data.pages}
          </span>
          <button
            disabled={data.page >= data.pages}
            onClick={() => onPage(data.page + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
