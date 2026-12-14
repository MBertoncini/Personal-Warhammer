/* Chi guarda una mossa avanti (src/ricerca.js), e i pezzi dell'arbitro
 * che gli servono: la copia della partita, il valore di una posizione,
 * lo scontro di piu' caricatori sullo stesso bersaglio.
 *
 * Si lancia con:  node test/ricerca.mjs
 */
import fs from 'node:fs';
import * as AR from '../src/arbitro.js';
import * as AG from '../src/agente.js';
import * as D from '../src/dice.js';
import * as PR from '../src/profiles.js';
import * as MG from '../src/magic.js';
import { agenteRicerca } from '../src/ricerca.js';

let fails = 0;
const ok = (label, cond) => {
  console.log((cond ? '  ok   ' : '  FAIL ') + label);
  if (!cond) fails++;
};
const MM = 25.4;
const dati = f => JSON.parse(fs.readFileSync(new URL('../dati/' + f, import.meta.url), 'utf8'));
PR.useProfiles(dati('profili.json'));
const liste = dati('liste.json');
const A = liste.find(l => l.id === 'lmtl5sa4300nt'), B = liste.find(l => l.id === 'lmtl5sn694u6w');   // «La Strada delle Pietre»
const casella = id => AR.CASELLE.findIndex(c => c.id === id);
const tavolo = posti => {
  const G = AR.newBattle({ A, B, scenario: 'bm-strada', primo: 'A' });
  G.schierando = false;
  for (const [nome, x, y, rot] of posti){
    const u = G.units.find(v => v.name === nome);
    u.placed = true; u.x = x * MM; u.y = y * MM; u.rot = rot;
  }
  return G;
};

console.log('la copia della partita');
{
  const G = tavolo([['Skink Skirmishers 1', 24, 26, 0], ['Black Orc Mobs', 24, 10, 180]]);
  G.casella = casella('mosse'); G.army = 'A';
  const sk = G.units.find(u => u.name === 'Skink Skirmishers 1');
  const prima = { y: sk.y, log: G.log.length, moved: sk.moved };
  const T = AR.clona(G);
  const av = AR.options(T).list.find(x => x.id === 'avanza' && x.uid === sk.uid);
  AR.apply(T, av);
  ok('una mossa sulla copia non tocca la partita vera',
     sk.y === prima.y && G.log.length === prima.log && sk.moved === prima.moved);
  ok('e sulla copia la mossa c è', T.units.find(u => u.uid === sk.uid).y < prima.y && T.log.length > 0);
}

console.log('\nil valore di una posizione');
{
  const G = tavolo([['Skink Skirmishers 1', 24, 26, 0], ['Temple Guard', 12, 28, 0], ['Black Orc Mobs', 24, 10, 180], ['Orc Mobs', 36, 12, 180]]);
  G.casella = casella('mosse'); G.army = 'A';
  const a = AR.valuta(G, 'A'), b = AR.valuta(G, 'B');
  ok(`senza mischie, il valore per una parte è l opposto di quello per l altra (${a.toFixed(1)} e ${b.toFixed(1)})`,
     Math.abs(a + b) < 1e-6);
  const orc = G.units.find(u => u.name === 'Orc Mobs');
  orc.lost = 10;
  ok('un nemico mezzo morto vale di più anche prima che il punteggio lo conti', AR.valuta(G, 'A') > a);
}

