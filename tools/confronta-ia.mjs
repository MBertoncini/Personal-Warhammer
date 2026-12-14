/* Schieramento Old World — due modi di guardare avanti, uno contro l'altro
 *
 *   node tools/confronta-ia.mjs --x '{"tiro":0.5,"incanta":true}' [--y '{}'] [--semi 2] [--seme 1]
 *                               [--liste id,id;id,id] [--scenari a,b] [--lavori 11] [--json]
 *
 * I pesi della valutazione (`PESI` in src/arbitro.js) sono a occhio, e
 * l'unico modo di sapere se un peso è meglio di un altro è farli giocare.
 * Qui giocano in due, tutti e due con `agenteRicerca`: x con i pesi di
 * --x, y con quelli di --y (quello che non si scrive resta com'è in
 * `PESI`; «euristica» al posto del JSON mette l'euristica semplice, e
 * `"incanta":true` gli fa provare anche gli incantesimi;
 * `{"euristica":true,"piano":{"rischio":0.2}}` è l'euristica con una voce
 * del piano fissata, per misurare le sue soglie; `"orizzonte":"suo"`
 * gioca avanti fino al proprio turno dopo, vedi src/ricerca.js). Senza --y, y
 * è chi guarda avanti com'è oggi.
 *
 * Per ogni coppia di liste, scenario e seme si giocano QUATTRO partite:
 * x ha la prima lista e poi la seconda, da tutti e due i lati del tavolo.
 * Così la lista più forte e il lato più comodo si annullano, e resta chi
 * gioca. L'intervallo è fra le quaterne, non fra le partite: le quattro
 * hanno le stesse liste e lo stesso tavolo, e contarle come indipendenti
 * lo farebbe sembrare più stretto di quello che è.
 *
 * I pesi si scelgono su un gruppo di semi e si VERIFICANO su un altro: il
 * migliore fra dieci prove è in parte il più fortunato.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dati = f => JSON.parse(fs.readFileSync(path.join(REPO, 'dati', f), 'utf8'));

/* le liste da mille punti dei sei eserciti: chi tira molto contro chi
   mena, chi tira contro chi tira, e due coppie che quasi non tirano */
const COPPIE = [
  ['lmv3a5cn5yf0u', 'lmugl4zwpzy5r'],   // Nani – Orchi Neri e cinghiali
  ['lmv3a5cn1indz', 'lmugl4zw1fft7'],   // Elfi Silvani – Squig e sciamani
  ['lmugl4zvob6pi', 'lmuh94k2z9p26'],   // Skryre – Bastiladon e Guardia
  ['lmv3a5cn1indz', 'lmv3a5cn5yf0u'],   // Elfi Silvani – Nani
  ['lmugl4zwvt57k', 'lmugl4zvob6pi'],   // Carnosauro e Terradon – Skryre
  ['lmv3a5cmqm740', 'lmv3a5cn5yf0u'],   // Uomini Bestia – Nani
  ['lmugl4zv663f7', 'lmugl4zwyicwd'],   // Campana e Abominio – Stegadonte
  ['lmugl4zw1fft7', 'lmugl4zwyicwd'],   // Squig e sciamani – Stegadonte: magia da tutte e due le parti
  ['lmus3azb4rw4n', 'lmus3ahrc91qo'],   // gli Orchi e le Lucertole del 26 settembre
];

