/* Schieramento Old World — modalita' partita
 *
 * Lo schieramento e' il minuto zero: dopo si gioca per tre ore. Questa
 * modalita' non arbitra niente e non conosce le regole — tiene il conto
 * di quello che al tavolo si dimentica sempre: a che turno siamo, di chi
 * e' la fase, quanti modelli sono caduti e quanti punti valevano.
 *
 * Le perdite non sono un numero e basta: tolti i modelli, il reggimento
 * perde i ranghi di dietro e sul tavolo si accorcia da solo, che e'
 * esattamente quello che succede alle miniature vere.
 *
 * Le perdite si segnano da tre posti, e il terzo e' quello che conta
 * quando i modelli non stanno in griglia: la lista di tutte le unita'
 * qui nel pannello, l'ispettore, e l'editor della formazione, dove si
 * clicca QUALE modello e' caduto. Sopra a tutto c'e' lo schermino: il
 * tavolo in piccolo, adesso e a ogni fine turno gia' registrato.
 *
 * A ogni fine turno si scatta una fotografia: dove sta ogni unita', di
 * quanto si e' mossa, quanti modelli ha perso. Le fotografie stanno
 * dentro lo stato del tavolo — quindi si annullano, si salvano e si
 * riaprono come tutto il resto — e diventano il battle report che si
 * archivia nella scheda Partite (reports.js). Il conto lo fa
 * battlelog.js, che di DOM non sa niente.
 */

import * as BL from './battlelog.js';
import * as FM from './formation.js';
import { shotFromTurn, shotSVG, shotCaption } from './tableshot.js';
import { openEditor } from './formeditor.js';
import { emit } from './bus.js';
import { inch } from './util.js';
import * as EX from './extras.js';
import * as MV from './movement.js';
import { askText, askConfirm, countersHTML, wireCounters } from './uikit.js';
import { openDiceBox } from './dicebox.js';
import { readOut } from './dice.js';
import * as PH from './phases.js';
import { createEngine, ACTIONS } from './engine.js';
import * as CH from './charge.js';
import * as EF from './effects.js';
import * as V from './victory.js';
import { SCENARIOS } from './scenarios.js';
import { customScenarioMap } from './scenariokit.js';
import { unitStrength } from './troops.js';
import * as PS from './psych.js';

/* Le quattro fasi restano, perche' il pannello le raggruppa e il
   registro le nomina; sotto ognuna ci sono adesso le quattro caselle
   del manuale, e sono quelle a decidere cosa ci si aspetta adesso.
   La tabella sta in `phases.js`, accanto al manuale e lontano da qui. */
const PHASES = PH.PHASES;

export const emptyGame = () => ({
  on:false, deploying:false, turn:1, army:"A", phase:0, step:0, log:[],
  /* il registro della partita: [0] e' lo schieramento, poi una voce per
     turno giocato */
  turns:[], lastCapture:0,
  /* contatori liberi, uno per esercito: le risorse della magia, le
     munizioni, i punti comando. L'app non sa cosa contano. */
  counters:{ A:[], B:[] },
  meta: BL.emptyMeta(), score: BL.emptyScore(), notes:"",
});

/* Le partite salvate prima che esistesse il registro non hanno ne'
   fotografie ne' punteggio: si riempiono i buchi invece di ripartire da
   zero, che vorrebbe dire buttare via il tabellino di una partita in
   corso. */
export function ensureGame(g){
  if (!g || typeof g !== "object") return emptyGame();
  g.log = Array.isArray(g.log) ? g.log : [];
  g.turns = Array.isArray(g.turns) ? g.turns : [];
  g.meta = BL.ensureMeta(g.meta);
  g.score = BL.ensureScore(g.score);
  if (typeof g.notes !== "string") g.notes = "";
  if (typeof g.lastCapture !== "number") g.lastCapture = 0;
  g.deploying = !!(g.on && g.deploying);
  /* Le partite cominciate quando le fasi erano quattro non hanno la
     casella: si entra all'inizio della fase in cui erano rimaste, che
     e' l'unico posto onesto in cui metterle. Da qui in poi la casella
     e' quella che comanda e la fase si legge da lei. */
  if (typeof g.step !== "number") g.step = Math.max(0, Math.min(3, g.phase || 0)) * 4;
  g.step = ((g.step % PH.STEP_COUNT) + PH.STEP_COUNT) % PH.STEP_COUNT;
  g.phase = Math.floor(g.step / 4);
  if (!g.counters || typeof g.counters !== "object") g.counters = { A:[], B:[] };
  for (const k of ["A", "B"]) if (!Array.isArray(g.counters[k])) g.counters[k] = [];
  return g;
}

let ctx = null;

export function initGame(c){ ctx = c; }

const S = () => ctx.getState();
export const game = () => { const s = S(); return (s.game ||= emptyGame()); };
export const phases = () => PHASES;
export const stepNow = () => PH.stepAt(game().step || 0);
export const phaseLabel = () => stepNow().phaseLabel;
/* La riga che il pannello e il righello mostrano: la fase da sola non
   basta piu' a dire dove siamo. */
export const stepLabel = () => stepNow().full;

/* Lo schieramento sta dentro la partita ma non e' un turno: i pezzi si
   mettono e si rimettono, e niente di quello che succede e' movimento.
   Fuori dalla partita il tavolo e' il simulatore di schieramento, e vale
   lo stesso. L'ancora si mette da sola solo quando si gioca davvero. */
export const deploying = () => { const g = game(); return !g.on || !!g.deploying; };

/* Andare a una casella qualsiasi. Il motore la registra, perche' due
   dei momenti in cui vivranno gli effetti a tempo sono proprio
   l'uscita e l'entrata da una casella. */
export function goStep(i){
  const g = game();
  const to = ((i % PH.STEP_COUNT) + PH.STEP_COUNT) % PH.STEP_COUNT;
  engine().goTo(to);
  g.step = to;
  g.phase = Math.floor(to / 4);
}

/* quanti modelli restano in piedi */
export const alive = u => Math.max(0, (u.models || 0) - (u.lost || 0));

/* ------------------------------------------------------------------
   Il motore
   Una sola istanza per sessione. Non tiene stato di partita — quello
   sta tutto in `g`, dove `history.js` lo copia — ma sa dove siamo,
   controlla le azioni contro la casella, chiede i dadi e scrive la
   riga. Il registro resta nella forma di prima perche' il report e il
   pannello ci si appoggiano da sempre: quello che cambia e' che
   adesso quella riga la scrive il motore invece di chi chiama.
   ------------------------------------------------------------------ */
let ENG = null;
export function engine(){
  if (!ENG){ ENG = build(); wireCoreRules(ENG); }
  return ENG;
}
function build(){
  return createEngine({
    getNow: () => { const g = game(); return { turn:g.turn, side:g.army, step:g.step || 0 }; },
    setNow: n => { const g = game(); if (n.step != null){ g.step = n.step; g.phase = Math.floor(n.step / 4); } },
    getState: () => S(),
    write: entry => push(entry),
  });
}