console.log('\nil fuoco atteso');
{
  /* i Quarrellers dei Nani contro gli Orchi: balestre da 30″ */
  const N = liste.find(l => l.id === 'lmv3a5cn5yf0u'), O = liste.find(l => l.id === 'lmugl4zwpzy5r');
  const campo = (posti, { turno = 1, army = 'A', cas = 'mosse' } = {}) => {
    const G = AR.newBattle({ A: N, B: O, scenario: 'bm-strada', primo: 'A' });
    G.schierando = false; G.primo = 'A'; G.turno = turno; G.army = army; G.casella = casella(cas);
    G.terrain = []; G.sc = { ...G.sc, terrain: [] };
    for (const [re, a, x, y, rot] of posti){
      const u = G.units.find(v => v.army === a && re.test(v.name) && !v.placed);
      u.placed = true; u.x = x * MM; u.y = y * MM; u.rot = rot;
    }
    return G;
  };
  const tira = (G, re) => G.units.find(u => u.placed && re.test(u.name));
  const Q = /quarrel|crossbow/i, OO = /^black orc mob/i;
  const base = [[Q, 'A', 24, 30, 0], [OO, 'B', 24, 12, 180]];

  const G = campo(base), q = tira(G, Q);
  const ora = AR.fuocoAtteso(G, 'A', { ora: true });
  ok(`chi ha un nemico a tiro vale qualcosa (${ora.toFixed(1)} punti), e chi non ha archi niente`, ora > 0 && AR.fuocoAtteso(G, 'B') === 0);
  /* lo stesso numero dell'elenco dei tiri, che lo scrive a chi gioca */
  G.casella = casella('tiro');
  const o = AR.options(G).list.find(x => x.id === 'tira' && x.uid === q.uid), t = G.units.find(u => u.uid === o.target);
  ok(`ed è lo stesso conto dell elenco dei tiri (≈ ${o.attesa.toFixed(2)} perdite)`,
     Math.abs(AR.fuocoAtteso(G, 'A', { ora: true }) - o.attesa / t.models * t.pts) < 1e-6);
  q.shot = true;
  ok('chi ha già tirato in questo turno non tira più', AR.fuocoAtteso(G, 'A', { ora: true }) === 0);
  ok('ma nel prossimo sì', AR.fuocoAtteso(G, 'A') > 0);
  q.shot = false; q.moved = { kind: 'march', inches: 6 };
  ok('chi ha marciato non tira in questo turno (p. 137), e nel prossimo torna a tirare da fermo',
     AR.fuocoAtteso(G, 'A', { ora: true }) === 0 && Math.abs(AR.fuocoAtteso(G, 'A') - ora) < 1e-6);
  ok('e il conto non lascia segni sull unità', q.moved.kind === 'march' && !q.shot);

  const lontano = campo([[Q, 'A', 24, 46, 0], [OO, 'B', 24, 3, 180]]);
  ok('fuori portata, anche muovendosi, non vale niente', AR.fuocoAtteso(lontano, 'A') === 0);
  const ultimo = campo(base, { turno: 99 }); ultimo.rounds = 99;
  ok('nell ultimo turno il fuoco del turno dopo non esiste', AR.fuocoAtteso(ultimo, 'A') === 0 && AR.fuocoAtteso(ultimo, 'A', { ora: true }) > 0);

  /* chi sta sotto le balestre lo sa: è il difetto che c'era */
  const L = campo(base, { army: 'B' });
  const con = { ...AR.PESI, tiro: 0.5, tiroOra: 0.5, tiroDopo: 0.25 }, senza = { ...AR.PESI, tiro: 0, tiroOra: 0, tiroDopo: 0 };
  ok('con i pesi accesi, stare sotto le balestre costa a chi ci sta', AR.valuta(L, 'B', con) < AR.valuta(L, 'B', senza));
  ok('e il valore resta l opposto per le due parti', Math.abs(AR.valuta(L, 'A', con) + AR.valuta(L, 'B', con)) < 1e-6);
  ok('di suo sono spenti: misurati, non fanno vincere di più', AR.valuta(L, 'B') === AR.valuta(L, 'B', senza));

  /* due tiratori non abbattono due volte lo stesso modello */
  const uno = campo(base), bers = tira(uno, OO);
  bers.lost = bers.models - 1;
  ok('un bersaglio non vale più di quello che ne resta', AR.fuocoAtteso(uno, 'A') <= bers.pts / bers.models + 1e-6);
}

