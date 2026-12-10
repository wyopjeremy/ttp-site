// "Get your call graded" section of the Closer Playbook.
// Lives outside the encrypted playbook so it can change without re-locking the page.
// Grading runs on the wyop-call-grader Cloudflare Worker; nothing is stored.
(function () {
  const GRADER_URL = "https://wyop-call-grader.jeremy-a2c.workers.dev";
  const SECTIONS = [
    ["intro", "Intro, rapport and frame", 5],
    ["discovery", "Discovery", 25],
    ["prepitch", "Pre-pitch and bridge", 15],
    ["pitch", "Pitch", 20],
    ["temp_check", "Temp check and pre-handling", 10],
    ["close", "Close and objection handling", 25],
  ];

  function load(src) {
    return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }

  function start() {
    const root = document.getElementById("grader");
    if (!root) return;

    const css = document.createElement("style");
    css.textContent = `
#grader .g-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
#grader label{display:block;font-weight:600;font-size:14px;margin:18px 0 6px}
#grader input,#grader select,#grader textarea{width:100%;font:16px/1.5 Inter,system-ui,sans-serif;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink)}
#grader textarea{min-height:240px;resize:vertical;font-size:14px}
#grader .g-go{margin-top:20px}
#grader .g-note{color:var(--mute);font-size:14px;margin-top:10px}
#grader .g-err{color:var(--warn);font-weight:600;margin-top:12px}
#grader .g-card{border:1px solid var(--line);border-radius:16px;padding:24px;background:var(--bg);margin-top:20px}
#grader .g-score{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
#grader .g-big{font:800 clamp(48px,7vw,68px)/1 "Inter Tight",sans-serif;letter-spacing:-.02em}
#grader .g-of{color:var(--mute);font-size:20px}
#grader .g-win{margin-left:auto}
#grader .g-cause{font-size:17px;margin:14px 0 18px;max-width:68ch}
#grader .g-bar{display:grid;grid-template-columns:minmax(0,200px) minmax(0,1fr) 40px;align-items:center;gap:12px;margin:9px 0;font-size:14px}
#grader .g-bar small{color:var(--mute)}
#grader .g-track{height:10px;background:var(--soft);border-radius:99px;overflow:hidden}
#grader .g-fill{height:100%;border-radius:99px;background:var(--acc)}
#grader .g-val{text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
#grader .g-review h1{font-size:24px}#grader .g-review h2{font-size:21px;margin-top:28px}#grader .g-review h3{font-size:17px}
#grader .g-review blockquote{margin:0;padding-left:14px;border-left:3px solid var(--line)}
#grader .g-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}
#grader .hide{display:none}
@media(max-width:600px){#grader .g-row{grid-template-columns:1fr}#grader .g-bar{grid-template-columns:minmax(0,120px) minmax(0,1fr) 34px}}`;
    document.head.appendChild(css);

    root.innerHTML = `
<div id="gForm">
  <label for="gTx">Paste the transcript here:</label>
  <textarea id="gTx" placeholder="In Fathom: open the call, Transcript, Copy. Then paste it here."></textarea>
  <button class="pri g-go" id="gGo">Grade my call</button>
  <p class="g-note">Nothing you paste is saved. Download your review if you want to keep it.</p>
  <p class="g-err" id="gErr"></p>
</div>
<p class="g-note hide" id="gStatus"></p>
<div id="gResult" class="hide">
  <div class="g-card">
    <div class="g-score"><span class="g-big" id="gTotal">–</span><span class="g-of">/ 10</span><span class="tag g-win" id="gWin"></span></div>
    <p class="g-cause" id="gCause"></p>
    <div id="gBars"></div>
  </div>
  <div class="g-card g-review" id="gReview"></div>
  <div class="g-actions"><button id="gCopy">Copy review</button><button id="gDl">Download</button><button id="gAgain">Grade another call</button></div>
</div>`;

    const $ = (id) => document.getElementById(id);
    let lastReview = "", lastName = "call";
    
    const libs = Promise.all([
      load("https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js"),
      load("https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js"),
    ]).catch(() => null);

    function weighted(s) {
      let sum = 0, w = 0;
      for (const [k, , wt] of SECTIONS) { const v = s[k]; if (typeof v === "number") { sum += v * wt; w += wt; } }
      return w ? Math.round((sum / w) * 10) / 10 : null;
    }

    function showScores(s) {
      const t = weighted(s);
      $("gTotal").textContent = t === null ? "–" : t.toFixed(1);
      const win = $("gWin");
      win.textContent = s.winnable ? "Winnable" : "Not winnable on the day";
      win.classList.toggle("confirm", !s.winnable);
      win.title = s.winnable_reason || "";
      $("gCause").textContent = s.root_cause || "";
      const bars = $("gBars"); bars.textContent = "";
      for (const [k, label, wt] of SECTIONS) {
        const v = s[k];
        const row = document.createElement("div"); row.className = "g-bar";
        const name = document.createElement("div"); name.textContent = label + " ";
        const w = document.createElement("small"); w.textContent = wt + "%"; name.appendChild(w);
        const track = document.createElement("div"); track.className = "g-track";
        const fill = document.createElement("div"); fill.className = "g-fill";
        fill.style.width = typeof v === "number" ? v * 10 + "%" : "0";
        track.appendChild(fill);
        const val = document.createElement("div"); val.className = "g-val"; val.textContent = typeof v === "number" ? v : "n/a";
        row.append(name, track, val); bars.appendChild(row);
      }
      lastName = (s.prospect || "call").replace(/[^A-Za-z0-9 ._-]/g, "").trim() || "call";
    }

    function render(full) {
      const m = full.match(/<scores>([\s\S]*?)<\/scores>/);
      let review = full;
      if (m) { try { showScores(JSON.parse(m[1])); } catch (e) {} review = full.slice(full.indexOf("</scores>") + 9); }
      else if (full.includes("<scores>")) review = "";
      lastReview = review.trim();
      const el = $("gReview");
      if (window.marked && window.DOMPurify) el.innerHTML = DOMPurify.sanitize(marked.parse(lastReview));
      else el.textContent = lastReview;
    }

    $("gGo").addEventListener("click", async () => {
      $("gErr").textContent = "";
      const transcript = $("gTx").value.trim();
      if (transcript.length < 2000) { $("gErr").textContent = "Paste the whole transcript first."; return; }
            $("gGo").disabled = true;
      const t0 = Date.now(); let writing = false;
      const tick = () => {
        const sec = Math.floor((Date.now() - t0) / 1000), m = Math.floor(sec / 60), ss = String(sec % 60).padStart(2, "0");
        $("gStatus").textContent = (writing ? "Writing your review… " : "Reading your call. This takes 1–2 minutes, keep this page open… ") + m + ":" + ss;
      };
      tick(); const timer = setInterval(tick, 1000);
      $("gStatus").classList.remove("hide");
      await libs;
      let full = "", stopReason = "", lastType = "";
      try {
        const res = await fetch(GRADER_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript, callType: "unknown: work it out from the call" }),
        });
        if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || "Something went wrong."); }
        $("gForm").classList.add("hide");
        const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
        while (true) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n"); buf = lines.pop();
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            let ev; try { ev = JSON.parse(line.slice(5)); } catch (e) { continue; }
            lastType = ev.type || lastType;
            if (ev.type === "message_delta" && ev.delta && ev.delta.stop_reason) stopReason = ev.delta.stop_reason;
            if (ev.type === "content_block_delta" && ev.delta && ev.delta.text) { full += ev.delta.text; if (!writing) $("gResult").classList.remove("hide"); writing = true; render(full); }
            if (ev.type === "error") throw new Error("The grader stopped partway. Try again.");
          }
        }
        clearInterval(timer);
        if (!full) {
          const secs = Math.round((Date.now() - t0) / 1000);
          console.warn("Grader ended with no review", { stopReason, lastType, secs });
          throw new Error(stopReason === "max_tokens" ? "The grader ran out of room before writing the review (it spent it all thinking). Tell Jeremy: code max_tokens." : "The grader didn't send a review back (" + (stopReason || lastType || "no events") + ", " + secs + "s). Try again, and tell Jeremy if it happens twice.");
        }
        $("gStatus").classList.add("hide");
      } catch (e) {
        clearInterval(timer);
        if (!full) { $("gForm").classList.remove("hide"); $("gResult").classList.add("hide"); $("gStatus").classList.add("hide"); $("gErr").textContent = e.message || "Something went wrong."; }
        else { $("gStatus").textContent = e.message || "Something went wrong."; }
      } finally { $("gGo").disabled = false; }
    });

    $("gCopy").addEventListener("click", () => navigator.clipboard.writeText(lastReview).then(() => { $("gCopy").textContent = "Copied"; setTimeout(() => ($("gCopy").textContent = "Copy review"), 1500); }).catch(() => {}));
    $("gDl").addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([lastReview], { type: "text/markdown" }));
      a.download = "Call Review - " + lastName + ".md"; a.click();
    });
    $("gAgain").addEventListener("click", () => { $("gTx").value = ""; $("gResult").classList.add("hide"); $("gForm").classList.remove("hide"); document.getElementById("grade").scrollIntoView(); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
