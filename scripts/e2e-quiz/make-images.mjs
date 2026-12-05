/**
 * Renders the synthetic study images the quiz E2E test sends to the AI:
 * a page of study notes (photo flow) and a numbered worksheet (document flow).
 * Output goes to $E2E_OUT (outside the project). Run with plain node.
 */
import { chromium } from "/usr/local/lib/node_modules/playwright/index.mjs";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const out = process.env.E2E_OUT;
if (!out) {
  console.error("set E2E_OUT to an output folder");
  process.exit(1);
}
mkdirSync(out, { recursive: true });

const page = (body) => `<!doctype html><html><body style="margin:0;background:#fbf8ef;font-family:Georgia,serif;color:#1d1d1d">
<div style="width:900px;padding:48px 56px;line-height:1.55;font-size:24px">${body}</div></body></html>`;

const notes = page(`
<h1 style="font-size:34px;margin:0 0 18px">Biology Notes: Photosynthesis</h1>
<p>Photosynthesis takes place in the chloroplasts of plant cells. Chlorophyll is the green pigment that absorbs light energy, mostly red and blue light.</p>
<p>The light-dependent reactions happen in the thylakoid membranes. They split water molecules, release oxygen as a by-product, and make ATP and NADPH.</p>
<p>The Calvin cycle happens in the stroma. It uses ATP and NADPH to fix carbon dioxide into glucose. The enzyme RuBisCO captures CO2 in the first step.</p>
<p>Overall equation: 6CO2 + 6H2O + light energy -> C6H12O6 + 6O2.</p>
<p>Factors that limit the rate: light intensity, carbon dioxide concentration and temperature.</p>`);

const worksheet = page(`
<h1 style="font-size:32px;margin:0 0 6px">World Geography Quiz - Unit 3</h1>
<p style="margin:0 0 20px">Answer each question.</p>
<p>1. What is the largest ocean on Earth?<br>&nbsp;&nbsp;A) Atlantic &nbsp; B) Indian &nbsp; C) Pacific &nbsp; D) Arctic</p>
<p>2. Which river is the longest in Africa?<br>&nbsp;&nbsp;A) Congo &nbsp; B) Nile &nbsp; C) Niger &nbsp; D) Zambezi</p>
<p>3. True or False: Australia is both a country and a continent.</p>
<p>4. What is the capital city of Canada? ____________</p>
<p>5. Which mountain range separates Europe and Asia?<br>&nbsp;&nbsp;A) Alps &nbsp; B) Andes &nbsp; C) Ural Mountains &nbsp; D) Rockies</p>`);

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 900, height: 900 } });
for (const [name, html] of [["notes", notes], ["worksheet", worksheet]]) {
  await tab.setContent(html);
  await tab.screenshot({ path: join(out, `${name}.jpg`), type: "jpeg", quality: 80, fullPage: true });
  console.log("rendered", name);
}
await browser.close();
