import { Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog } from "./ui";

/** Chrome on Android offers its install window through this event; Safari has no such thing. */
type InstallEvent = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> };

let installEvent: InstallEvent | null = null;
// It fires once, soon after the page loads, so listen before anything is rendered.
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installEvent = event as InstallEvent;
});

const GUIDES = {
  iphone: {
    title: "Pasang di iPhone",
    steps: [
      ["Buka di Safari", "Kalau sekarang di WhatsApp atau Instagram, buka dulu alamat ini di Safari."],
      ["Tekan Bagikan", "Ikon kotak dengan panah ke atas. Kalau tidak terlihat, tekan ⋯ dulu."],
      ["Pilih Tambah ke Layar Utama", "Gulir ke bawah kalau belum terlihat. Bahasa Inggris: Add to Home Screen."],
      ["Tekan Tambah", "Kalau ada pilihan Buka sebagai Aplikasi Web, biarkan menyala."],
    ],
  },
  android: {
    title: "Pasang di Android",
    steps: [
      ["Buka di Chrome", "Kalau sekarang di WhatsApp atau Instagram, buka dulu alamat ini di Chrome."],
      ["Tekan menu ⋮", "Tiga titik di kanan atas."],
      ["Pilih Tambahkan ke layar utama", "Di sebagian HP tulisannya Instal aplikasi."],
      ["Tekan Instal", "Ikon Dompet akan muncul di layar utama."],
    ],
  },
};

function phone(): keyof typeof GUIDES | null {
  const { userAgent, maxTouchPoints } = navigator;
  if (/Android/.test(userAgent)) return "android";
  // An iPad introduces itself as a Mac, but a Mac has no touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1))
    return "iphone";
  return null;
}

/** How to put the app on the home screen: only on a phone, until it is installed or closed. */
export function InstallHint() {
  const [hidden, setHidden] = useState(
    () =>
      localStorage.getItem("install-hint") === "closed" ||
      window.matchMedia("(display-mode: standalone)").matches,
  );
  const [reading, setReading] = useState(false);
  const hide = () => {
    localStorage.setItem("install-hint", "closed");
    setHidden(true);
  };
  useEffect(() => {
    window.addEventListener("appinstalled", hide);
    return () => window.removeEventListener("appinstalled", hide);
  }, []);

  const device = phone();
  if (hidden || !device) return null;
  const guide = GUIDES[device];
  const install = async () => {
    const event = installEvent;
    if (!event) return setReading(true);
    installEvent = null; // the browser allows each event to be used once
    if ((await event.prompt()).outcome === "accepted") hide();
  };
  return (
    <section className="notice install" aria-label={guide.title}>
      <Smartphone size={20} aria-hidden="true" />
      <p>Buka lebih cepat dari layar utama</p>
      <button type="button" className="button" onClick={install}>
        Pasang
      </button>
      <button type="button" className="icon-button" aria-label="Tutup petunjuk pasang" onClick={hide}>
        <X size={20} aria-hidden="true" />
      </button>
      {reading && (
        <Dialog title={guide.title} busy={false} onClose={() => setReading(false)}>
          <ol className="steps">
            {guide.steps.map(([label, hint], index) => (
              <li key={label}>
                <span className="step-number" aria-hidden="true">
                  {index + 1}
                </span>
                <span>
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </span>
              </li>
            ))}
          </ol>
          {device === "iphone" && (
            <p className="note">
              Saat pertama dibuka dari layar utama, kamu mungkin perlu masuk dengan Google lagi.
            </p>
          )}
        </Dialog>
      )}
    </section>
  );
}
