import { INTRO_COPY } from "@/lib/copy";
import "./intro.css";

/** Paths that may open with the intro: the welcome page only (never sign-in, sign-up, checkout or task pages). */
const INTRO_PATHS = ["/"];

/**
 * Head script, before first paint: shows the intro on the first welcome-page load of a visit (once per tab
 * session), never with reduced motion. `?intro=1` replays it for testing.
 */
export const introHeadScript = `(function(){try{var p=${JSON.stringify(INTRO_PATHS)};if(p.indexOf(location.pathname)<0)return;var r=matchMedia("(prefers-reduced-motion: reduce)").matches;var s=sessionStorage.getItem("libresci-intro-seen");var f=location.search.indexOf("intro=1")>-1;if(!r&&(!s||f))document.documentElement.classList.add("intro-on")}catch(e){}})()`;

/**
 * Lasts at least 2.9 s, waits for the page to load, and never more than 8 s; then fades out (0.5 s) and
 * marks the intro as seen. Inline and server-rendered, so it does not wait for hydration.
 */
const finishScript = `(function(){var root=document.documentElement;if(!root.classList.contains("intro-on"))return;var MIN=2900,MAX=8000,start=Date.now(),done=false;function finish(){if(done)return;done=true;root.classList.add("li-leaving");setTimeout(function(){root.classList.remove("intro-on","li-leaving");try{sessionStorage.setItem("libresci-intro-seen","1")}catch(e){}},550)}function ready(){setTimeout(finish,Math.max(0,MIN-(Date.now()-start)))}if(document.readyState==="complete")ready();else window.addEventListener("load",ready);setTimeout(finish,MAX)})()`;

/** The logo intro: book opens, three pages turn, the dot pops, then the wordmark and tagline rise in. */
export function IntroSplash() {
  return (
    <>
      <div className="li-splash" aria-hidden="true">
        <svg className="li-mark" width="112" height="112" viewBox="0 0 120 120">
          <path className="li-lp" d="M57 100C42 87 24 84 8 88V42c16-4 34-2 49 10z" />
          <path className="li-rp" d="M63 100c15-13 33-16 49-12V42c-16-4-34-2-49 10z" />
          <path className="li-lf li-f1" d="M63 100c15-13 33-16 49-12V42c-16-4-34-2-49 10z" />
          <path className="li-lf li-f2" d="M63 100c15-13 33-16 49-12V42c-16-4-34-2-49 10z" />
          <path className="li-lf li-f3" d="M63 100c15-13 33-16 49-12V42c-16-4-34-2-49 10z" />
          <circle className="li-dot" cx="60" cy="24" r="9" />
        </svg>
        <div className="li-word">
          libre<b>sci</b>
        </div>
        <div className="li-tag">{INTRO_COPY.tagline}</div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: finishScript }} />
    </>
  );
}
