import { Search } from "./icons";

export function SearchField({ value, onChange, placeholder, label, onEnter }: {
  value: string; onChange: (value: string) => void; placeholder: string; label: string; onEnter?: () => void;
}) {
  return (
    <div className="mb-4 flex min-h-9 items-center gap-1.5 rounded-[0.625rem] bg-fill px-2">
      <Search className="size-4 text-label-2" />
      <input
        type="search"
        aria-label={label}
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter" && onEnter) { event.preventDefault(); onEnter(); } }}
        placeholder={placeholder}
        maxLength={250}
        autoComplete="off"
        enterKeyHint="go"
        className="min-h-9 flex-1 bg-transparent text-body outline-none placeholder:text-label-2"
      />
    </div>
  );
}
