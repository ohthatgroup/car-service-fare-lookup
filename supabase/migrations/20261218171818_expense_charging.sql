-- Charging a customer's car is a cost of its own, not Other.
alter table public.fl2_expenses drop constraint fl2_expenses_category_check;
alter table public.fl2_expenses add constraint fl2_expenses_category_check CHECK ((category = ANY (ARRAY['toll'::text, 'parking'::text, 'charging'::text, 'other'::text])));
