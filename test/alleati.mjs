/* Due liste dalla stessa parte (src/alleati.js), e le unità nuove della
 * collezione nel Laboratorio.
 *
 * Il 2 contro 1 del circolo — Tommaso e Kevin, 500 punti a testa,
 * contro Michele con 1000 — sta tutto nell'archivio, ed è quello che si
 * gioca qui: la lista unita, i due generali, il punteggio, e una partita
 * intera dell'arbitro.
 *
 * Si lancia con:  node test/alleati.mjs
 */
import fs from 'node:fs';
import * as AR from '../src/arbitro.js';
import * as AG from '../src/agente.js';
import * as D from '../src/dice.js';
import * as PR from '../src/profiles.js';
import * as MV from '../src/movement.js';
import * as SE from '../src/serie.js';
import * as CB from '../src/combat.js';
import * as MT from '../src/mounts.js';
import * as PS from '../src/psych.js';
import * as EF from '../src/effects.js';
import { unisci, idAlleanza, eAlleanza, partiDi } from '../src/alleati.js';
import { usaArchivio } from '../src/costruttori.js';
import { spazio } from '../src/spazio.js';

let fails = 0;
const ok = (label, cond) => {
  console.log((cond ? '  ok   ' : '  FAIL ') + label);
  if (!cond) fails++;
};
const dati = f => JSON.parse(fs.readFileSync(new URL('../dati/' + f, import.meta.url), 'utf8'));
PR.useProfiles(dati('profili.json'));
const liste = dati('liste.json');
const lista = id => liste.find(l => l.id === id);
const tommaso = lista('lmww1t46h12dr'), kevin = lista('lmww1uky844go'), michele = lista('lmww1x3x4zaui');
/* «Michele 1»: la lista nuova di Michele, con l'Oldblood sul Carnosauro,
   gli sciami e le due Salamander, quella con cui si gioca il 2 contro 1 */
const michele1 = lista('lmx8v5wi2u3be');

console.log('due liste diventano una');
{
  const L = unisci(tommaso, kevin);
  ok('le unità una dopo l altra', L.units.length === tommaso.units.length + kevin.units.length &&
     L.units[tommaso.units.length].name === kevin.units[0].name);
  ok('ognuna sa da quale lista viene', L.units.every((u, i) => u.alleato === (i < tommaso.units.length ? 0 : 1)));
  ok('i punti sono la somma', L.points === (tommaso.points || 0) + (kevin.points || 0));
  ok('e il nome le dice tutte e due', L.name === 'Tommaso + Kevin' && L.info.alleati.join() === 'Tommaso,Kevin');
  ok('un contingente per lista, con il suo generale',
     L.alleati.length === 2 && L.alleati[0].general != null && L.alleati[1].general >= tommaso.units.length);
  ok('l id della coppia si riconosce e si divide', eAlleanza(L.id) && partiDi(L.id).join() === [tommaso.id, kevin.id].join() &&
     L.id === idAlleanza(tommaso.id, kevin.id));
  ok('una lista sola resta com e', unisci(tommaso, null) === tommaso);
  ok('le liste di partenza non si toccano', !tommaso.units.some(u => 'alleato' in u));

  /* la scheda di preparazione si rinumera: il capo che la seconda lista
     mette nel suo reggimento 2 sta nel reggimento 2 + n */
  const a = { id: 'a', name: 'Prima', points: 100, units: [{ name: 'Capo', models: 1, pts: 50, slot: 'Characters' }, { name: 'Fanti', models: 10, pts: 50 }],
              prep: { general: 0, bsb: null, units: { 0: { con: 1 } } } };
  const b = { id: 'b', name: 'Seconda', points: 100, units: [{ name: 'Capo B', models: 1, pts: 50, slot: 'Characters' }, { name: 'Fanti B', models: 10, pts: 50 }],
              prep: { general: 0, bsb: 0, units: { 0: { con: 1, level: 2 } } } };
  const U = unisci(a, b);
  ok('la scheda di preparazione si rinumera', U.prep.units[2].con === 3 && U.prep.units[2].level === 2 && U.prep.units[0].con === 1);
  ok('e il generale e lo stendardo della seconda lista anche', U.alleati[1].general === 2 && U.alleati[1].bsb === 2);
}