/* Il momento in cui gli effetti a tempo se ne vanno. E' la coda degli
   effetti del §4.2 del piano, e sta attaccata alla prima delle sedici
   caselle perche' e' li' che il manuale la mette: si entra nel turno e
   la prima cosa che si guarda e' cosa e' scaduto. Prima di questa
   casella non esisteva nessun posto in cui metterla, ed e' la ragione
   per cui a meta' partita nessuno ricordava piu' i modificatori. */
function wireCoreRules(E){
  E.on("onStepEnter", "scadenze", ctx => {
    if (ctx.to !== 0) return;
    const g = game();
    const when = { turn:g.turn, side:g.army, round:g.turn, phaseIndex:g.step };
    const gone = [];
    for (const u of S().units)
      for (const e of EF.sweepExpired(u, when))
        gone.push(u.name + ": " + (e.from || e.id));
    if (gone.length) E.dispatch({ type:"expire", gone });
  }, "effetti a tempo");

  /* La Tappa 5. Le regole della psicologia che il motore chiama da solo
     quando passa un test: non decidono l'esito, lasciano nella traccia
     perche' i dadi erano tre, o perche' non ce n'erano. */
  for (const h of PS.HOOKS) E.on(h.moment, h.id, h.fn, h.from);

  /* E le due caselle in cui la psicologia si dimentica sempre: l'inizio
     del turno (la Stupidita') e la dichiarazione delle cariche (chi
     deve caricare, chi tira per saperlo). Questo ascoltatore viene dopo
     quello delle scadenze, cosi' una Stupidita' finita non viene
     ricordata un'altra volta. */
  E.on("onStepEnter", "psicologia", ctx => {
    if (ctx.to !== 0 && ctx.to !== 4) return;
    const g = game();
    if (!g.on) return;
    const s = S();
    const when = { turn:g.turn, side:g.army, round:g.turn, phaseIndex:ctx.to };
    const rows = s.units
      .filter(u => u.army === g.army && u.placed && !u.dead && !FM.hostUnit(s.units, u))
      .map(u => ({ name:u.name, fleeing: !!u.fled,
                   p: PS.psychOf(u, { joined: FM.attachedTo(s.units, u), now: when }) }));
    const line = PS.reminders(ctx.to, rows);
    if (line) E.dispatch({ type:"note", army:g.army,
      text: line + (ctx.to === 0 ? " Chi è in combattimento non tira." : "") });
  }, "promemoria della psicologia");

  /* Le due regole dell'Arca di Sotek (Renegades) non sono gesti di
     nessuno: succedono. Al tavolo i dadi li tirate voi, e il registro
     lo ricorda nella casella giusta — la sotto-fase di comando e la
     scelta dei bersagli — invece di lasciarlo alla memoria. */
  E.on("onStepEnter", "arca di sotek", ctx => {
    if (ctx.to !== 1 && ctx.to !== 8) return;
    const g = game();
    if (!g.on) return;
    const re = ctx.to === 1 ? /^spawn of sotek/i : /^slithering serpents/i;
    const who = S().units.filter(u => u.army === g.army && u.placed && !u.dead &&
                                      (u.rules || []).some(r => re.test(String(r))));
    if (!who.length) return;
    const names = who.map(u => u.name).join(", ");
    E.dispatch({ type:"note", army:g.army, text: ctx.to === 1
      ? `Spawn of Sotek (${names}): un D6, con 4+ uno Jungle Swarm amico entro 6″ recupera D3 ferite.`
      : `Slithering Serpents (${names}): un D6 per la distanza, e ogni unità nemica entro quei pollici subisce 2D6 colpi a Forza 2, senza perforazione. Arrivano senza tirare per colpire, quindi il veleno non scatta.` });
  }, "promemoria dell'Arca di Sotek");
}

/* La riga nel registro. `phase` resta la fase — il report la stampa
   da sempre — e accanto c'e' `step`, che dice in quale delle sedici
   caselle e' successo. Le partite vecchie non ce l'hanno e non se ne
   accorge nessuno. */
function push({ text, army, note, step, stepLabel: sl, type }){
  const g = game();
  g.log.unshift({
    t: g.turn, army: army || g.army,
    phase: PH.stepAt(step ?? g.step ?? 0).phaseLabel,
    step: sl || PH.stepAt(step ?? g.step ?? 0).full,
    type: type || "note",
    text: note ? text + " [" + note + "]" : text,
    at: Date.now(),
  });
  if (g.log.length > 300) g.log.length = 300;
}

export function logLine(text, { army = null } = {}){
  engine().dispatch({ type:"note", text, army });
}

/* La porta del motore per chi sta fuori: `deploy.js`, il pannello dei
   dadi, e un giorno il duello. Torna quello che il motore torna —
   compreso `waiting` con l'elenco dei dadi che servono. */
export function dispatch(action, rolls = null){
  return engine().dispatch(action, rolls);
}
export const checkAction = a => engine().check(a);

export function start(){
  const g = game();
  g.on = true; g.turn = 1; g.army = "A"; g.phase = 0; g.step = 0; g.log = [];
  engine().clear();
  g.turns = []; g.lastCapture = 0;
  g.meta = BL.ensureMeta({ ...g.meta, date: BL.today(), first: "A" });
  g.score = BL.emptyScore();
  g.notes = "";
  g.counters = { A:[], B:[] };
  for (const u of S().units){
    u.lost = 0; u.dead = false; u.fled = false; u.fallen = [];
    u.wounds = 0; u.tags = []; u.counters = [];
  }
  /* la partita comincia schierando: finche' il turno 1 non parte non
     c'e' nessuna ancora, sennò ogni pezzo messo al suo posto
     risulterebbe «mosso» */
  g.deploying = true;
  for (const u of S().units) MV.clearAnchor(u);
  shotAt = null;
  logLine("Inizio della partita: schieramento.");
  /* la prima fotografia e' lo schieramento: questa e' provvisoria, e
     quella vera la scatta la fine dello schieramento */
  g.turns.push(BL.deployRecord(S()));
  g.lastCapture = Date.now();
}

export function stop(){
  const g = game();
  g.on = false; g.deploying = false;
  /* l'ultima parola sul tavolo vale quanto un turno: senza questa
     fotografia il punteggio finale non avrebbe da dove leggere chi e'
     rimasto in piedi */
  if (g.turns.length && !g.turns.some(t => t.kind === "turn" && t.n === g.turn && t.army === g.army))
    captureTurn({ closing: true });
  BL.applyAuto(reportView());
  logLine("Partita chiusa.");
}

/* ------------------------------------------------------------------
   Fine turno: la fotografia
   ------------------------------------------------------------------ */

/* Le righe di registro scritte da quando si e' scattata l'ultima
   fotografia: sono i fatti di questo turno, non di tutta la partita. */
function eventsSince(g){
  return g.log.filter(l => l.at > (g.lastCapture || 0)).map(l => l.text).reverse();
}

