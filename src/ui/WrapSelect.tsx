export type WrapOption = { value: string; label: string };

/**
 * A native picker whose choice shows in full, on as many lines as it needs: the name is drawn as text and the
 * picker lies over it, unseen, so a tap still opens the phone's own list.
 */
export function WrapSelect({ id, value, options, onChange, className = "", label }: {
  id?: string; value: string; options: readonly WrapOption[]; onChange: (value: string) => void; className?: string; label?: string;
}) {
  const shown = options.find(option => option.value === value)?.label ?? "";
  return (
    <span className={"relative block text-right wrap-anywhere text-pretty " + className}>
      <span aria-hidden="true">{shown}</span>
      <select id={id} aria-label={label} value={value} onChange={event => onChange(event.target.value)}
        className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0">
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </span>
  );
}