console.log('\ni dardi magici attesi');
{
  const magia = MG.makeMagic(dati('magia/domini.json'));
  /* due sciamani di Livello 4 nella stessa lista: uno lancia, e dall'altra
     parte, quando serve, ce n'e' uno che dissolve */
  const W = liste.find(l => l.id === 'lmugl4zw1fft7');
  const G = AR.newBattle({ A: W, B: W, scenario: 'bm-strada', primo: 'A', magia });
  G.schierando = G.preparando = false; G.primo = 'A'; G.army = 'A'; G.turno = 1; G.casella = casella('tiro');
  G.terrain = []; G.sc = { ...G.sc, terrain: [] };
  const mago = G.units.find(u => u.army === 'A' && u.mago), orc = G.units.find(u => u.army === 'B' && u.name === 'Orc Mobs 1');
  ok('nella lista c è un mago', !!mago);
  mago.placed = true; mago.x = 24 * MM; mago.y = 28 * MM; mago.rot = 0;
  orc.placed = true; orc.x = 24 * MM; orc.y = 14 * MM; orc.rot = 180;
  mago.mago.vincolati = [];
  const id = dati('magia/domini.json').domini.flatMap(d => d.spells).find(s => s.name === 'Fireball').id;
  const soloArchi = (mago.mago.known = [], AR.fuocoAtteso(G, 'A', { ora: true }));
  mago.mago.known = [id];
  const con = AR.fuocoAtteso(G, 'A', { ora: true });
  ok(`una Fireball a portata vale qualcosa (${(con - soloArchi).toFixed(1)} punti)`, con > soloArchi);
  mago.mago.cast = { key: '1:A', ids: [id] };
  ok('già tentata in questo turno, non più (p. 108)', AR.fuocoAtteso(G, 'A', { ora: true }) === soloArchi);
  mago.mago.cast = null;
  const sciamano = G.units.find(u => u.army === 'B' && u.mago);
  /* a zero punti, perche' non sia lui il bersaglio migliore */
  Object.assign(sciamano, { placed: true, x: 30 * MM, y: 14 * MM, rot: 180, pts: 0 });
  const contro = AR.fuocoAtteso(G, 'A', { ora: true });
  ok(`un mago nemico che può dissolvere la fa valere meno (${contro.toFixed(1)})`, contro > 0 && contro < con);

  /* chi prova gli incantesimi prima di lanciarli: la scelta e' una di
     quelle dell'arbitro, e i dadi veri non si muovono */
  orc.y = 20 * MM;
  const o = AR.options(G);
  D.setSource(D.seeded(9));
  const r = await agenteRicerca({ AR, incanta: true }).scegli({ opzioni: o, stato: G });
  const dopo = D.roll(6).join();
  D.setSource(D.seeded(9));
  ok(`provando gli incantesimi ne sceglie uno dell elenco («${r.scelta.id}» su ${r.scelta.contro})`, r.scelta.id === 'lancia' && o.list.includes(r.scelta));
  ok('e i dadi veri restano quelli, e la partita anche', dopo === D.roll(6).join() && !mago.mago.cast);
}

console.log('\nlo scontro di più caricatori (p. 153)');
{
  const G = tavolo([['Temple Guard', 24, 26, 0], ['Bastiladon', 30, 26, 0], ['Orc Mobs', 24, 10, 180]]);
  const tg = G.units.find(u => u.name === 'Temple Guard'), bas = G.units.find(u => u.name === 'Bastiladon');
  const orc = G.units.find(u => u.name === 'Orc Mobs');
  const uno = AR.scontroDiGruppo(G, [{ u: tg, lato: 'fronte' }], orc);
  const due = AR.scontroDiGruppo(G, [{ u: tg, lato: 'fronte' }, { u: bas, lato: 'fianco' }], orc);
  ok('da solo è lo stesso conto dello scontro atteso', uno.valore === AR.scontroAtteso(G, tg, orc).valore);
  ok(`in due si fanno più ferite e si vince di più (${uno.date} → ${due.date} ferite, ${uno.diff} → ${due.diff} di risultato)`,
     due.date > uno.date && due.diff > uno.diff && due.rottaLui >= uno.rottaLui);
}

