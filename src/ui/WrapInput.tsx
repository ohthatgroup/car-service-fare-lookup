import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from "react";

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange" | "rows"> & {
  value: string;
  onChange: (value: string) => void;
  /** Return finishes the entry: this runs, else the keyboard goes down. */
  onDone?: () => void;
};

/**
 * A one-line text entry that grows onto more lines as a long name goes in, so the whole name stays in view while
 * it's typed and after. Return never adds a line.
 */
export function WrapInput({ value, onChange, onDone, onKeyDown, className = "", ...rest }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const fit = () => {
      box.style.height = "auto";
      box.style.height = box.scrollHeight + "px";
    };
    fit();
    // A narrower or wider row lays the name out again.
    if (typeof ResizeObserver === "undefined" || !box.parentElement) return;
    const watch = new ResizeObserver(fit);
    watch.observe(box.parentElement);
    return () => watch.disconnect();
  }, [value]);
  return (
    <textarea
      {...rest}
      ref={ref}
      rows={1}
      value={value}
      enterKeyHint="done"
      onChange={event => onChange(event.target.value.replace(/[\r\n]+/g, " "))}
      onKeyDown={event => {
        onKeyDown?.(event);
        if (event.key !== "Enter" || event.defaultPrevented) return;
        event.preventDefault();
        if (onDone) onDone();
        else event.currentTarget.blur();
      }}
      className={"block resize-none overflow-hidden bg-transparent outline-none placeholder:text-label-3 wrap-anywhere " + className}
    />
  );
}