export function captureTurn({ closing = false } = {}){
  const g = game();
  if (!g.turns.length) g.turns.push(BL.deployRecord(S()));
  g.turns.push(BL.turnRecord(S(), { n: g.turn, army: g.army, events: eventsSince(g) }));
  logLine("Fine del turno " + g.turn + (closing ? " — partita chiusa." : " registrata."));
  g.lastCapture = Date.now();
}

/* "Chiudi turno" e' il gesto vero al tavolo: si registra com'e' finita
   e si passa la mano, senza dover cliccare le quattro fasi. */
export function closeTurn(){
  const g = game();
  captureTurn();
  objectivesLine(g.turns[g.turns.length - 1]);
  /* La carica e il movimento valgono per il turno in cui sono successi.
     Non li azzerava nessuno: dal turno dopo chi aveva caricato non
     tirava piu', si teneva il bonus di Iniziativa della carica e
     restava «di fianco» anche a combattimento finito. */
  for (const u of S().units){ u.charged = null; u.moved = null; }
  /* la partita comincia sempre da A: chiudere B chiude il round */
  if (g.army === "B") roundLine(g.turn);
  if (g.army === "A") g.army = "B";
  else { g.army = "A"; g.turn++; }
  /* Nella prima casella si entra passando dal motore, non scrivendo
     l'indice a mano: e' li' che scadono gli effetti a tempo e che la
     psicologia ricorda la Stupidita'. Scritto a mano, «Chiudi turno»
     saltava tutti e due, e una Stupidita' presa il turno prima non se
     ne andava piu' (Tappa 5). */
  goStep(0);
  /* Il turno nuovo riparte da dove sei arrivato: le ancore si rimettono
     tutte qui. E' quello che rende «mosso 4.7 di 8» una risposta al
     turno in corso invece che al totale della partita. */
  MV.anchorAll(S().units);
  breakPointLine();
}

/* ------------------------------------------------------------------
   Come finisce (Tappa 7)
   Il formato viene dallo scenario — Battle March o il libro base — e
   si scavalca a mano; la durata viene dal formato e si sceglie nel
   pannello. Nessuna delle due ferma la partita: il registro dice che
   era l'ultimo round, e «Chiudi partita» resta un gesto di chi gioca.
   ------------------------------------------------------------------ */
/* lo scenario della partita: quelli del manuale e i «Miei scenari».
   Prima si guardava solo nel manuale, e un tavolo salvato con i tesori
   di Battle March si contava con il Core Rulebook, dove non valgono. */
const scenarioNow = () => SCENARIOS[S().scenario] || customScenarioMap()[S().scenario] || null;
export function formatNow(){
  const g = game();
  if (V.FORMATS[g.meta.format]) return g.meta.format;
  return V.formatFor(scenarioNow());
}
export function lengthNow(){
  const g = game();
  return V.LENGTHS[g.meta.length] ? g.meta.length : V.defaultLength(formatNow());
}
/* il Caso della Guerra della partita; senza, quello che lo scenario fissa
   dall'inizio (`chaos` nella sua scheda, come lo legge l'arbitro) */
const chaosNow = () => game().meta.chaos || (scenarioNow() || {}).chaos || [];
const armyName = k => S().armies[k].name || "Esercito " + k;
const r1 = v => Math.round(v * 10) / 10;

/* La Forza d'Unita' di un esercito, adesso e a inizio partita: chi e'
   in riserva o ha inseguito fuori dal tavolo conta ancora (p. 291). */
export function armyStrength(army){
  let now = 0, start = 0;
  for (const u of S().units){
    if (u.army !== army) continue;
    const W = EX.woundsPerModel(u);
    start += unitStrength(u.troop, u.us, u.models, u.models, W);
    if (!u.dead) now += unitStrength(u.troop, u.us, u.models, Math.max(0, (u.models || 0) - (u.lost || 0)), W);
  }
  return { now: r1(now), start: r1(start) };
}

function objectivesLine(rec){
  if (!rec || !Array.isArray(rec.objectives) || !rec.objectives.length) return;
  const fmt = formatNow();
  const parts = rec.objectives.map(o =>
    `${o.label}: ${o.army ? armyName(o.army) + (o.by ? " (" + o.by + ")" : "") : o.contested ? "conteso" : "nessuno"}`);
  const gain = V.objectivePoints([rec], fmt, chaosNow());
  logLine("Obiettivi a fine turno — " + parts.join(", ") +
          (gain.A || gain.B ? ` · +${gain.A} a ${armyName("A")}, +${gain.B} a ${armyName("B")} (Battle March p. 27)` : "") + ".");
}

function roundLine(round){
  const g = game();
  const out = V.endOfRound({ length: lengthNow(), round, chaos: chaosNow() });
  g.pendingLength = out.roll ? round : 0;
  if (out.ends)
    logLine(`Fine del round ${round}: ${out.why}, la battaglia finisce qui (p. ${out.page}). «Chiudi partita» fa il conto dei punti vittoria.`);
  else if (out.roll)
    logLine(`Fine del round ${round}: ${out.why} (p. ${out.page}).`);
}

/* il D6 della durata casuale, tirato dal vassoio dopo «Chiudi il turno» */
export function rollLength(round, die){
  const g = game();
  const out = V.endOfRound({ length: lengthNow(), round, die, chaos: chaosNow() });
  g.pendingLength = 0;
  logLine(`Durata della battaglia: ${out.why} (p. ${out.page}).` +
          (out.ends ? " «Chiudi partita» fa il conto dei punti vittoria." : ""));
  return out;
}

function breakPointLine(){
  if (lengthNow() !== "breakpoint") return;
  for (const k of ["A", "B"]){
    const s = armyStrength(k);
    const b = V.broken(s.now, s.start);
    if (b.broken)
      logLine(`${armyName(k)} è sotto il punto di rottura: Forza d'Unità ${s.now}, il limite è ${b.bp} (p. ${b.page}). ` +
              "La battaglia finisce e l'altro esercito stravince; se si sono rotti tutti e due, contano i punti vittoria.", { army: k });
  }
}

function endHTML(esc){
  const g = game();
  const fmt = formatNow(), len = lengthNow();
  const L = V.LENGTHS[len];
  let status;
  if (len === "random") status = g.turn < L.from ? `Round ${g.turn}: dalla fine del quinto si tira un D6 più il round, e con 10 finisce.`
                                                 : `Round ${g.turn}: a fine round si tira un D6, e con ${Math.max(1, L.need - g.turn)} o più finisce.`;
  else if (len === "breakpoint") status = ["A", "B"].map(k => {
    const s = armyStrength(k);
    return `${armyName(k)} ${s.now} su ${V.breakPoint(s.start)}`;
  }).join(" · ") + " di Forza d'Unità (si rompe chi scende sotto)";
  else status = `Round ${g.turn} di ${V.roundsFor(len, chaosNow())}.`;
  return `
    <label class="field">Durata · ${esc(V.FORMATS[fmt].label)}
      <select id="g-length">${V.LENGTH_IDS.map(id =>
        `<option value="${id}"${id === len ? " selected" : ""}>${esc(V.LENGTHS[id].label)}</option>`).join("")}</select></label>
    <p class="note">${esc(status)} <span class="mono">(${fmt === "bm" && len === "bm" ? "Battle March " : ""}p. ${L.page})</span></p>`;
}

