"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { Download, Share, WifiOff } from "lucide-react";
import { Button, Dialog } from "./ui";
import { Wordmark } from "@/components/wordmark";
import { BRAND_CONFIG } from "@/shared/config";
import { useSession } from "./session";
import styles from "./studio-app.module.css";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
const AppContext = createContext({ installed: false, open: () => {} });

export function StudioAppProvider({ children }: { children: React.ReactNode }) {
  const { principal, issue, refresh, updateAvailable } = useSession();
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [show, setShow] = useState(false);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)");
    const update = () => setInstalled(standalone.matches ||
      !!(navigator as Navigator & { standalone?: boolean }).standalone);
    const connection = () => setOffline(!navigator.onLine);
    const offer = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const done = () => {
      setInstalled(true);
      setShow(false);
      setPrompt(null);
    };
    update();
    connection();
    standalone.addEventListener("change", update);
    window.addEventListener("appinstalled", done);
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      // Browser installation still works if registration is disabled by policy.
      void navigator.serviceWorker.register("/studio-worker.js", { updateViaCache: "none" })
        .catch(() => console.warn("Workspace connection recovery is unavailable."));
    }
    return () => {
      standalone.removeEventListener("change", update);
      window.removeEventListener("appinstalled", done);
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    setPrompt(null);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") setShow(false);
      else setNotice("You can add this app later from the browser menu.");
    } catch {
      setNotice("Use your browser menu to add this app.");
    }
  }

  return (
    <AppContext.Provider value={{ installed, open: () => { setNotice(""); setShow(true); } }}>
      {children}
      {offline && <div className={styles.offline} role="status">
        <WifiOff size={17} aria-hidden /> Offline · Reconnect before saving
      </div>}
      {!offline && principal && (issue === "connection" || updateAvailable) && (
        <div className={styles.retry} role="status">
          {issue === "connection" ? (
            <>Connection interrupted <button onClick={() => void refresh()}>Retry</button></>
          ) : (
            <>Update ready. Save your work first. <button onClick={() => location.reload()}>Reload</button></>
          )}
        </div>
      )}
      {show && !installed && (
        <Dialog title={"Install " + BRAND_CONFIG.companyName} onClose={() => setShow(false)} className={styles.sheet}>
          <div className={styles.guide}>
            <div className={styles.identity}>
              <img src={"/app" + BRAND_CONFIG.touchIcon} width="62" height="62" alt="" />
              <div><Wordmark /><p>Open your workspace from an app icon.</p></div>
            </div>
            {prompt && <Button onClick={install}><Download size={17} aria-hidden /> Install app</Button>}
            {notice && <p role="status">{notice}</p>}
            <section>
              <h3>iPhone or iPad</h3>
              <ol>
                <li>In Safari, tap <Share size={16} aria-hidden /> <b>Share</b>. You may find it under More.</li>
                <li>Choose <b>Add to Home Screen</b>. Check for the {BRAND_CONFIG.companyName} icon.</li>
                <li>Turn on <b>Open as Web App</b> if shown, then tap <b>Add</b>.</li>
              </ol>
            </section>
            <section><h3>Android</h3><p>In Chrome, open the menu and choose <b>Install and create shortcut</b> or <b>Add to Home screen</b>, then <b>Install</b>.</p></section>
            <section><h3>Computer</h3><p>Use the install option in your browser’s address bar or menu if available.</p></section>
            <p className={styles.note}>The app checks for updates when you return online. Finish any open edits before reloading. You can keep the same icon for future updates.</p>
          </div>
        </Dialog>
      )}
    </AppContext.Provider>
  );
}

export function InstallStudio({ className }: { className?: string }) {
  const { installed, open } = useContext(AppContext);
  if (installed) return null;
  return <button type="button" className={className || styles.install} onClick={open} aria-haspopup="dialog">
    <Download size={18} aria-hidden /> Install {BRAND_CONFIG.companyName}
  </button>;
}