console.log('\nla rotta attesa segue le regole del test vero (p. 154)');
{
  const prova = (cambia = () => {}) => {
    const G = tavolo([['Temple Guard', 24, 19, 0], ['Orc Mobs', 24, 10, 180]]);
    const tg = G.units.find(u => u.name === 'Temple Guard'), orc = G.units.find(u => u.name === 'Orc Mobs');
    cambia(tg, orc);
    return AR.scontroAtteso(G, tg, orc, 'fronte', 'fronte', { inches: 6 });
  };
  const regola = nome => u => { u.rules = [...(u.rules || []), nome]; };
  const base = prova();
  ok(`la Temple Guard in media vince di ${base.diff}, e rompe gli Orchi il ${Math.round(base.rottaLui * 100)}%`, base.diff > 0 && base.rottaLui > 0);
  ok('chi è Unbreakable non rompe mai', prova((tg, orc) => regola('Unbreakable')(orc)).rottaLui === 0);
  ok('il Terrore di chi vince lo fa rompere di più (−1 al Comando)', prova(tg => regola('Terror')(tg)).rottaLui > base.rottaLui);
  const pochi = prova((tg, orc) => { orc.lost = orc.models - 5; });
  ok(`chi è schiacciato dal doppio della Forza d Unità non ripiega, e rompe di più (${Math.round(pochi.rottaLui * 100)}%)`, pochi.rottaLui > base.rottaLui);

  /* chi cade prima di menare non mena (pp. 146 e 150) */
  const svelti = prova(tg => { tg.stats = { ...tg.stats, I: '9' }; }), lenti = prova((tg, orc) => { orc.stats = { ...orc.stats, I: '10' }; tg.stats = { ...tg.stats, I: '1' }; });
  const tardi = prova((tg, orc) => { orc.stats = { ...orc.stats, I: '10' }; tg.stats = { ...tg.stats, I: '1' }; });
  ok(`e vale anche per chi carica, contro un nemico più svelto (${tardi.date} invece di ${svelti.date})`, tardi.date < svelti.date);
  ok(`chi mena dopo mena con meno modelli (${svelti.prese} ferite invece di ${lenti.prese})`, svelti.prese < lenti.prese);
}
{
  /* in media pari, o quasi: i dadi oscillano, e prima la rotta era zero */
  const G = tavolo([['Skink Skirmishers 1', 24, 14.2, 0], ['Orc Mobs', 24, 10, 180]]);
  const sk = G.units.find(u => u.name === 'Skink Skirmishers 1'), orc = G.units.find(u => u.name === 'Orc Mobs');
  orc.lost = orc.models - 4;
  const r = AR.scontroAtteso(G, sk, orc, 'fronte', 'fronte', { inches: 3 });
  ok(`con il risultato in bilico (${r.diff}) possono rompere tutti e due (${Math.round(r.rottaLui * 100)}% e ${Math.round(r.rottaMia * 100)}%)`,
     Math.abs(r.diff) < 2 && r.rottaLui > 0 && r.rottaMia > 0);
}

console.log('\nda che probabilità l euristica carica');
{
  const carica = async (chance, estro) => {
    const list = [{ id: 'carica', uid: 1, target: 2, nome: 'A', contro: 'B', chance, esito: 20, why: '' }, { id: 'avanti', why: '' }];
    const r = await AG.agenteEuristico({ estro }).scegli({ opzioni: { casella: 'cariche', who: 'A', list }, stato: {} });
    return !!r.scelta && r.scelta.id === 'carica';
  };
  ok('una carica al 25% che rende si prova', await carica(0.25) === true);
  ok('una al 5% no', await carica(0.05) === false);
  const soglie = Array.from({ length: 60 }, (_, i) => AG.pianoDa(D.seeded(i + 1)).carica);
  ok(`con l estro la soglia sta fra il 10 e il 30% (${Math.min(...soglie)}–${Math.max(...soglie)})`, soglie.every(v => v >= 0.1 && v <= 0.3) && new Set(soglie).size > 5);
}

console.log('\nchi guarda avanti');
{
  /* gli Skink a un pollice dai Black Orc: la carica arriva sempre, e ci
     si perde. L'euristica di prima caricava lo stesso; chi guarda avanti
     no. */
  const G = tavolo([['Skink Skirmishers 1', 24, 14.2, 0], ['Black Orc Mobs', 24, 10, 180]]);
  G.casella = casella('cariche'); G.army = 'A';
  const o = AR.options(G);
  const c = o.list.find(x => x.id === 'carica');
  ok(`la carica porta quanto rende (${c && c.esito} punti, arriva il ${c && Math.round(c.chance * 100)}%)`, !!c && c.esito < 0);
  const r = await agenteRicerca({ AR }).scegli({ opzioni: o, stato: G });
  ok(`chi guarda avanti non carica per perderci («${r.scelta.id}»)`, r.scelta.id === 'avanti');
  const e = await AG.agenteEuristico({}).scegli({ opzioni: o, stato: G });
  ok(`e nemmeno l euristica, adesso che legge «esito» («${e.scelta.id}»)`, e.scelta.id !== 'carica');
}
{
  /* la Temple Guard sugli Orc Mobs: rende, e carica */
  const G = tavolo([['Temple Guard', 24, 19, 0], ['Orc Mobs', 24, 10, 180]]);
  G.casella = casella('cariche'); G.army = 'A';
  const o = AR.options(G);
  const r = await agenteRicerca({ AR }).scegli({ opzioni: o, stato: G });
  ok(`quando rende, carica («${r.scelta.id}»: ${String(r.perche).slice(0, 70)}…)`, r.scelta.id === 'carica');
}
{
  /* il movimento provato: gli Skink davanti ai Black Orc non vanno a
     farsi caricare */
  const G = tavolo([['Skink Skirmishers 1', 24, 26, 0], ['Black Orc Mobs', 24, 10, 180]]);
  G.casella = casella('mosse'); G.army = 'A';
  /* in mezzo c'e' il tesoro centrale, a (24, 18): andarlo a prendere e'
     un'altra domanda, e qui l'opzione si toglie */
  const o = { ...AR.options(G) };
  o.list = o.list.filter(x => x.id !== 'obiettivo');
  D.setSource(D.seeded(5));
  const r = await agenteRicerca({ AR }).scegli({ opzioni: o, stato: G });
  const dopo = D.roll(6).join();
  D.setSource(D.seeded(5));
  const senza = D.roll(6).join();
  ok(`provando le mosse, gli Skink non avanzano sotto la carica («${r.scelta.id}»)`, r.scelta.id !== 'avanza' && /guardando/.test(r.perche));
  ok('e i dadi della partita vera restano quelli: le prove tirano su una sorgente a parte', dopo === senza);
}
{
  /* una partita intera, e nessuna mossa rifiutata */
  D.setSource(D.seeded(3));
  const G = AR.newBattle({ A, B, scenario: 'bm-strada' });
  const rifiutate = [];
  const e = await AG.giocaPartita(AR, G, { A: agenteRicerca({ AR }), B: AG.agenteEuristico({}),
    onPasso: x => { if (!x.esito.ok) rifiutate.push(`${x.mossa && x.mossa.id}: ${x.esito.text}`); } });
  if (rifiutate.length) console.log('       ' + rifiutate.slice(0, 4).join(' | '));
  ok('una partita intera con chi guarda avanti finisce, e senza mosse rifiutate', G.finita && !!e && rifiutate.length === 0);
}