console.log('\nl arbitro: due generali da una parte');
{
  const L = unisci(tommaso, kevin);
  const S = AR.newBattle({ A: L, B: michele, scenario: 'bm-strada' });
  ok('un generale per lista', S.generali.A.length === 2 && S.generali.A.every(Boolean) && S.generali.A[0] !== S.generali.A[1]);
  ok('e la parte con una lista sola non ne ha una seconda', S.generali.B.length === 0 && S.generale.B);
  const [g0, g1] = S.generali.A.map(uid => S.units.find(u => u.uid === uid));
  ok('ogni generale è della sua lista', g0.alleato === 0 && g1.alleato === 1);
  /* un capo non entra nei reggimenti dell altra lista */
  const fantiDi = k => S.units.find(u => u.army === 'A' && u.alleato === k && (u.models || 1) > 4 && !/character/i.test(u.slot || ''));
  ok('un capo non si unisce ai reggimenti dell alleato', !AR.stannoInsieme(g0, fantiDi(1)));

  /* il punteggio: morto il generale della seconda lista, l altra parte
     prende il bonus, e morti tutti e due lo prende due volte */
  const prima = AR.punteggio(S).parti.B.generale;
  g1.dead = true;
  const uno = AR.punteggio(S).parti.B.generale;
  g0.dead = true;
  const due = AR.punteggio(S).parti.B.generale;
  ok(`ogni generale perso vale i suoi punti (${prima} → ${uno} → ${due})`, prima === 0 && uno > 0 && due === 2 * uno);
}