/* Fine dello schieramento: la fotografia numero zero si scatta adesso, e
   le ancore si mettono dove stanno i pezzi — ogni movimento del turno 1
   si misura da li'. */
export function endDeploy(){
  const g = game();
  g.deploying = false;
  g.turns = [BL.deployRecord(S())];
  g.lastCapture = Date.now();
  MV.anchorAll(S().units);
  logLine("Schieramento concluso: comincia il turno 1.");
}

/* Finche' non e' stato chiuso un turno si torna a schierare: serve a chi
   si accorge di aver cominciato troppo presto. */
export function backToDeploy(){
  const g = game();
  if (!g.on || turnsPlayed()) return;
  g.deploying = true;
  for (const u of S().units) MV.clearAnchor(u);
  logLine("Si torna allo schieramento.");
}

export const turnsPlayed = () => game().turns.filter(t => t.kind === "turn").length;

/* La partita in corso vista come un battle report: serve al punteggio
   automatico e all'anteprima, prima ancora che venga archiviata. */
export function reportView(){
  const s = S();
  const g = game();
  return {
    /* il Caso della Guerra dello scenario viaggia con la partita: il
       diario conta i tesori con `meta.chaos` (battlelog.js) */
    meta: !g.meta.chaos && chaosNow().length ? { ...g.meta, chaos: chaosNow() } : g.meta,
    score: g.score, turns: g.turns,
    /* senza lo scenario il punteggio non saprebbe se la partita e'
       Battle March, e gli obiettivi varrebbero zero */
    scenario: { id: s.scenario, group: (scenarioNow() || {}).group || "" },
    armies: { A:{ name:s.armies.A.name }, B:{ name:s.armies.B.name } },
    roster: {
      A: s.units.filter(u => u.army === "A"),
      B: s.units.filter(u => u.army === "B"),
    },
  };
}

/* Avanti di una casella. Sono sedici, non quattro: finite le sedici si
   passa la mano, e tornati ad A il turno cresce di uno. Il pulsante
   grosso resta quello che salta di fase in fase, perche' quello e' il
   gesto di chi sta giocando in fretta; questo e' per chi vuole che il
   registro dica in quale casella e' successo cosa. */
export function advance(dir = 1){
  const g = game();
  const { index, wrapped } = PH.step(g.step || 0, dir);
  /* Uscire dall'ultima casella e' chiudere il turno, ed e' lo stesso
     gesto del pulsante grosso: prima la freccia passava la mano senza
     fotografare il tavolo, e quel turno spariva dal report — con lui i
     tesori tenuti a fine turno, che si contano proprio da li'. */
  if (wrapped > 0){
    closeTurn();
    logLine("Turno " + g.turn + " — tocca all'esercito " + g.army + ".", { army: g.army });
    return;
  }
  if (wrapped < 0){
    if (g.army === "B") g.army = "A";
    else { g.army = "B"; g.turn = Math.max(1, g.turn - 1); }
  }
  goStep(index);
}

/* ------------------------------------------------------------------
   Perdite
   ------------------------------------------------------------------ */
export function setLost(u, n){
  const before = u.lost || 0;
  const next = Math.max(0, Math.min(u.models, Math.round(n)));
  if (next === before) return;
  u.lost = next;
  /* Quali modelli siano caduti conta: in ordine chiuso cadono gli
     ultimi ranghi, in formazione sciolta quelli che il giocatore ha
     segnato nell'editor. Qui la lista si riallinea al numero. */
  FM.syncFallen(u, u.lost);
  if (u.lost >= u.models){ u.dead = true; u.placed = false; }
  else if (u.dead) u.dead = false;
  const d = u.lost - before;
  /* Non piu' una nota generica: e' un'azione di tipo `loss`, e la
     differenza si vede quando il report chiede «cosa e' successo in
     questa casella» invece di «cosa hai scritto». Il testo resta
     quello di prima perche' sa una cosa che il motore non sa —
     quanti ne restano in piedi. */
  dispatch({ type:"loss", unit:u, n: Math.abs(d), army: u.army,
    text: d > 0
      ? u.name + ": " + d + (d === 1 ? " perdita" : " perdite") + " (restano " + alive(u) + ")."
      : u.name + ": " + (-d) + (-d === 1 ? " modello rimesso" : " modelli rimessi") + " in piedi." });
  if (u.dead) logLine(u.name + " annientata.", { army: u.army });
}

/* ------------------------------------------------------------------
   Ferite
   Il modello tolto non e' l'unica valuta: per un personaggio, un mostro
   o un carro e' quella sbagliata, e per tre quarti della partita quello
   che si perde sono ferite. L'app le conta e basta — non sa quando una
   ferita si perde, non sa quando fa cadere un modello. Il giocatore
   decide, come al tavolo.
   ------------------------------------------------------------------ */
export function setWounds(u, n){
  const before = EX.woundsOf(u);
  const next = Math.max(0, Math.round(+n || 0));
  if (next === before) return;
  u.wounds = next;
  const d = next - before;
  dispatch({ type:"wound", unit:u, n: Math.abs(d), army: u.army,
    text: d > 0
      ? u.name + ": " + d + (d === 1 ? " ferita" : " ferite") + " (in tutto " + next + ")."
      : u.name + ": " + (-d) + (-d === 1 ? " ferita rimessa" : " ferite rimesse") + "." });
}

/* Il ponte fra le due valute, premuto a mano: le ferite segnate
   diventano un modello in meno e il contatore riparte. */
export function woundsToLoss(u, n = 1){
  setLost(u, (u.lost || 0) + Math.max(1, Math.round(n)));
  u.wounds = 0;
}

export function destroy(u){
  u.lost = u.models; u.dead = true; u.placed = false;
  FM.syncFallen(u, u.lost);
  logLine(u.name + " distrutta.", { army: u.army });
}

export function revive(u){
  u.dead = false; u.lost = 0; u.fled = false;
  u.fallen = []; u.wounds = 0;
  logLine(u.name + " rimessa in gioco.", { army: u.army });
}

export function flee(u){
  u.fled = !u.fled;
  logLine(u.fled ? u.name + " in rotta." : u.name + " si e' riorganizzata.", { army: u.army });
}

/* ------------------------------------------------------------------
   Tabellino: quanto e' costato finora a ciascuno
   ------------------------------------------------------------------ */