console.log('\nguardando un turno avanti (orizzonte «suo»)');
{
  /* gli Skink davanti ai Black Orc, di nuovo: adesso la carica la
     subiscono davvero nella copia, e la mischia si gioca */
  const G = tavolo([['Skink Skirmishers 1', 24, 26, 0], ['Black Orc Mobs', 24, 10, 180]]);
  G.casella = casella('mosse'); G.army = 'A';
  const o = { ...AR.options(G) };
  o.list = o.list.filter(x => x.id !== 'obiettivo');
  D.setSource(D.seeded(5));
  const r = await agenteRicerca({ AR, orizzonte: 'suo' }).scegli({ opzioni: o, stato: G });
  const dopo = D.roll(6).join();
  D.setSource(D.seeded(5));
  ok(`giocando il turno dei Black Orc, gli Skink non avanzano sotto la carica («${r.scelta.id}»)`, r.scelta.id !== 'avanza' && /guardando/.test(r.perche));
  ok('e i dadi della partita vera restano quelli', dopo === D.roll(6).join());
}
{
  /* una partita intera: a ogni decisione la partita vera e la sua
     sorgente di dadi sono quelle di prima. Le copie giocano un turno
     intero — magia, mischie, fughe — e una cosa condivisa per sbaglio
     cambierebbe la partita vera */
  const foto = S => JSON.stringify(S, (k, v) => k === 'M' || k === 'log' || k === 'cache' || typeof v === 'function' ? undefined
    : v instanceof Set ? [...v] : v instanceof Map ? [...v] : v);
  D.setSource(D.seeded(3));
  const G = AR.newBattle({ A, B, scenario: 'bm-strada' });
  const R = agenteRicerca({ AR, orizzonte: 'suo', campioni: 1 });
  let toccate = 0, chiamate = 0;
  const spia = { nome: 'spia', async scegli(ctx){
    const prima = foto(ctx.stato), src = D.getSource();
    const r = await R.scegli(ctx);
    chiamate++;
    if (foto(ctx.stato) !== prima || D.getSource() !== src) toccate++;
    return r;
  } };
  const rifiutate = [];
  await AG.giocaPartita(AR, G, { A: spia, B: AG.agenteEuristico({}),
    onPasso: x => { if (!x.esito.ok) rifiutate.push(`${x.mossa && x.mossa.id}: ${x.esito.text}`); } });
  if (rifiutate.length) console.log('       ' + rifiutate.slice(0, 4).join(' | '));
  ok(`la partita finisce, senza mosse rifiutate (${chiamate} decisioni)`, G.finita && rifiutate.length === 0 && chiamate > 20);
  ok(`e nessuna decisione tocca la partita vera o i suoi dadi (${toccate} su ${chiamate})`, toccate === 0);
}

console.log(fails ? `\n${fails} prove fallite` : '\ntutte le prove passano');
process.exit(fails ? 1 : 0);