if (!isMainThread){
  const m = n => import('../src/' + n + '.js');
  const [AR, AG, D, PR, ARM, MG, MT, RI] = await Promise.all(['arbitro', 'agente', 'dice', 'profiles', 'armies', 'magic', 'mounts', 'ricerca'].map(m));
  const SE = await import('./serie.mjs');
  PR.useProfiles(dati('profili.json'));
  ARM.useArmies(ARM.makeArmies(dati(path.join('eserciti', 'indice.json')).file.map(f => dati(path.join('eserciti', f)))));
  const magia = MG.useMagic(MG.makeMagic(dati(path.join('magia', 'domini.json'))));
  MT.useMounts(dati('cavalcature.json'));
  const liste = dati('liste.json');
  parentPort.on('message', async ({ coppia, scenario, def, seme, pesi }) => {
    try {
      const L = { x: liste.find(l => l.id === coppia[0]), y: liste.find(l => l.id === coppia[1]) };
      const partite = [];
      for (const mia of ['x', 'y']){
        const r = await SE.giocaSerie({ AR, AG, D, liste: L, nomi: { x: L.x.name, y: L.y.name }, scenario,
          def, magia, partite: 1, seme, specchio: true,
          agente: (lista, nome, s) => {
            const p = pesi[lista === mia ? 'x' : 'y'];
            const base = AG.agenteEuristico({ nome, estro: D.seeded(SE.semeEstro(s, lista)), piano: p.piano || null });
            return p === 'euristica' || p.euristica ? base : RI.agenteRicerca({ AR, base, nome, seme: s, incanta: !!p.incanta, orizzonte: p.orizzonte || 0, pesi: { ...AR.PESI, ...p } });
          } });
        const sua = mia === 'x' ? 'y' : 'x';
        for (const g of r) partite.push({ scarto: g.vp[mia] - g.vp[sua],
                                          esito: !g.vincitore ? 0.5 : g.vincitore === mia ? 1 : 0,
                                          primo: g.primo ? g.primo === mia : null });
      }
      parentPort.postMessage({ coppia, scenario, seme, partite });
    } catch (e){ parentPort.postMessage({ errore: String(e && e.stack || e).slice(0, 800) }); }
  });
  parentPort.postMessage({ pronto: true });
} else {
  /* solo qui: `motore.mjs`, importato da un lavoratore, si crede il suo */
  const { SEI, scenariTutti } = await import('./liste/motore.mjs');
  const argv = process.argv.slice(2);
  const arg = (k, def) => { const i = argv.indexOf('--' + k); return i < 0 ? def : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
  const leggi = t => t === 'euristica' ? t : JSON.parse(t);
  const pesi = { x: leggi(arg('x', '{}')), y: leggi(arg('y', '{}')) };
  const note = dati('liste.json');
  const coppie = arg('liste', '') ? String(arg('liste')).split(';').map(c => c.split(',')) : COPPIE;
  for (const id of coppie.flat()) if (!note.some(l => l.id === id)){ console.error(`Non trovo la lista «${id}».`); process.exit(1); }
  const scenari = arg('scenari', '') ? String(arg('scenari')).split(',') : SEI;
  const TUTTI = await scenariTutti();
  for (const s of scenari) if (!TUTTI[s]){ console.error(`Scenario «${s}» sconosciuto.`); process.exit(1); }
  const semi = +arg('semi', 2), seme = +arg('seme', 1), lavori = +arg('lavori', Math.max(1, os.cpus().length - 1));
  const coda = [];
  for (let i = 0; i < semi; i++) for (const scenario of scenari) for (const coppia of coppie) coda.push({ coppia, scenario, def: TUTTI[scenario], seme: seme + i, pesi });
  const t0 = Date.now(), celle = [];
  const attese = coda.length;
  await new Promise((res, rej) => {
    for (let i = 0; i < Math.min(lavori, attese); i++){
      const w = new Worker(fileURLToPath(import.meta.url));
      const avanti = () => { const j = coda.shift(); if (j) w.postMessage(j); else w.terminate(); };
      w.on('error', rej);
      w.on('message', m => {
        if (m.errore) return rej(new Error(m.errore));
        if (!m.pronto) celle.push(m);
        if (celle.length === attese) res();
        avanti();
      });
    }
  });
  const stima = (gruppo, f) => {
    const v = gruppo.map(c => c.partite.reduce((s, p) => s + f(p), 0) / c.partite.length);
    const m = v.reduce((s, x) => s + x, 0) / v.length;
    const se = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, v.length - 1) / v.length);
    return { m, da: m - 1.96 * se, a: m + 1.96 * se };
  };
  const riga = (nome, g) => {
    const s = stima(g, p => p.scarto), e = stima(g, p => p.esito);
    const pc = x => `${(100 * x).toFixed(0)}%`;
    return `${nome.padEnd(58)} x fa ${pc(e.m).padStart(4)} (${pc(e.da)}–${pc(e.a)})   scarto ${s.m >= 0 ? '+' : ''}${s.m.toFixed(0)} (${s.da.toFixed(0)} … ${s.a.toFixed(0)})`;
  };
  if (arg('json', false) === true) console.log(JSON.stringify({ pesi, celle }));
  else {
    console.log(`x ${JSON.stringify(pesi.x)}  contro  y ${JSON.stringify(pesi.y)}`);
    console.log(riga(`TUTTE: ${celle.length * 4} partite, semi ${seme}–${seme + semi - 1}`, celle));
    /* quanto vale muovere per primi, chiunque giochi: lo scarto visto da
       chi ha mosso per primo, fra le stesse quaterne */
    const primi = celle.map(c => ({ ...c, partite: c.partite.filter(p => p.primo != null)
      .map(p => p.primo ? p : { scarto: -p.scarto, esito: 1 - p.esito }) })).filter(c => c.partite.length);
    if (primi.length) console.log(riga('  chi muove per primo (al posto di x)', primi));
    for (const c of coppie) console.log('  ' + riga(c.map(id => note.find(l => l.id === id).name).join(' – ').slice(0, 56), celle.filter(x => x.coppia.join() === c.join())));
    console.log(`  (un pareggio vale mezza vittoria; ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  process.exit(0);
}