export function score(){
  const out = { A:{ lostPts:0, lostModels:0, dead:0, alivePts:0 },
                B:{ lostPts:0, lostModels:0, dead:0, alivePts:0 } };
  for (const u of S().units){
    const row = out[u.army];
    if (!row) continue;
    const share = u.models ? (u.pts || 0) / u.models : 0;
    const lost = u.lost || 0;
    row.lostModels += lost;
    row.lostPts += Math.round(share * lost);
    row.alivePts += Math.round((u.pts || 0) - share * lost);
    if (u.dead) row.dead++;
  }
  return out;
}

/* ------------------------------------------------------------------
   Lo schermino
   Il pannello dice a parole quello che sul tavolo si vede a colpo
   d'occhio, e quando si racconta una partita («a quel punto gli sono
   arrivato sul fianco») quel colpo d'occhio serve. Qui c'e' il tavolo
   in piccolo, com'era alla fine di ogni turno: si scorre indietro coi
   due tasti e si confronta con adesso.
   ------------------------------------------------------------------ */

/* quale fotografia si sta guardando: null = il tavolo adesso */
let shotAt = null;

const shotRep = () => {
  const s = S();
  return {
    table: { w: Math.round(inch(s.tableW) * 10) / 10, h: Math.round(inch(s.tableH) * 10) / 10 },
    terrain: [],
    armies: { A:{ name:s.armies.A.name }, B:{ name:s.armies.B.name } },
  };
};

/* la fotografia di adesso non e' registrata: si scatta al volo, cosi'
   lo schermino segue il tavolo mentre si muove */
const liveTurn = () => {
  const g = game();
  return BL.turnRecord(S(), { n: g.turn, army: g.army });
};

function screenHTML(){
  const g = game();
  const shots = g.turns || [];
  const total = shots.length;                       // 0 = schieramento incluso
  const idx = shotAt == null ? total : Math.max(0, Math.min(shotAt, total - 1));
  const live = shotAt == null;
  const turn = live ? liveTurn() : shots[idx];
  if (!turn) return "";
  const rep = shotRep();
  const shot = shotFromTurn(rep, turn);
  const title = live ? `Adesso · turno ${g.turn} di ${g.army}`
    : (turn.kind === "deploy" ? "Schieramento"
       : `Turno ${turn.n} · giocato da ${turn.army}`);
  return `
    <div class="tvbox">
      <div class="tvhead">
        <button class="btn tiny icon" id="g-shot-prev" ${idx <= 0 && !live ? "disabled" : ""} title="Fotografia precedente">‹</button>
        <span class="mono">${title}</span>
        <button class="btn tiny icon" id="g-shot-next" ${live ? "disabled" : ""} title="Fotografia successiva">›</button>
      </div>
      <div class="tvscreen">${shotSVG(shot, { height: 168 })}</div>
      <div class="tvcap mono">${shotCaption(shot, turn) || "&nbsp;"}</div>
    </div>`;
}

function wireScreen(host){
  const g = game();
  const total = (g.turns || []).length;
  const prev = host.querySelector("#g-shot-prev");
  const next = host.querySelector("#g-shot-next");
  if (prev) prev.addEventListener("click", () => {
    shotAt = shotAt == null ? total - 1 : Math.max(0, shotAt - 1);
    renderGamePanel(host, { esc: hostEsc });
  });
  if (next) next.addEventListener("click", () => {
    if (shotAt == null) return;
    shotAt = shotAt + 1 >= total ? null : shotAt + 1;
    renderGamePanel(host, { esc: hostEsc });
  });
}
let hostEsc = s => String(s);

/* ------------------------------------------------------------------
   Perdite di tutte le unita' in un posto solo
   Segnare una perdita voleva dire selezionare l'unita' sul tavolo e
   scendere nell'ispettore: dieci gesti per un tiro di archi. Qui ci
   sono tutte, e il tasto in fondo apre la formazione per dire QUALI
   modelli sono caduti.
   ------------------------------------------------------------------ */
function lossesHTML(esc){
  const s = S();
  const rows = id => s.units
    .filter(u => u.army === id && !FM.hostUnit(s.units, u))
    .map(u => {
      const n = alive(u);
      const w = EX.woundsOf(u);
      return `<div class="lossrow${u.dead ? " dead" : ""}" data-loss="${u.uid}">
        <span class="nm mono">${esc(shortish(u.name))}${w ? ` <span class="wnd">♥${w}</span>` : ""}</span>
        <b class="mono${n * 2 <= u.models ? " low" : ""}">${n}/${u.models}</b>
        <button class="btn tiny" data-lm="${u.uid}" title="Un modello in meno">−</button>
        <button class="btn tiny" data-lp="${u.uid}" title="Un modello in più">+</button>
        <button class="btn tiny" data-lw="${u.uid}" title="Una ferita in più (non toglie il modello)">♥</button>
        <button class="btn tiny ghost" data-lpick="${u.uid}" title="Scegli quali modelli sono caduti">⁝</button>
      </div>`;
    }).join("");
  return `
    <details class="lossbox">
      <summary class="panel-title">Perdite</summary>
      <p class="note">I tasti tolgono e rimettono un modello. Il <b>cuore</b> segna una ferita senza togliere niente, che è la valuta giusta per personaggi, mostri e carri. L'ultimo apre la formazione: lì si sceglie <b>quale</b> modello è caduto, e l'unità si accorcia di conseguenza.</p>
      ${["A", "B"].map(id => `
        <div class="readout" style="margin-top:6px"><span><span class="swatch" style="background:var(--army${id})"></span>${esc(S().armies[id].name || "Esercito " + id)}</span></div>
        ${rows(id) || `<p class="empty">Nessuna unità.</p>`}`).join("")}
    </details>`;
}
const shortish = n => { const s = String(n).replace(/\(.*?\)/g, "").trim(); return s.length > 20 ? s.slice(0, 19) + "…" : s; };

function wireLosses(host){
  const find = id => S().units.find(u => u.uid === +id);
  host.querySelectorAll("[data-lm]").forEach(b => b.addEventListener("click", () => {
    const u = find(b.dataset.lm);
    if (u) ctx.act("perdite", () => setLost(u, (u.lost || 0) + 1));
  }));
  host.querySelectorAll("[data-lp]").forEach(b => b.addEventListener("click", () => {
    const u = find(b.dataset.lp);
    if (u) ctx.act("perdite", () => setLost(u, (u.lost || 0) - 1));
  }));
  host.querySelectorAll("[data-lw]").forEach(b => b.addEventListener("click", () => {
    const u = find(b.dataset.lw);
    if (u) ctx.act("ferite", () => setWounds(u, EX.woundsOf(u) + 1));
  }));
  host.querySelectorAll("[data-lpick]").forEach(b => b.addEventListener("click", () => {
    const u = find(b.dataset.lpick);
    if (u) openEditor(u.uid);
  }));
}

/* ------------------------------------------------------------------
   Contatori per esercito
   Le risorse della magia, le munizioni contate, i punti comando: roba
   che al tavolo si tiene con i dadi girati e si sbaglia. Un contatore
   e' un nome e un numero, e l'app non sa cosa conta.
   ------------------------------------------------------------------ */