console.log('\nuna partita intera, 2 contro 1');
{
  const L = unisci(tommaso, kevin);
  const tutte = await SE.giocaSerie({ AR, AG, D, liste: { x: L, y: michele }, nomi: { x: L.name, y: michele.name },
                                      scenario: 'bm-strada', partite: 1, seme: 3, specchio: true,
                                      agente: (tag, nome) => AG.agenteEuristico({ nome }) });
  ok('si gioca fino in fondo, da tutti e due i lati', tutte.length === 2 && tutte.every(p => p.turno >= 1 && p.label));
  ok('e nessuna unità resta fuori dallo schieramento', tutte.every(p => !p.fuori.length));
  /* e con la lista nuova di Michele, quella delle regole speciali */
  const nuove = await SE.giocaSerie({ AR, AG, D, liste: { x: L, y: michele1 }, nomi: { x: L.name, y: michele1.name },
                                      scenario: 'bm-strada', partite: 1, seme: 5, specchio: true,
                                      agente: (tag, nome) => AG.agenteEuristico({ nome }) });
  ok('anche contro «Michele 1», fino in fondo', nuove.length === 2 && nuove.every(p => p.turno >= 1 && p.label && !p.fuori.length));
}
console.log('\nle regole speciali del 2 contro 1, sulle liste vere');
{
  const I = AR.interni;
  const nuova = () => { const G = AR.newBattle({ A: unisci(tommaso, kevin), B: michele1, scenario: 'bm-strada', primo: 'A' }); G.schierando = false; return G; };
  const di = (G, army, re) => G.units.find(u => u.army === army && re.test(u.name));
  const metti = (u, x, y, rot) => { u.placed = true; u.x = x; u.y = y; u.rot = rot; return u; };
  const G = nuova();
  const boar = di(G, 'A', /^Orc Boar Boy/), carri = di(G, 'A', /^Orc Boar Chariots/), neri = di(G, 'A', /^Black Orc Mobs/);
  const lupi = di(G, 'A', /^Goblin Wolf Rider/), gob = di(G, 'A', /^Night Goblin Mobs/);
  const old = di(G, 'B', /^Saurus Oldblood/), saurus = di(G, 'B', /^Saurus Warriors/), sciame = di(G, 'B', /^Jungle Swarms/);
  const [sal1, sal2] = G.units.filter(u => u.army === 'B' && /^Salamander Packs/.test(u.name));
  ok('le unità che servono ci sono tutte', [boar, carri, neri, lupi, gob, old, saurus, sciame, sal1, sal2].every(Boolean));

  /* Counter Charge (p. 167): i Boar Boyz contro il Carnosauro che li carica di fronte */
  ok('Counter Charge: i Boar Boyz caricati di fronte dal Carnosauro contrattaccano',
     !!I.contrattaccoPossibile(G, old, boar, { side: 'fronte', dist: 12 }, 7));
  ok('non se il Carnosauro li prende di fianco', !I.contrattaccoPossibile(G, old, boar, { side: 'fianco', dist: 12 }, 7));
  ok('non se a caricarli è la fanteria', !I.contrattaccoPossibile(G, saurus, boar, { side: 'fronte', dist: 12 }, 4));
  ok('non se chi carica parte più vicino del suo Movimento', !I.contrattaccoPossibile(G, old, boar, { side: 'fronte', dist: 5 }, 7));
  boar.contro = I.chiave(G);
  ok('e una volta per turno', !I.contrattaccoPossibile(G, old, boar, { side: 'fronte', dist: 12 }, 7));
  boar.contro = null;

  /* Steady in the Ranks (p. 190): conta la Forza d'Unità di chi prende il fianco */
  ok(`Steady in the Ranks: la Salamander (Forza d'Unità ${AR.usConCapi(G, sal1)}) non scompagina i Black Orc`,
     AR.usConCapi(G, sal1) < 10 && I.saldaNeiRanghi(G, neri, sal1));
  ok(`i Black Orc (Forza d'Unità ${AR.usConCapi(G, neri)}) non scompaginano i Saurus`, I.saldaNeiRanghi(G, saurus, neri));
  ok(`gli sciami (Forza d'Unità ${AR.usConCapi(G, sciame)}) sì`, AR.usConCapi(G, sciame) >= 10 && !I.saldaNeiRanghi(G, neri, sciame));
  ok('e chi non ha la regola non tiene', !I.saldaNeiRanghi(G, gob, sciame));

  /* chi toglie la vista e chi no */
  ok('Large Target: verso il Carnosauro la vista passa sopra i lupi', I.nonBlocca(gob, old, lupi));
  ok('verso i Saurus no', !I.nonBlocca(gob, saurus, lupi));
  ok('Insignificant: lo sciame non blocca la vista a nessuno', I.nonBlocca(gob, saurus, sciame));
  ok('Chariot Runners: il carro guarda attraverso i lupi amici', I.nonBlocca(carri, saurus, lupi));
  ok('non attraverso i Black Orc', !I.nonBlocca(carri, saurus, neri));
  ok('e chi tira al Carnosauro non conta il riparo', I.coperturaDi(G, old, gob) === '');

  /* Beast Handlers: tre Handler, e con 5+ la ferita la prende uno di loro */
  ok('ogni Salamander Pack porta i suoi tre Handler', MT.handlersLeft(sal1) === 3 && MT.hasHandlers(sal1));
  ok('e gli Handler menano con la bestia', MT.herdRows(sal1).some(r => /handler/i.test(r.chi)));
  D.setSource(() => 5);
  const h = CB.handlerRolls(3, 2);
  ok('due ferite, due 5: cadono due Handler e la bestia non ne prende', h.killed === 2 && h.wounds === 0);
  ok('finiti gli Handler, le ferite tornano alla bestia', CB.handlerRolls(1, 3).wounds === 2);
  D.setSource(() => 3);                 // la sorgente dà la faccia meno uno: 4
  ok('con 4 la ferita resta alla bestia', CB.handlerRolls(3, 2).killed === 0);
  D.setSource(D.seeded(1));

  /* Reserve Move: chi non ha marciato muove ancora dopo il tiro */
  metti(sal1, 400, 900, 180); metti(sal2, 900, 900, 180);
  G.army = 'B';
  sal1.moved = { kind: 'march' }; sal2.moved = { kind: 'move' };
  ok('Reserve Move: si apre dopo il tiro', I.apriRiserva(G) && G.riserva === I.chiave(G));
  ok('solo per chi non ha marciato', sal2.riservista === I.chiave(G) && sal1.riservista !== I.chiave(G) && !sal2.moved);
  I.chiudiRiserva(G);
  ok('e chi non la usa torna com era', sal2.moved && sal2.moved.kind === 'move' && !sal2.riservista);
  ok('una volta sola per turno', !I.apriRiserva(G));

  /* No One Cares: nessun Panico per lo sciame */
  ok('No One Cares: lo sciame distrutto non manda nessuno al Panico',
     !PS.panicCheck({ cause: 'destroyed', me: PS.psychOf(saurus), source: PS.psychOf(sciame), dist: 2 }).must);
  ok('i Saurus distrutti sì', PS.panicCheck({ cause: 'destroyed', me: PS.psychOf(sciame), source: PS.psychOf(saurus), dist: 2 }).must);

  /* Blood Frenzy: l'attacco in più è del Carnosauro, non del cavaliere */
  EF.addEffect(old, { id: 'bloodFrenzy', from: 'Blood Frenzy', page: 12, flags: { frenzy: true } });
  const c = CB.combatant(old, { charged: true });
  ok('Blood Frenzy: in carica l attacco in più va alla bestia', c.frenzyBeast === 1 && !c.frenzyA);
}

