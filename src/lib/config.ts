// Public values: the anon key only allows what the database's row-level security allows.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? "https://axmamofelrnewhbtkwlu.supabase.co";
export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4";
export const CONTACT_WHATSAPP = "https://wa.me/13476613902";
export const SOURCE_URL = "https://github.com/ohthatgroup/car-service-fare-lookup";
/** Borough Park's sheet of Jan 1, 2027. Served from GitHub's copy so it opens outside the installed app, with a way back. */
export const BOROUGH_PARK_SHEET_PDF =
  "https://cdn.jsdelivr.net/gh/ohthatgroup/car-service-fare-lookup@main/docs/price-sheets/borough-park-2027-01-01.pdf";
/** The May 2023 sheets, still the ones for the other towns. */
export const PRICE_SHEET_PDF =
  "https://axmamofelrnewhbtkwlu.supabase.co/storage/v1/object/public/site-files/price-sheets-2023-05-22.pdf";