function countersPanelHTML(esc){
  const g = game();
  const names = { A: S().armies.A.name || "Esercito A", B: S().armies.B.name || "Esercito B" };
  const vocab = EX.counterVocabulary([{ counters: g.counters.A }, { counters: g.counters.B }]);
  return `
    <details class="lossbox">
      <summary class="panel-title">Contatori</summary>
      ${["A", "B"].map(id => `
        <div class="readout" style="margin-top:6px"><span><span class="swatch" style="background:var(--army${id})"></span>${esc(names[id])}</span></div>
        ${countersHTML({ counters: g.counters[id] }, "army" + id, { title:"", vocab })}`).join("")}
    </details>`;
}
function wireCountersPanel(host){
  const g = game();
  for (const id of ["A", "B"])
    wireCounters(host, { get counters(){ return g.counters[id]; },
                         set counters(v){ g.counters[id] = v; } },
                 "army" + id, { onChange: () => ctx.act("contatore", () => {}) });
}

/* ------------------------------------------------------------------
   Le azioni della casella in cui siamo
   E' la parte che rende vera la promessa della Tappa 1: il registro si
   scrive da solo. Invece di battere una frase su una tastiera virtuale
   si preme quello che questa casella si aspetta — «dichiara la carica»,
   «test di rotta», «raduno» — e il motore fa il resto: chiede i dadi al
   vassoio, chiama le regole in ascolto, scrive la riga con turno e
   casella.

   Restano fuori `note` e `roll`, che hanno gia' il loro pulsante, e le
   perdite, che hanno il loro pannello.
   ------------------------------------------------------------------ */
const STEP_SKIP = ["note", "roll", "loss", "wound", "expire"];

/* Le azioni che parlano di due unita'. Per queste compare la tendina
   del bersaglio: senza, il registro scriverebbe «dichiara una carica»
   e a fine partita non si saprebbe piu' contro chi. */
const NEEDS_TARGET = ["declareCharge", "declareShot", "fight"];

/* Chi e' selezionato sul tavolo: quasi ogni azione parla di un'unita',
   e chiederla con una finestra sarebbe un clic in piu' per una cosa
   che sul tavolo e' gia' evidente. Senza selezione l'azione si scrive
   lo stesso, senza nome — e' un promemoria, non un modulo da compilare. */
function selectedUnit(){
  const s = S();
  const sel = s && s.sel;
  if (!sel || sel.type !== "unit") return null;
  return s.units.find(u => u.uid === sel.id) || null;
}

/* I bersagli possibili: le unita' in campo e non ancora annientate,
   il nemico per primo perche' e' quello che si cerca nove volte su
   dieci. Non e' un controllo di legalita' — l'app non sa se quella
   carica si puo' dichiarare — e' solo il nome da scrivere. */
function targetOptions(){
  const s = S();
  const me = selectedUnit();
  const list = s.units.filter(u => u.placed && !u.dead && (!me || u.uid !== me.uid));
  const foe = u => me && u.army !== me.army;
  return list
    .sort((a, b) => (foe(b) ? 1 : 0) - (foe(a) ? 1 : 0) || a.name.localeCompare(b.name))
    .map(u => `<option value="${u.uid}">${hostEsc(u.name)}${foe(u) ? "" : " (amica)"}</option>`)
    .join("");
}
function pickedTarget(){
  const el = document.getElementById("g-target");
  if (!el || !el.value) return null;
  return S().units.find(u => u.uid === +el.value) || null;
}

/* Dal «mi servono due D6» del motore al vassoio, e ritorno. Il motore
   non tira: chiede, e questo e' il pezzo che porta la richiesta dove i
   cubi rotolano davvero. */
function askDice(ask, title){
  return new Promise(resolve => {
    const out = {};
    let i = 0;
    const nextOne = () => {
      if (i >= ask.length) return resolve(out);
      const q = ask[i++];
      openDiceBox({
        kind: q.kind || "d6", n: q.n || 1, target: q.need || 0,
        /* La deviazione ha un secondo dado che dice i pollici, e quale
           sia lo decide l'arma: artiglieria per il lanciapietre, D6 per
           la sagoma piccola. Senza questa riga il vassoio si apriva
           sempre sul D6 e la macchina da guerra deviava sbagliato. */
        dist: q.dist || undefined,
        title: title + " · " + q.why,
        /* La spiegazione sotto i cubi la scrive la regola quando ce
           l'ha — il tiro di carica ha tre modi diversi di leggersi — e
           solo in mancanza si ripiega sulla frase generica. */
        foot: q.foot || (q.keep ? "Se ne tengono " + q.keep + ", " + DROP_TEXT[q.drop || "lowest"] + "." : ""),
        onResult: r => { out[q.id] = fromTray(r, q); nextOne(); },
      });
    };
    nextOne();
  });
}

/* Il vassoio parla la sua lingua — facce come oggetti, il suo totale —
   e il motore la sua. La traduzione sta qui, in un posto solo, ed e'
   anche il punto in cui si applica il «tieni i due migliori» del passo
   lungo: il vassoio tira tre cubi e li mostra tutti e tre, e quale si
   butta lo decide la regola, non il dado. */
function fromTray(r, q = {}){
  /* La deviazione non e' un pugno di facce da sommare: e' una
     direzione, dei pollici e un Colpito!. Il vassoio la legge gia'
     meglio di chiunque — `readOut` scrive la frase con i gradi e il
     punto cardinale — e qui si porta indietro tutta intera, perche'
     chi la riceve deve spostare una sagoma, non fare una somma. */
  if (r && r.kind === "scatter")
    return { kind:"scatter", dice: [], kept: [], total: r.inches || 0,
             hit: !!r.hit, misfire: !!r.misfire, deg: r.deg, compass: r.compass,
             inches: r.inches || 0, text: readOut(r) };
  if (r && r.kind === "artillery")
    return { kind:"artillery", dice: (r.dice || []).map(d => d.value),
             kept: (r.dice || []).map(d => d.value), total: r.total || 0,
             misfire: !!r.misfires, text: readOut(r) };
  const dice = (r && r.dice || []).map(d => (d && d.value != null ? d.value : d));
  /* Quale dado si butta lo sa `charge.js`, che e' il posto in cui la
     regola sta scritta: il passo lungo butta il minore, il terreno
     difficile il maggiore, e tutti e due insieme buttano tutti e due.
     Farlo qui una seconda volta vorrebbe dire due regole che possono
     divergere. */
  let kept = dice;
  /* Cold Blooded non e' un tiro di carica: tre dadi insieme, e si
     tengono i due minori. La regola sta in `psych.js`, e la si legge da
     li' come quella della carica si legge da `charge.js`. */
  if (q.coldBlooded) kept = PS.keptDice(dice, true);
  else if (q.keep && dice.length > q.keep) kept = CH.keepDice(dice, q);
  /* Quanti ne passano si porta indietro solo se un punteggio da fare
     c'era davvero. Senza, il vassoio torna comunque `hits: 0` — non ha
     torto, zero dadi hanno passato un punteggio che non esisteva — e il
     registro finiva per scrivere «carica: 5 + 2 — 0 passano» al posto
     di «5 + 2 = 7». */
  const out = { dice, kept, total: kept.reduce((s, v) => s + v, 0) };
  if (q.need > 0 && r && r.hits != null) out.hits = r.hits;
  return out;
}

