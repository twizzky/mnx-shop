-- Orders: add stopdesk_location and clean the human-readable items summary.
--
-- Background:
--   * checkout has always tried to write `stopdesk_location`, but the column
--     was never created, so the insert fell back to folding "Stopdesk: ..."
--     and "Notes: ..." into the `items` text.
--   * `items` is what the courier prints on the parcel label as the product
--     description. It was built as "Name x1 — 2,300 DZD", so the price showed
--     up on the label next to the amount field (i.e. twice).
--
-- New orders no longer include prices (see src/pages/Checkout.jsx) and store
-- the stopdesk + notes in their own columns. This migration backfills and
-- cleans the rows created before that.

-- 1. The column checkout needs.
alter table public.orders add column if not exists stopdesk_location text;

-- 2. Recover the stopdesk label that was folded into `items`.
update public.orders
set stopdesk_location = btrim(
  substring(items from '(?:^|\n)[[:space:]]*Stopdesk:[[:space:]]*([^\r\n]+)')
)
where stopdesk_location is null
  and items ~ '(^|\n)[[:space:]]*Stopdesk:';

-- 3. Recover notes folded into `items` when the notes column is empty.
update public.orders
set notes = btrim(
  substring(items from '(?:^|\n)[[:space:]]*Notes:[[:space:]]*([^\r\n]+)')
)
where (notes is null or btrim(notes) = '')
  and items ~ '(^|\n)[[:space:]]*Notes:';

-- 4. Strip prices and the folded Stopdesk/Notes lines from `items`.
--    Prices are preserved in order_items.price and orders.total.
update public.orders
set items = btrim(
  regexp_replace(
    regexp_replace(
      regexp_replace(items, '[[:space:]]*[—–-][[:space:]]*[0-9][0-9.,]*[[:space:]]*DZD', '', 'g'),
      '(^|\n)[[:space:]]*(Stopdesk|Notes):[^\r\n]*', '\1', 'g'
    ),
    '\n{3,}', E'\n\n', 'g'
  ),
  E' \t\r\n'
)
where items ~ 'DZD|(^|\n)[[:space:]]*(Stopdesk|Notes):';

-- 5. Tidy stray blank lines left by the removals above.
update public.orders
set items = btrim(items, E' \t\r\n')
where items is not null;
