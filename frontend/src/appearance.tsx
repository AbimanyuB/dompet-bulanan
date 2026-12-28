import { Moon, Palette, Sun } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { Dialog } from "./ui";

// The hues match the data-accent rules in styles.css.
const ACCENTS = [
  { key: "mint", label: "Mint", hue: 168 },
  { key: "sky", label: "Langit", hue: 240 },
  { key: "lavender", label: "Lavender", hue: 295 },
  { key: "rose", label: "Mawar", hue: 5 },
  { key: "peach", label: "Persik", hue: 50 },
];
const MODES = [
  { key: "light", label: "Terang", icon: Sun },
  { key: "dark", label: "Gelap", icon: Moon },
];

/** Light or dark mode and the color theme, saved on this device. */
export function useAppearance() {
  const root = document.documentElement;
  const [mode, setMode] = useState(root.dataset.theme!);
  const [accent, setAccent] = useState(root.dataset.accent!);
  useEffect(() => {
    root.dataset.theme = mode;
    root.dataset.accent = accent;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", getComputedStyle(document.body).backgroundColor);
  }, [root, mode, accent]);
  return {
    mode,
    accent,
    chooseMode: (next: string) => {
      localStorage.setItem("theme", next);
      setMode(next);
    },
    chooseAccent: (next: string) => {
      localStorage.setItem("accent", next);
      setAccent(next);
    },
  };
}

export type Appearance = ReturnType<typeof useAppearance>;

export function AppearanceButton({ appearance }: { appearance: Appearance }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="icon-button"
        aria-label="Ubah tampilan"
        title="Ubah tampilan"
        onClick={() => setOpen(true)}
      >
        <Palette size={20} aria-hidden="true" />
      </button>
      {open && (
        <Dialog title="Tampilan" busy={false} onClose={() => setOpen(false)}>
          <fieldset className="swatches">
            <legend>Mode</legend>
            {MODES.map(({ key, label, icon: Icon }) => (
              <label key={key}>
                <input
                  type="radio"
                  name="mode"
                  checked={appearance.mode === key}
                  onChange={() => appearance.chooseMode(key)}
                />
                <Icon size={24} aria-hidden="true" />
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset className="swatches">
            <legend>Warna</legend>
            {ACCENTS.map(({ key, label, hue }) => (
              <label key={key}>
                <input
                  type="radio"
                  name="accent"
                  checked={appearance.accent === key}
                  onChange={() => appearance.chooseAccent(key)}
                />
                <i style={{ "--h": hue } as CSSProperties} aria-hidden="true" />
                {label}
              </label>
            ))}
          </fieldset>
        </Dialog>
      )}
    </>
  );
}