const DROP_TEXT = {
  lowest:  "scartando il minore",
  highest: "scartando il maggiore",
  both:    "scartando il maggiore e il minore",
};

/* La porta del vassoio per chi sta fuori. Il tavolo ha la geometria e
   il motore ha il registro; quello che mancava era il modo di far
   rotolare i cubi da li'. Torna gli stessi tiri che il motore si
   aspetta, gia' letti. */
export function askRolls(ask, title = ""){
  return askDice(ask, title || `Turno ${game().turn} · ${stepNow().full}`);
}

/* Le scorciatoie del registro. Durante una partita vera nessuno scrive
   frasi su una tastiera virtuale: con i chip il registro si riempie,
   senza resta vuoto — e il report vale quanto il registro. */
export const LOG_CHIPS = [
  "carica dichiarata", "carica riuscita", "carica fallita", "tiene la posizione",
  "in rotta", "riorganizzata", "inseguimento", "tiro", "incantesimo passato",
  "incantesimo fermato", "test superato", "test fallito", "generale", "stendardo",
];

/* ------------------------------------------------------------------
   Pannello
   ------------------------------------------------------------------ */
const logHTML = esc => {
  const g = game();
  return `
    <div class="gamelog">
      ${g.log.length ? g.log.slice(0, 40).map(l => `
        <div class="logline"><span class="lt mono">T${l.t}</span>
          <span class="swatch" style="background:var(--army${l.army})"></span>
          <span>${esc(l.text)}</span></div>`).join("")
        : `<p class="empty">Nessuna annotazione.</p>`}
    </div>`;
};

/* I dadi tirati in partita non sono un gesto a parte: quello che esce
   va nel registro con turno e fase, come un'annotazione scritta a
   mano — e a fine partita il report dice anche cosa e' stato tirato. */
function wireDiceAndNote(host, where){
  host.querySelector("#g-dice").addEventListener("click", () => openDiceBox({
    title: `Dadi · ${where}`,
    foot: "Quello che esce viene annotato nel registro, con la casella in cui è successo.",
    onResult: r => ctx.act("dadi", () => engine().dispatch({ type:"roll", text: readOut(r) })),
  }));
  host.querySelector("#g-note").addEventListener("click", async () => {
    const t = await askText({
      title:"Annota", label:"Tocca una scorciatoia, oppure scrivi. Finisce nel registro con turno e fase.",
      placeholder:"cosa è successo…", chips: LOG_CHIPS,
    });
    if (t && t.trim()) ctx.act("annotazione", () => logLine(t.trim()));
  });
}
/* la durata casuale (p. 289): finito il round si tira dal vassoio, e
   il registro scrive se si va avanti */
async function askLength(){
  const r = game().pendingLength;
  if (!r) return;
  const rolls = await askDice([{ id:"durata", kind:"d6", n:1, why:"durata della battaglia" }], `Fine del round ${r}`);
  const got = rolls && rolls.durata;
  const die = got ? ((got.dice || [])[0] || got.total || 0) : 0;
  if (die) ctx.act("durata", () => rollLength(r, +die));
}

/* I tesori e il landmark tenuti a fine turno, sommati finora. Si
   contavano gia' a ogni «Chiudi il turno» (la riga del registro) e nel
   report, ma il pannello mostrava solo i punti in campo: durante la
   partita il conto degli obiettivi non si vedeva da nessuna parte. */
function objectivesReadout(esc, names){
  const fmt = formatNow(), b = V.bonuses(fmt, chaosNow());
  if (!b.treasure && !b.landmark) return "";
  const ob = V.objectivePoints(game().turns, fmt, chaosNow());
  return `<div class="readout" title="Battle March p. 27: ${b.treasure} a tesoro e ${b.landmark} il landmark, a ogni fine turno di giocatore">
      <span>Obiettivi finora</span>
      <b>${esc(names.A)} +${ob.A} · ${esc(names.B)} +${ob.B}</b></div>`;
}