console.log('\nil Rallying Cry, anche da dentro un reggimento');
{
  const G = AR.newBattle({ A: unisci(tommaso, kevin), B: michele1, scenario: 'bm-strada', primo: 'A' });
  G.schierando = false;
  const metti = (u, x, y, rot) => { u.placed = true; u.x = x; u.y = y; u.rot = rot; return u; };
  const neri = G.units.find(u => u.army === 'A' && /^Black Orc Mobs/.test(u.name));
  const boss = G.units.find(u => u.army === 'A' && /^Black Orc Bigboss/.test(u.name));
  const gob = G.units.find(u => u.army === 'A' && /^Night Goblin Mobs/.test(u.name));
  metti(neri, 600, 300, 0); metti(gob, 600, 500, 0);
  boss.join = { host: neri.uid };
  ok('il Bigboss sta dentro i Black Orc', AR.capiDi(G, neri).includes(boss));
  gob.fled = true;
  G.army = 'A';
  const gridi = AR.interni.opzioniRaduno(G).filter(x => x.id === 'grido');
  ok('e grida ai Night Goblin in fuga', gridi.some(x => x.uid === boss.uid && x.target === gob.uid));
}

console.log('\nVanguard: prima del primo turno muovono solo gli sciami');
{
  const G = AR.newBattle({ A: unisci(tommaso, kevin), B: michele1, scenario: 'bm-strada', primo: 'A' });
  G.schierando = false;
  const metti = (u, x, y, rot) => { u.placed = true; u.x = x; u.y = y; u.rot = rot; return u; };
  const sciame = G.units.find(u => u.army === 'B' && /^Jungle Swarms/.test(u.name));
  const saurus = G.units.find(u => u.army === 'B' && /^Saurus Warriors/.test(u.name));
  const gob = G.units.find(u => u.army === 'A' && /^Night Goblin Mobs/.test(u.name));
  metti(sciame, 400, 1000, 180); metti(saurus, 800, 1000, 180); metti(gob, 600, 300, 0);
  ok('si apre la mossa d avanguardia', AR.interni.apriAvanguardia(G) && G.pending && G.pending.kind === 'avanguardia');
  const l = AR.options(G).list;
  ok('a muovere è solo lo sciame, senza marcia', l.some(x => x.uid === sciame.uid) &&
     l.every(x => x.id === 'avanti' || x.uid === sciame.uid) && !l.some(x => x.id === 'marcia'));
  const mossa = l.find(x => x.id === 'avanza') || l.find(x => x.id !== 'avanti');
  AR.apply(G, mossa);
  ok('fatta la mossa, lo sciame non carica nel primo turno', sciame.avanguardia === true && !sciame.moved);
}

console.log('\nle unità nuove della collezione nel Laboratorio');
{
  usaArchivio(liste);
  const catalogo = dati('catalogo.json');
  const liz = spazio('liz', { pool: 'collezione', punti: 1000, catalogo });
  const og = spazio('og', { pool: 'collezione', punti: 1000, catalogo });
  for (const k of ['cohorts', 'swarms', 'salamander'])
    ok(`le Lucertole hanno ${k}`, liz.voci.some(v => v.k === k));
  ok('le Salamander sono due, come in vetrina', liz.voci.find(v => v.k === 'salamander').max === 2);
  ok('gli Jungle Swarms fino a sei basette', liz.voci.find(v => v.k === 'swarms').n[1] === 6);
  ok('gli Orchi hanno i Goblin Wolf Rider', og.voci.some(v => v.k === 'wolfRiders'));
  const S = spazio('liz', { pool: 'collezione', punti: 1000, catalogo, limiti: { swarms: { min: 1 }, salamander: { min: 1 }, cohorts: { min: 1 } } });
  let r = 7; const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const g = S.casuale(rnd);
  const l = g && S.costruisci(g);
  ok('una lista che le vuole si scrive, e vale', !!g && !S.valida(g).length);
  const sw = l && l.units.find(u => u.name === 'Jungle Swarms');
  ok('lo sciame costa 40 a basetta', sw && sw.pts === 40 * sw.models);
  const w = spazio('og', { pool: 'tutte', punti: 1000 }).voci.find(v => v.k === 'wolfRiders').crea({ n: 5, c: 'sm', bows: true });
  ok('i Wolf Rider con stendardo, musico e archi costano come nel file di Tommaso', w.pts === 65);
}

console.log('\nil Movimento dalla riga della cavalcatura che il file porta');
{
  const lupi = kevin.units.find(u => u.name === 'Goblin Wolf Rider Mobs');
  ok('i Goblin Wolf Rider corrono di 9', MV.moveOf(lupi) === 9 && /file/.test(MV.moveDetail(lupi).why));
  ok('e il lupo mena con i suoi numeri', PR.beastRows(lupi).length === 1 && PR.beastRows(lupi)[0].stats.A === 1);
  const boar = liste.flatMap(l => l.units).find(u => u.name === 'Orc Boar Boy Mobs');
  ok('chi sta nella tavola dei profili resta con il libro', /Ravening Hordes/.test(MV.moveDetail(boar).why));
}

console.log(fails ? `\n${fails} prove fallite` : '\ntutto a posto');
process.exit(fails ? 1 : 0);