export function renderGamePanel(host, { esc }){
  if (!host) return;
  hostEsc = esc;
  const g = game();
  const played = turnsPlayed();

  if (!g.on){
    /* Partita chiusa ma registrata: il pannello non torna vuoto, resta
       la porta per archiviare il report o riaprirlo. */
    host.innerHTML =
      '<p class="note">Tiene il conto di turni, fasi e perdite mentre giochi, e a ogni fine turno ' +
      'fotografa il tavolo: posizioni, movimento e perdite di ogni unità. Da quelle fotografie ' +
      'esce il battle report da leggere (o da far leggere) dopo.</p>' +
      '<button class="btn primary" id="g-start">Comincia la partita</button>' +
      (played ? `
        <div class="readout" style="margin-top:8px"><span>Ultima partita</span><b>${played} turni registrati</b></div>
        <div class="grid2" style="margin-top:6px">
          <button class="btn tiny primary" id="g-archive">Archivia il report</button>
          <button class="btn tiny" id="g-open">Apri le partite</button>
        </div>
        <p class="note">Ricominciare una partita cancella queste fotografie: archivia prima.</p>` : "");
    host.querySelector("#g-start").addEventListener("click", async () => {
      if (played && !await askConfirm(
        "La partita registrata non è ancora archiviata: ricominciando si perde.",
        { title:"Ricominciare?" })) return;
      ctx.act("inizio partita", start);
    });
    const arc = host.querySelector("#g-archive");
    if (arc) arc.addEventListener("click", () => emit("report:archive"));
    const opn = host.querySelector("#g-open");
    if (opn) opn.addEventListener("click", () => emit("tab:show", "report"));
    return;
  }

  if (g.deploying){
    const names = { A: S().armies.A.name || "Esercito A", B: S().armies.B.name || "Esercito B" };
    const count = k => {
      const us = S().units.filter(u => u.army === k && !u.dead);
      return `${us.filter(u => u.placed || FM.joinedHost(u)).length}/${us.length} schierate`;
    };
    host.innerHTML = `
      <div class="readout"><span>Fase</span><b>Schieramento</b></div>
      <p class="note">I pezzi si mettono e si rimettono finché non va bene: fino al turno 1 niente di quello che fai sul tavolo è movimento, e l'ancora non si mette.</p>
      ${["A", "B"].map(k => `<div class="readout"><span><span class="swatch" style="background:var(--army${k})"></span>${esc(names[k])}</span>
        <b>${count(k)}</b></div>`).join("")}
      <button class="btn primary" id="g-deployed" style="width:100%;margin-top:8px"
        title="Fotografa lo schieramento e mette le ancore dove stanno i pezzi">Schieramento finito · comincia il turno 1</button>
      <div class="grid2" style="margin-top:6px">
        <button class="btn tiny" id="g-dice" title="Il vassoio: quello che esce finisce nel registro.">⚀ Tira i dadi</button>
        <button class="btn tiny" id="g-note">Annota…</button>
      </div>
      ${logHTML(esc)}`;
    host.querySelector("#g-deployed").addEventListener("click", () => ctx.act("fine dello schieramento", endDeploy));
    wireDiceAndNote(host, "schieramento");
    return;
  }

  const sc = score();
  const here = stepNow();
  const names = { A: S().armies.A.name || "Esercito A", B: S().armies.B.name || "Esercito B" };
  host.innerHTML = `
    <div class="turnbar">
      <button class="btn tiny" id="g-back" title="Fase precedente">‹</button>
      <div class="turnbar-mid">
        <b>Turno ${g.turn}</b>
        <span class="swatch" style="background:var(--army${g.army})"></span>
        <span class="tname">${esc(names[g.army])}</span>
      </div>
      <button class="btn tiny primary" id="g-next" title="Fase successiva">›</button>
    </div>
    <div class="phases">
      ${PHASES.map((p, i) => `<button class="btn tiny${i === g.phase ? " on" : ""}" data-phase="${i}">${p.label}</button>`).join("")}
    </div>
    <div class="steps">
      ${PHASES[g.phase].steps.map((st, i) => {
        const idx = g.phase * 4 + i;
        return `<button class="btn tiny${idx === g.step ? " on" : ""}" data-step="${idx}"
                        title="${esc(st.what)}">${esc(st.label)}</button>`;
      }).join("")}
    </div>
    <p class="note stepwhat">${esc(here.what)} <span class="mono">(p. ${here.page})</span></p>
    <div class="stepacts">
      ${here.does.filter(t => !STEP_SKIP.includes(t)).map(t =>
        `<button class="btn tiny ghost" data-act="${t}">${esc(ACTIONS[t] ? ACTIONS[t].label : t)}</button>`).join("")}
    </div>
    ${here.does.some(t => NEEDS_TARGET.includes(t)) ? `
      <label class="field steptarget">Bersaglio
        <select id="g-target">
          <option value="">— nessuno —</option>
          ${targetOptions()}
        </select>
      </label>` : ""}
    ${screenHTML()}
    <div class="readout"><span><span class="swatch" style="background:var(--armyA)"></span>${esc(names.A)}</span>
      <b>${sc.A.alivePts} pt in campo · −${sc.A.lostPts}</b></div>
    <div class="readout"><span><span class="swatch" style="background:var(--armyB)"></span>${esc(names.B)}</span>
      <b>${sc.B.alivePts} pt in campo · −${sc.B.lostPts}</b></div>
    ${objectivesReadout(esc, names)}
    <button class="btn primary" id="g-close" style="width:100%;margin-top:8px"
      title="Fotografa il tavolo com'è adesso e passa la mano">Chiudi il turno di ${esc(names[g.army])}</button>
    <div class="readout"><span>Registrate</span><b>${played ? played + (played === 1 ? " fotografia" : " fotografie") : "solo lo schieramento"}</b></div>
    ${endHTML(esc)}
    <div class="grid2" style="margin-top:6px">
      <button class="btn tiny" id="g-dice" title="Il vassoio: D6, D3, artiglieria e deviazione. Quello che esce finisce nel registro con turno e fase.">⚀ Tira i dadi</button>
      <button class="btn tiny" id="g-note">Annota…</button>
    </div>
    <div class="grid2" style="margin-top:6px">
      <button class="btn tiny" id="g-${played ? "open" : "redeploy"}">${played ? "Apri le partite" : "Torna allo schieramento"}</button>
      <button class="btn tiny" id="g-archive">Archivia il report</button>
    </div>
    <button class="btn tiny ghost" id="g-stop" style="width:100%;margin-top:6px;color:var(--bad)">Chiudi partita</button>
    ${lossesHTML(esc)}
    ${countersPanelHTML(esc)}
    ${logHTML(esc)}`;

  wireScreen(host);
  wireLosses(host);
  wireCountersPanel(host);
  /* Le frecce camminano di casella in casella — sedici passi fanno un
     turno — mentre i quattro pulsanti delle fasi saltano all'inizio
     della fase, che e' il gesto di chi gioca in fretta. */
  /* dall'ultima casella la freccia chiude il turno: se chiude anche il
     round, la durata casuale si tira come col pulsante grosso */
  host.querySelector("#g-next").addEventListener("click", () => {
    ctx.act("casella", () => advance(1));
    askLength();
  });
  host.querySelector("#g-back").addEventListener("click", () => ctx.act("casella", () => advance(-1)));
  host.querySelectorAll("[data-phase]").forEach(b => b.addEventListener("click", () =>
    ctx.act("fase", () => goStep(+b.dataset.phase * 4))));
  host.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () =>
    ctx.act("casella", () => goStep(+b.dataset.step))));

  /* Il gesto della Tappa 1: si preme quello che questa casella si
     aspetta, e la riga di registro se la scrive il motore. Se servono
     dadi passa dal vassoio, e quello che rientra e' quello che si e'
     visto rotolare. */
  host.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", async () => {
    const type = b.dataset.act;
    const u = selectedUnit();
    const t = NEEDS_TARGET.includes(type) ? pickedTarget() : null;
    const action = { type, unit: u || undefined, target: t || undefined,
                     a: u || undefined, b: t || undefined,
                     army: u ? u.army : game().army };
    /* Prima si chiede COSA serve, senza eseguire niente: se l'azione
       partisse qui, la riga sarebbe gia' scritta quando `act` fotografa
       lo stato, e l'annulla non la porterebbe piu' via. */
    const need = engine().asks(action);
    const label = ACTIONS[type] ? ACTIONS[type].label : type;
    if (!need.length) return ctx.act(label, () => dispatch(action));
    const rolls = await askDice(need, `Turno ${game().turn} · ${stepNow().full}`);
    ctx.act(label, () => dispatch(action, rolls));
  }));
  wireDiceAndNote(host, `turno ${g.turn} · ${here.full}`);
  host.querySelector("#g-close").addEventListener("click", () => {
    ctx.act("fine turno", closeTurn);
    askLength();
  });
  host.querySelector("#g-length").addEventListener("change", e =>
    ctx.act("durata", () => { game().meta.length = e.target.value; }));
  const redo = host.querySelector("#g-redeploy");
  if (redo) redo.addEventListener("click", () => ctx.act("torna allo schieramento", backToDeploy));
  const opn = host.querySelector("#g-open");
  if (opn) opn.addEventListener("click", () => emit("tab:show", "report"));
  host.querySelector("#g-archive").addEventListener("click", () => emit("report:archive"));
  host.querySelector("#g-stop").addEventListener("click", async () => {
    if (await askConfirm("L'ultimo turno viene fotografato e il punteggio ricalcolato.",
                         { title:"Chiudere la partita?" }))
      ctx.act("fine partita", stop);
  });
}
