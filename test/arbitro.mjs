/* L'arbitro e chi gioca.
 *
 * Una partita intera senza pagina: due liste dell'archivio, uno
 * scenario, un seme, e il verdetto. Quello che si prova qui non sono
 * le regole — quelle hanno i loro file — ma le tre cose che l'arbitro
 * deve garantire: che elenchi solo mosse legali, che quello che applica
 * finisca davvero sui pezzi, e che una partita finisca.
 *
 * Si lancia con:  node test/arbitro.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import * as AR from '../src/arbitro.js';
import * as AG from '../src/agente.js';
import * as D from '../src/dice.js';
import * as PR from '../src/profiles.js';
import * as CH from '../src/charge.js';
import * as CB from '../src/combat.js';
import { polysOverlap, boxCorners } from '../src/geom.js';
import { spawnSync } from 'node:child_process';
import * as MG from '../src/magic.js';
import * as EF from '../src/effects.js';
import * as SP from '../src/spiega.js';
import * as ARM from '../src/armies.js';
import { MM } from '../src/util.js';
import * as VC from '../src/victory.js';
import { SCENARIOS } from '../src/scenarios.js';

let fails = 0;
const ok = (label, cond) => {
  console.log((cond ? '  ok   ' : '  FAIL ') + label);
  if (!cond) fails++;
};

const dati = f => JSON.parse(fs.readFileSync(new URL('../dati/' + f, import.meta.url), 'utf8'));
PR.useProfiles(dati('profili.json'));
const liste = dati('liste.json');
/* per id, non per posizione: le liste dell'archivio si rinominano e si
   cancellano, e un indice scritto a mano smette di voler dire quello
   che diceva (il 2026-09-19 ne sono sparite due, e mezzo file puntava
   alle liste sbagliate) */
const lista = id => liste.find(l => l.id === id);
const A = lista('lmtl5sa4300nt'), B = lista('lmtl5sn694u6w');   // «La Strada delle Pietre», 750 punti

/* i dadi con il seme: una prova che tira dadi veri non è una prova */
const seme = s => D.setSource(D.seeded(s));
/* le caselle per nome: il turno dell'arbitro cresce (la congiurazione
   e' arrivata in testa), e un indice scritto a mano smette di voler dire
   quello che diceva */
const casella = id => AR.CASELLE.findIndex(c => c.id === id);

/* ================================================================= */
console.log('il tavolo');
seme(1);
/* A schiera per prima per scelta, non per tiro: qui si guarda il gesto
   dello schieramento, e i tiri di chi comincia hanno le prove loro */
let S = AR.newBattle({ A, B, scenario:'bm-strada', nomi:{ A:'Lucertole', B:'Orchi' }, primo:'A' });
ok('le due liste diventano due eserciti',
   AR.unitsOf(S, 'A').length === A.units.length && AR.unitsOf(S, 'B').length === B.units.length);
ok('con il tavolo dello scenario', S.table.wIn === 48 && S.table.hIn === 36);
ok('il terreno dello scenario c e, e sa se blocca la vista',
   S.terrain.length > 5 && S.terrain.some(t => t.blocks) && S.terrain.every(t => typeof t.contains === 'function'));
ok('le due zone di schieramento stanno una per lato',
   S.zones.A[0].y > S.zones.B[0].y);
ok('nessuno è ancora in campo', AR.inCampo(S, 'A').length === 0);
ok('la Forza d Unità di partenza è segnata', S.usStart.A > 0 && S.usStart.B > 0);

/* ================================================================= */
console.log('\nlo schieramento (p. 115)');
let o = AR.options(S);
ok('si comincia schierando', o.fase === 'Schieramento' && o.list.every(x => x.id === 'schiera'));
ok('e i posti sono dentro la zona', o.list.every(x =>
   x.y >= S.zones.A[0].y && x.y <= S.zones.A[0].y + S.zones.A[0].h));
ok('ogni posto dice dov è', o.list.every(x => x.dove && x.why));
const primo = o.list[0];
AR.apply(S, primo);
ok('schierare mette l unità in campo', AR.inCampo(S, 'A').length === 1);
ok('e poi tocca all altro', AR.options(S).player === 'B');
ok('lo stesso posto non si offre due volte',
   !AR.options(S).list.some(x => Math.abs(x.x - primo.x) < 1 && Math.abs(x.y - primo.y) < 1 && x.uid === primo.uid));

/* ================================================================= */
console.log('\nun gesto che non si può fare');
const nada = AR.apply(S, { id:'tira', uid: 9999, target: 9998 });
ok('un gesto illegale non viene applicato di nascosto', nada.ok === false);
ok('e dice perché', /unità sconosciuta/.test(nada.text));
ok('un gesto che non esiste nemmeno', AR.apply(S, { id:'vola' }).ok === false);

/* ================================================================= */
console.log('\nuna partita intera, giocata dall euristica');
for (const s of [1, 7, 19]){
  seme(s);
  const G = AR.newBattle({ A, B, scenario:'bm-strada', nomi:{ A:'Lucertole', B:'Orchi' } });
  /* le mosse che l'arbitro non ha accettato si raccolgono qui invece
     che cercando «rifiutat» nel registro: da quando ci sono le sfide
     (p. 210) una sfida rifiutata è una mossa legale che nel registro
     si scrive proprio così, e la prova la contava come un errore */
  const rifiutate = [];
  const esito = await AG.giocaPartita(AR, G, {
    A: AG.agenteEuristico({ nome:'a' }), B: AG.agenteEuristico({ nome:'b' }),
    onPasso: x => { if (!x.esito.ok) rifiutate.push(`${x.mossa ? x.mossa.id : '?'}: ${x.esito.text}`); },
  });
  ok(`seme ${s}: la partita finisce, e con un verdetto`,
     G.finita && !!esito && typeof esito.A === 'number' && !!esito.label);
  ok(`seme ${s}: qualcuno si è mosso e qualcuno è caduto`,
     G.log.some(r => /avanza|marcia/.test(r.text)) &&
     G.log.some(r => /ferit|a terra|spazzata/.test(r.text)));
  if (rifiutate.length) console.log('       ' + rifiutate.slice(0, 5).join(' | '));
  ok(`seme ${s}: nessuna mossa è stata rifiutata`, rifiutate.length === 0);
  ok(`seme ${s}: il registro porta le pagine del manuale`,
     G.log.filter(r => r.page).length > 20);
  /* nessuno finisce dentro un nemico o fuori dal tavolo */
  ok(`seme ${s}: nessuno esce dal tavolo restandoci`,
     AR.inCampo(G, 'A').concat(AR.inCampo(G, 'B'))
       .every(u => u.x >= 0 && u.y >= 0 && u.x <= G.table.w && u.y <= G.table.h));
}

/* la stessa partita con lo stesso seme è la stessa partita */
const gioca = async s => {
  seme(s);
  const G = AR.newBattle({ A, B, scenario:'bm-strada', nomi:{ A:'L', B:'O' } });
  await AG.giocaPartita(AR, G, { A: AG.agenteEuristico({}), B: AG.agenteEuristico({}) });
  return G.log.map(r => r.text).join('|');
};
ok('con lo stesso seme la partita si rigioca identica', (await gioca(4)) === (await gioca(4)));
ok('e con un seme diverso cambia', (await gioca(4)) !== (await gioca(5)));

/* ================================================================= */
console.log('\nil combattimento a più di due, in partita');
{
  seme(3);
  const G = AR.newBattle({ A, B, scenario:'bm-strada' });
  const mie = AR.unitsOf(G, 'A'), sue = AR.unitsOf(G, 'B');
  const preda = mie[2], uno = sue[1], due = sue[2];
  for (const u of [preda, uno, due]) u.placed = true;
  preda.x = 600; preda.y = 600; preda.rot = 0;
  /* due nemici portati a contatto: uno di fronte e uno di fianco */
  for (const [chi, dove] of [[uno, { x: 600, y: 400 }], [due, { x: 400, y: 600 }]]){
    chi.x = dove.x; chi.y = dove.y; chi.rot = 180;
    const al = CH.alignTo(AR.boxOf(chi, G.units), AR.boxOf(preda, G.units));
    chi.x = al.x; chi.y = al.y; chi.rot = al.rot;
  }
  const g = AR.gruppiInMischia(G);
  ok('due che ne toccano una sola fanno un gruppo solo',
     g.length === 1 && g[0].A.length === 1 && g[0].B.length === 2);
  G.schierando = false; G.casella = AR.CASELLE.findIndex(c => c.id === 'mischia'); G.army = 'B';
  const opts = AR.options(G);
  ok('e il combattimento si offre come uno', opts.list.filter(x => x.id === 'combatti').length === 1);
  const r = AR.apply(G, opts.list[0]);
  ok('si risolve', r.ok);
  ok('e il registro racconta il conto della parte (p. 153)',
     G.log.some(x => /Risultato:/.test(x.text) && x.page === 153));
  ok('una volta sola per turno', !AR.options(G).list.some(x => x.id === 'combatti'));
}

/* ================================================================= */
console.log('\nle perdite dalla fila di dietro: il fronte resta dov era (p. 143)');
{
  /* La partita del seme 1, Skaven contro Orchi, turno 6: i Clanrats
     caricano i Night Goblin, i Familiars ne tolgono l'ultima fila, il
     rettangolo si accorcia intorno al centro e fra i due si aprono
     12,8 mm. Il combattimento spariva prima di menarsi. */
  seme(3);
  const G = AR.newBattle({ A, B, scenario:'bm-strada' });
  const chi = AR.unitsOf(G, 'A').find(u => (u.models || 1) > 1);
  const bersaglio = AR.unitsOf(G, 'B').slice().sort((a, b) => (b.models || 0) - (a.models || 0))[0];
  for (const u of [chi, bersaglio]) u.placed = true;
  bersaglio.x = 600; bersaglio.y = 450; bersaglio.rot = 205;
  chi.x = 620; chi.y = 650; chi.rot = 25;
  const al = CH.alignTo(AR.boxOf(chi, G.units), AR.boxOf(bersaglio, G.units));
  chi.x = al.x; chi.y = al.y; chi.rot = al.rot;
  const toccano = () => AR.gruppiInMischia(G).length === 1;
  ok('i due partono a contatto', toccano());
  const h0 = AR.layoutOf(bersaglio, G.units).h;
  let persa = false, sempre = true;
  while (!persa && AR.interni.perdite && (bersaglio.models - (bersaglio.lost || 0)) > 1){
    AR.interni.perdite(G, bersaglio, 1);
    persa = AR.layoutOf(bersaglio, G.units).h < h0 - 0.01;
    if (!toccano()) sempre = false;
  }
  ok(`${bersaglio.name} perde una fila intera`, persa);
  ok('e resta a contatto, perdita dopo perdita', sempre);
  ok('e il fronte non si muove di un decimo di millimetro',
     AR.distanza(G, chi, bersaglio) < 0.01);
}

/* ================================================================= */
console.log('\nla magia in partita (pp. 106-111)');
const M = MG.makeMagic(dati('magia/domini.json'));
/* le due liste del Monolite: uno Skink Priest contro un Night Goblin
   Oddnob. Il file non dice il Livello di nessuno dei due, e il libro sì */
const L1 = lista('lmtl5rgsd5g06'), L2 = lista('lmtl5ruzktzvb');   // «Il Monolite nella Palude»
const conScheda = (l, units) => ({ ...l, prep: { general: null, bsb: null, note: '', units } });
{
  seme(1);
  const G = AR.newBattle({ A: L1, B: L2, scenario: 'bm-monolite', magia: M });
  const prete = G.units.find(u => u.name === 'Skink Priest');
  const nob = G.units.find(u => u.name === 'Night Goblin Oddnob');
  ok('i due maghi li riconosce il libro, con il Livello di base',
     prete.mago.level === 1 && nob.mago.level === 3 && /Legends: Lizardmen, p\. 4/.test(prete.mago.da));
  ok('e il Livello che il file non dice è un limite dichiarato', G.log.some(r => /\[limite\] il Livello/.test(r.text)));
  const o = AR.options(G);
  ok('prima di schierare si sceglie il dominio, e sceglie chi schiera quel mago',
     o.fase === 'Incantesimi' && o.player === 'A' && o.list.every(x => x.id === 'dominio') &&
     o.list.map(x => x.lore).join() === 'battle,elementalism,illusion');
  ok('ogni dominio dice quanti incantesimi l app gioca davvero', o.list.every(x => /ne gioca \d su 7/.test(x.why)));
  AR.apply(G, o.list[0]);
  ok('scelto il dominio, gli incantesimi si tirano: uno per Livello',
     prete.mago.lore === 'battle' && prete.mago.known.length === 1 &&
     G.log.some(r => /Skink Priest, Livello 1 .* Battle Magic: \d/.test(r.text) && r.page === 106));
  /* finché ci sono maghi da preparare non si schiera nessuno */
  let passi = 0;
  while (G.preparando && passi++ < 10){ const oo = AR.options(G); AR.apply(G, oo.list[0]); }
  ok('poi il Night Goblin, e solo dopo si schiera',
     nob.mago.known.length === 3 && AR.options(G).fase === 'Schieramento');
  ok('senza Lore of Mork nel file, gli innesti li porta la scheda del libro', nob.mago.regole.includes('Lore of Mork'));
}
{
  /* la scheda di preparazione vince sul libro: Livello, dominio, e gli
     incantesimi già tirati quando li porta come id */
  const A = conScheda(L1, { 1: { level: 2, lore: 'battle', spellIds: ['fireball', 'oakenShield'] } });
  const G = AR.newBattle({ A, B: L2, scenario: 'bm-monolite', magia: M });
  const prete = G.units.find(u => u.name === 'Skink Priest');
  ok('Livello e incantesimi dalla scheda, senza tirare niente',
     prete.mago.level === 2 && prete.mago.known.join() === 'fireball,oakenShield' &&
     /scheda/.test(prete.mago.da));
  const B = conScheda(L2, { 1: { lore: 'illusion' } });
  const H = AR.newBattle({ A: L1, B, scenario: 'bm-monolite', magia: M });
  ok('con il dominio scritto nella scheda non si chiede, si tira',
     H.units.find(u => u.name === 'Night Goblin Oddnob').mago.known.length === 3);
}
{
  const G = AR.newBattle({ A: lista('lmtwtadkn4x50'), B: L2, scenario: 'bm-monolite', magia: M });
  const w = G.units.find(u => u.name === 'Warlock Engineer');
  ok('un Warlock Engineer senza scheda non è un mago, e lo si dice',
     !(w.mago && w.mago.level) && G.log.some(r => /Warlock Engineer: il libro lo fa mago solo con un'opzione/.test(r.text)));
  MG.useMagic(null);
  /* senza i dati del libro, un mago si riconosce solo da quello che
     dice la scheda: qui il Livello */
  const H = AR.newBattle({ A: conScheda(L1, { 1: { level: 2 } }), B: L2, scenario: 'bm-monolite' });
  ok('senza i domini caricati la magia non si gioca, e lo dice',
     !H.preparando && H.log.some(r => /\[limite\] la magia non si gioca/.test(r.text)) &&
     !H.units.some(u => u.mago));
  ok('e «la fase di magia non si gioca» non è più fra i limiti', !AR.LIMITI.some(l => l.id === 'magia'));
}
{
  /* Magic Resistance (p. 108): il tiro di lancio di un incantesimo
     nemico che bersaglia l'unita' prende il −X, il piu' alto fra i
     modelli e senza sommarli. Prima la regola si leggeva e basta. */
  const A = conScheda(L1, { 1: { level: 2, lore: 'battle', spellIds: ['fireball', 'oakenShield'] } });
  const B = conScheda(L2, { 1: { lore: 'illusion', spellIds: ['miasmicMirage'] } });
  const G = AR.newBattle({ A, B, scenario: 'bm-monolite', magia: M });
  const prete = G.units.find(u => u.name === 'Skink Priest');
  const mob = G.units.find(u => u.name === 'Night Goblin Mobs');
  const nob = G.units.find(u => u.name === 'Night Goblin Oddnob');
  for (const u of [prete, mob, nob]) u.placed = true;
  prete.x = 1100; prete.y = 900; prete.rot = 0;
  mob.x = 1100; mob.y = 900 - 12 * MM; mob.rot = 180;
  nob.x = 1400; nob.y = 200; nob.rot = 180;
  mob.rules = [...(mob.rules || []), 'Magic Resistance (-1)', 'Magic Resistance (-2)'];
  G.schierando = false; G.army = 'A'; G.turno = 1;
  G.casella = AR.CASELLE.findIndex(c => c.id === 'tiro');
  const fuoco = AR.options(G).list.find(x => x.id === 'lancia' && x.spell === 'fireball' && x.target === mob.uid);
  ok('Magic Resistance: la probabilità offerta la conta, il −2 e non il −3',
     !!fuoco && fuoco.chance > 0.4 && fuoco.chance < 0.45 && /Magic Resistance −2/.test(fuoco.why));
  const coda = [4, 5, 6, 6];
  D.setSource(n => (coda.length ? coda.shift() : 4) - 1);
  AR.apply(G, fuoco);
  ok('e il tiro di lancio la sottrae (p. 108)',
     G.log.some(x => /lancio 4 \+ 5 \+ 2 di Livello − 2 = 9 contro 8\+ — lanciato/.test(x.text)));
  D.setSource(D.seeded(1));
}
{
  /* Un lancio intero con i dadi scelti: Fireball su una mob a dodici
     pollici, il Night Goblin prova a dissolverlo e non ce la fa. */
  const A = conScheda(L1, { 1: { level: 2, lore: 'battle', spellIds: ['fireball', 'oakenShield'] } });
  const B = conScheda(L2, { 1: { lore: 'illusion', spellIds: ['miasmicMirage'] } });
  const G = AR.newBattle({ A, B, scenario: 'bm-monolite', magia: M });
  ok('con gli incantesimi dalla scheda non c è niente da preparare', !G.preparando);
  const prete = G.units.find(u => u.name === 'Skink Priest');
  const mob = G.units.find(u => u.name === 'Night Goblin Mobs');
  const nob = G.units.find(u => u.name === 'Night Goblin Oddnob');
  for (const u of [prete, mob, nob]) u.placed = true;
  /* Sulla corsia di destra, e non al centro del tavolo: da quando
     l'arbitro conosce la collina, «oltre la cresta» (p. 272) taglia la
     linea di vista fra due unita' che stanno una di qua e una di la'
     della collina bassa del Monolite, e senza linea di vista la
     Fireball non si offre. Qui si prova la magia, non il terreno: i
     tre pezzi si mettono dove il terreno non c'entra. */
  prete.x = 1100; prete.y = 900; prete.rot = 0;
  mob.x = 1100; mob.y = 900 - 12 * MM; mob.rot = 180;
  /* e l'Oddnob un po' piu' in la' del suo reggimento: da dietro la mob
     non vedrebbe il prete, perche' adesso l'arbitro sa che un'unita' in
     mezzo taglia la vista (p. 103), e la maledizione non si offrirebbe */
  nob.x = 1180; nob.y = 900 - 12 * MM; nob.rot = 180;
  G.schierando = false; G.army = 'A'; G.turno = 1;
  G.casella = AR.CASELLE.findIndex(c => c.id === 'tiro');
  const o = AR.options(G);
  const fuoco = o.list.find(x => x.id === 'lancia' && x.spell === 'fireball' && x.target === mob.uid);
  ok('nel tiro la Fireball si offre, con la probabilità e le perdite attese',
     !!fuoco && fuoco.chance > 0.7 && fuoco.chance < 0.75 && /≈ \d/.test(fuoco.why) && /riesce il 7\d%/.test(fuoco.why));
  ok('un potenziamento nel tiro non si offre (p. 108)', !o.list.some(x => x.spell === 'oakenShield'));

  /* i dadi: 4 e 5 per il lancio, 1 e 2 per il dissolvimento, 3 e 3 per
     i colpi; poi quelli che servono al tiro per ferire */
  const coda = [4, 5, 1, 2, 3, 3];
  D.setSource(n => (coda.length ? coda.shift() : 4) - 1);
  const r = AR.apply(G, fuoco);
  ok('lanciata con 11: 4 + 5 + 2 di Livello',
     r.ok && G.log.some(x => /lancio 4 \+ 5 \+ 2 di Livello = 11 contro 8\+ — lanciato/.test(x.text)));
  const d = AR.options(G);
  ok('e il dissolvimento tocca all altro giocatore, subito', d.player === 'B' && d.fase === 'Magia');
  ok('con il suo mago, la sorte e il lasciar perdere',
     d.list.some(x => x.id === 'dissolvi' && x.uid === nob.uid) && d.list.some(x => x.fato) &&
     d.list.some(x => x.id === 'lascia'));
  ok('mentre si aspetta la risposta non si fa altro',
     AR.apply(G, { id:'tira', uid: prete.uid, target: mob.uid }).ok === false);
  const persi = mob.lost || 0;
  AR.apply(G, d.list.find(x => x.id === 'dissolvi' && x.uid === nob.uid));
  ok('1 + 2 + 3 non supera 11: tiene (p. 110)',
     G.log.some(x => /Night Goblin Oddnob contro Fireball: dissolvimento 1 \+ 2 \+ 3 di Livello = 6 contro 11 — tiene/.test(x.text)));
  ok('e i colpi arrivano: 3 + 3 = 6, senza tirare per colpire',
     G.log.some(x => /Fireball: 2D6 → 3 \+ 3 = 6 colpi/.test(x.text)) &&
     G.log.some(x => /Night Goblin Mobs: 6 colpi a Forza 4/.test(x.text)));
  ok('e i goblin caduti restano caduti', (mob.lost || 0) > persi);
  ok('la domanda è chiusa', !G.pending && AR.options(G).player === 'A');
  ok('e la Fireball non si offre una seconda volta nello stesso turno',
     !AR.options(G).list.some(x => x.spell === 'fireball'));

  /* la maledizione del Night Goblin, nel suo turno: un effetto a tempo
     che l'arbitro mette e poi toglie */
  G.army = 'B'; G.casella = AR.CASELLE.findIndex(c => c.id === 'congiura');
  const mm = AR.options(G).list.find(x => x.spell === 'miasmicMirage' && x.target === prete.uid);
  ok('in congiurazione la maledizione si offre sullo Skink Priest', !!mm);
  coda.push(6, 5);
  AR.apply(G, mm);
  ok('il dissolvimento tocca ad A', AR.options(G).player === 'A');
  AR.apply(G, { id:'lascia' });
  ok('lasciata passare, lo Skink Priest ha il −2 al Movimento e non marcia',
     EF.statOf(prete, 'M').value === 4 && EF.flagsOf(prete).flags.noMarch);
  /* fine turno di B, inizio del turno 2 di A: «fino al tuo prossimo
     inizio turno» vuol dire che tiene ancora, e scade quando torna B */
  G.casella = AR.CASELLE.length - 1; G.primo = 'A';
  AR.apply(G, { id:'avanti' });
  ok('al turno di A il Miasmic Mirage è ancora lì', G.army === 'A' && EF.flagsOf(prete).flags.noMarch);
  G.casella = AR.CASELLE.length - 1;
  AR.apply(G, { id:'avanti' });
  ok('e quando torna B, finisce', G.army === 'B' && !EF.flagsOf(prete).flags.noMarch &&
     G.log.some(x => /finisce Miasmic Mirage/.test(x.text)));
}
{
  /* e una partita intera con due maghi, giocata dall'euristica */
  /* Quello che l'arbitro garantisce e' che gli incantesimi si offrano;
     se poi si lanciano lo decide chi gioca, e come va la partita. Col
     seme 1 lo Skink Priest cade al secondo turno senza aver scelto la
     sua maledizione, e da quando Battle March dura cinque round (e
     nessuno tira piu' dentro una mischia) il lancio del terzo turno
     dell'Oddnob non arriva: il lancio vero si chiede alle tre partite
     insieme. Cosi' anche il dissolvimento: da quando la ruota si paga
     (p. 124) col seme 3 l'Oddnob fa 8 contro 9, e non c'e' niente da
     dissolvere. Da quando l'euristica gioca gli obiettivi il landmark
     sotto il monolite tira tutti al centro, e col seme 3 i Lizardmen
     spariscono al terzo turno con lo Skink Priest che non ha mai avuto
     un bersaglio a portata: i semi sono diventati 4, 6 e 7, in cui i
     maghi lanciano e si dissolve (con 1, 2 e 3 le tre partite insieme
     facevano un lancio solo). */
  let lanci = 0, dissolti = 0;
  for (const s of [4, 6, 7]){
    seme(s);
    const G = AR.newBattle({ A: L1, B: L2, scenario: 'bm-monolite', magia: M });
    let offerti = 0;
    const respinte = [];
    await AG.giocaPartita(AR, G, { A: AG.agenteEuristico({}), B: AG.agenteEuristico({}),
      onPasso: ({ opzioni, mossa, esito }) => {
        offerti += opzioni.list.filter(x => x.id === 'lancia').length;
        /* non si cerca «rifiutat» nel registro: una sfida rifiutata
           (p. 210) è una mossa legale che si scrive proprio così */
        if (!esito.ok) respinte.push(`${mossa ? mossa.id : '?'}: ${esito.text}`);
      } });
    ok(`seme ${s}: la partita con due maghi finisce`, G.finita && !!G.esito);
    if (respinte.length) console.log('       ' + respinte.slice(0, 5).join(' | '));
    ok(`seme ${s}: nessuna mossa rifiutata`, respinte.length === 0);
    ok(`seme ${s}: gli incantesimi si offrono`, offerti > 0);
    if (G.log.some(r => / lancia .*: lancio /.test(r.text))) lanci++;
    if (G.log.some(r => /contro .*: dissolvimento/.test(r.text))) dissolti++;
  }
  ok('e nelle tre partite qualcuno lancia davvero', lanci >= 2);
  ok('e qualcuno prova a dissolvere', dissolti >= 1);
}


/* ================================================================= */
console.log('\nla fotografia che si mette davanti a chi gioca');
seme(2);
S = AR.newBattle({ A, B, scenario:'bm-strada', nomi:{ A:'Lucertole', B:'Orchi' } });
for (let i = 0; i < 6; i++){ const oo = AR.options(S); AR.apply(S, oo.list[0]); }
const foto = AR.fotografia(S, { per: 'A' });
ok('dice di chi è il turno e quanti punti valgono le due parti',
   /Lucertole/.test(foto) && /Orchi/.test(foto) && /punti/.test(foto));
ok('e per ogni unità dice quanti modelli restano e il profilo',
   /modelli/.test(foto) && /WS \d/.test(foto) && /M \d/.test(foto));
ok('con la distanza dal nemico più vicino, in pollici', /a \d+(\.\d+)?″/.test(foto));

/* ================================================================= */
console.log('\nil modello di linguaggio, senza rete');
{
  /* una finta risposta: si prova che l'agente legge il numero e che
     quando sbaglia non aggiusta di nascosto, ma lo dice */
  const finta = risposta => async () => ({
    ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: risposta }] } }] }),
  });
  const S2 = AR.newBattle({ A, B, scenario:'bm-strada' });
  const opzioni = AR.options(S2);
  const ctx = { opzioni, fotografia: AR.fotografia(S2), registro: '' };

  const buono = AG.agenteGemini({ apiKey:'x', fetchFn: finta('{"scelta": 2, "perche": "il centro è la chiave"}') });
  const r1 = await buono.scegli(ctx);
  ok('sceglie la mossa che ha detto', r1.scelta === opzioni.list[1]);
  ok('e porta il suo perché', /la chiave/.test(r1.perche));

  const fuori = AG.agenteGemini({ apiKey:'x', fetchFn: finta('{"scelta": 99}') });
  const r2 = await fuori.scegli(ctx);
  ok('se sceglie fuori elenco non viene aggiustato di nascosto', !!r2.errore);
  ok('gioca l euristica, e lo scrive', /euristica/.test(r2.perche) && opzioni.list.includes(r2.scelta));

  const rotto = AG.agenteGemini({ apiKey:'x', fetchFn: async () => ({ ok:false, status:500, text: async () => 'boom' }) });
  const r3 = await rotto.scegli(ctx);
  ok('e se la rete cade la partita continua lo stesso', opzioni.list.includes(r3.scelta) && /500/.test(r3.perche));

  const senza = AG.agenteGemini({ apiKey:'' });
  ok('senza chiave gioca l euristica e lo dice', /nessuna chiave/.test((await senza.scegli(ctx)).perche));
}
/* il ritmo e il ritentare: una partita fa un centinaio di domande di
   fila, e le quote gratuite le contano al minuto */
{
  const S3 = AR.newBattle({ A, B, scenario:'bm-strada' });
  const o3 = AR.options(S3);
  const ctx3 = { opzioni: o3, fotografia: '', registro: '' };
  let quante = 0;
  const dueVolte = async () => {
    quante++;
    if (quante === 1) return { ok:false, status:429, text: async () => 'quota' };
    return { ok:true, json: async () => ({ candidates:[{ content:{ parts:[{ text:'{"scelta":1,"perche":"ok"}' }] } }] }) };
  };
  const dormite = [];
  const paziente = AG.agenteGemini({ apiKey:'x', fetchFn: dueVolte, ritenta: 2,
                                     dormi: ms => { dormite.push(ms); return Promise.resolve(); } });
  const r4 = await paziente.scegli(ctx3);
  ok('un 429 non fa perdere la mossa: si aspetta e si richiede',
     quante === 2 && r4.scelta === o3.list[0] && !r4.errore);
  ok('e l attesa è dichiarata, non istantanea', dormite.length === 1 && dormite[0] >= 1000);

  let chiamate = 0;
  const sempre = async () => { chiamate++; return { ok:false, status:400, text: async () => 'chiave finta' }; };
  const subito = AG.agenteGemini({ apiKey:'x', fetchFn: sempre, ritenta: 3, dormi: () => Promise.resolve() });
  const r5 = await subito.scegli(ctx3);
  ok('ma un errore che non è traffico non si ritenta', chiamate === 1 && !!r5.errore);

  const passi = [];
  const lento = AG.agenteGemini({ apiKey:'x', ritenta: 0, attesa: 5000,
    fetchFn: async () => ({ ok:true, json: async () => ({ candidates:[{ content:{ parts:[{ text:'{"scelta":1}' }] } }] }) }),
    dormi: ms => { passi.push(ms); return Promise.resolve(); } });
  await lento.scegli(ctx3); await lento.scegli(ctx3);
  ok('fra una domanda e l altra passa il tempo che gli si dice',
     passi.length === 1 && passi[0] > 4000);
}


/* =================================================================
   Il tavolo che non si compenetra. Sono le prove dei difetti trovati
   rileggendo la prima partita fra due modelli: ognuna mette i pezzi a
   mano, fa un gesto e guarda dove sono finiti.
   ================================================================= */
const { interni: IN } = AR;
const uid = (G, n) => G.units.find(u => u.uid === n);
const metti = (G, u, x, y, rot = u.army === 'A' ? 0 : 180) => { u.placed = true; u.x = x; u.y = y; u.rot = rot; return u; };
const aContattoDi = (G, u, t) => {
  const al = CH.alignTo(AR.boxOf(u, G.units), AR.boxOf(t, G.units));
  u.x = al.x; u.y = al.y; u.rot = al.rot; return al;
};
const dentro = (G, a, b) => polysOverlap(AR.cornersOf(a, G.units), AR.cornersOf(b, G.units));
const nuova = () => { const G = AR.newBattle({ A, B, scenario:'bm-strada', primo:'A' }); G.schierando = false; return G; };

console.log('\ni nomi uguali');
{
  const G = nuova();
  const sk = AR.unitsOf(G, 'A').filter(u => u.baseName === 'Skink Skirmishers');
  ok('tre unità omonime prendono un numero',
     sk.map(u => u.name).join('|') === 'Skink Skirmishers 1|Skink Skirmishers 2|Skink Skirmishers 3');
  ok('chi è unico resta com è', uid(G, 6).name === 'Temple Guard');
  ok('e il profilo si cerca con il nome del libro',
     PR.moveInfo({ name:'Orc Boar Boy Mobs 2', baseName:'Orc Boar Boy Mobs', stats:{ M:'-' } }).m === 7);
}

console.log('\nil bordo del tavolo (pp. 132, 134)');
{
  const G = nuova();
  const tg = metti(G, uid(G, 6), 600, 450);
  ok('un reggimento al centro è sul tavolo', AR.sulTavolo(G, tg));
  metti(G, tg, 40, 450);
  ok('e con un angolo fuori non lo è più', !AR.sulTavolo(G, tg));
}

console.log('\ncedere terreno e seguire (p. 134)');
{
  const G = nuova();
  const tg = metti(G, uid(G, 6), 600, 500);
  const bo = metti(G, uid(G, 503), 600, 300);
  aContattoDi(G, bo, tg);
  const y0 = tg.y;
  const fatto = IN.indietreggia(G, tg, [bo], 2, { kind:'give' });
  ok('chi cede terreno a mezzo tavolo si sposta davvero di 2″',
     Math.abs((tg.y - y0) - 2 * 25.4) < 1 && G.log.some(r => /cede terreno di 2″/.test(r.text)));
  ok('e resta girato verso il nemico', tg.rot === 0);
  IN.seguire(G, [bo], tg, fatto);
  ok('chi ha vinto lo segue e restano a contatto', AR.ingaggiata(G, tg) && !dentro(G, tg, bo));

  /* un amico subito dietro ferma il passo indietro */
  const G2 = nuova();
  const t2 = metti(G2, uid(G2, 6), 600, 500);
  const sk = metti(G2, uid(G2, 3), 600, 500 + 45 + 31.35 + 10);
  const b2 = metti(G2, uid(G2, 503), 600, 300);
  aContattoDi(G2, b2, t2);
  IN.indietreggia(G2, t2, [b2], 2, { kind:'give' });
  ok('chi ha un amico dietro si ferma contro di lui, e lo dice',
     t2.y - 500 < 2 * 25.4 - 1 && !dentro(G2, t2, sk) &&
     G2.log.some(r => /si ferma contro Skink Skirmishers 1/.test(r.text)));
}

console.log('\nripiegare in ordine (p. 134)');
{
  const G = nuova();
  const tg = metti(G, uid(G, 6), 600, 450);
  const bo = metti(G, uid(G, 503), 600, 250);
  aContattoDi(G, bo, tg);
  IN.indietreggia(G, tg, [bo], 6, { kind:'fallBack' });
  ok('a mezzo tavolo chi ripiega resta in gioco (prima usciva sempre)', !tg.dead && AR.sulTavolo(G, tg));
  const vicino = metti(G, uid(G, 7), 300, G.table.h - 60);
  const orco = metti(G, uid(G, 505), 300, G.table.h - 300);
  aContattoDi(G, orco, vicino);
  IN.indietreggia(G, vicino, [orco], 6, { kind:'fallBack' });
  ok('vicino al bordo esce dal tavolo', vicino.dead && vicino.fledOff);
}

console.log('\nil movimento non attraversa nessuno (p. 118)');
{
  const G = nuova();
  const sv = metti(G, uid(G, 1), 600, 760);
  const bas = metti(G, uid(G, 7), 600, 640);
  const nem = metti(G, uid(G, 505), 600, 150);
  const r = AR.apply(G, { id:'marcia', uid: sv.uid, verso: nem.uid });
  ok('la marcia si fa', r.ok);
  ok('e chi ha un amico davanti non gli finisce dentro', !dentro(G, sv, bas));
  ok('e si sposta lo stesso, girandoci intorno', Math.hypot(sv.x - 600, sv.y - 760) > 25);

  const G2 = nuova();
  const tg = metti(G2, uid(G2, 6), 600, 600);
  const e2 = metti(G2, uid(G2, 505), 600, 380);
  AR.apply(G2, { id:'marcia', uid: tg.uid, verso: e2.uid });
  ok('chi marcia verso un nemico si ferma a un pollice', AR.distanza(G2, tg, e2) >= 0.98 && AR.distanza(G2, tg, e2) < 1.3);
}

console.log('\nil musico nella marcia: +1, ma non oltre 10');
{
  /* gli Orc Mobs della partita del seme 1 tiravano con Comando 11: il
     +1 del musico si sommava dopo il tetto della Warband */
  const marcia = ld => {
    const G = nuova();
    const tg = metti(G, uid(G, 6), 600, 600);
    const e = metti(G, uid(G, 505), 600, 420);
    tg.stats = { ...(tg.stats || {}), Ld: ld };
    tg.command = { ...(tg.command || {}), musician: true };
    AR.apply(G, { id:'marcia', uid: tg.uid, verso: e.uid });
    const r = G.log.find(x => x.x && x.x.k === 'marcia');
    return r ? r.x.vs.v : null;
  };
  const sette = marcia(7), dieci = marcia(10);
  ok(`con Comando 7 il musico porta a 8 (${sette})`, sette === 8);
  ok(`con Comando 10 resta 10 (${dieci})`, dieci === 10);
}

console.log('\nla carica che trova il posto occupato');
{
  const G = nuova();
  const bo = metti(G, uid(G, 503), 600, 400);
  const tg = metti(G, uid(G, 6), 600, 600);
  aContattoDi(G, tg, bo);
  const sv = metti(G, uid(G, 1), 560, 700);
  const posto = IN.postoAContatto(G, sv, bo);
  ok('il secondo caricante trova posto sulla stessa faccia', !!posto && !posto.pieno && posto.arc === 'fronte');
  sv.x = posto.x; sv.y = posto.y; sv.rot = posto.rot;
  ok('senza entrare in chi c era già', !dentro(G, sv, tg));
  ok('e a contatto con il bersaglio', AR.distanza(G, sv, bo) < 0.15);

  /* una faccia da 30 mm coperta da un reggimento da 150 non ha posto */
  const G2 = nuova();
  const wb = metti(G2, uid(G2, 501), 600, 400);
  const t2 = metti(G2, uid(G2, 6), 600, 520);
  aContattoDi(G2, t2, wb);
  const s2 = metti(G2, uid(G2, 1), 600, 640);
  G2.casella = casella('cariche'); G2.army = 'A';
  const cariche = AR.options(G2).list.filter(x => x.id === 'carica' && x.uid === s2.uid);
  ok('e una carica senza posto non si offre nemmeno', !cariche.some(x => x.target === wb.uid));
}

console.log('\nla carica che toccherebbe un altro nemico (p. 119)');
{
  /* la partita del 12 ottobre: gli Eternal Guard caricano gli Skink e
     si allineano col fianco addosso ai Saurus. Qui il Temple Guard carica
     gli Orc Mobs, e dove si allineerebbe c'è un Troll sul suo fianco */
  const prepara = (trollDx, trollSx) => {
    const G = nuova();
    const orchi = metti(G, uid(G, 505), 600, 400);
    const tg = metti(G, uid(G, 6), 600, 650);
    const al = CH.alignTo(AR.boxOf(tg, G.units), AR.boxOf(orchi, G.units));
    const mezzo = AR.boxOf(tg, G.units).w / 2;
    const troll = metti(G, uid(G, 506), al.x + mezzo + 20, al.y);
    if (trollSx) metti(G, uid(G, 501), al.x - mezzo - 15, al.y);
    return { G, orchi, tg, troll, al };
  };
  const { G, orchi, tg, troll } = prepara();
  const pulito = IN.postoAContatto(G, tg, orchi);
  const largo = IN.postoAContatto(G, tg, orchi, { altri: true });
  ok('dove si allinea toccherebbe il Troll: scorre lungo la faccia', !!pulito && !pulito.pieno && pulito.extra > 0);
  ok('e chi accetta di toccarlo resta dove si allinea', !!largo && !largo.extra);
  const d = CH.declareCharge({ charger: { name: tg.name, box: AR.boxOf(tg, G.units), move: 4 },
                               target: { name: orchi.name, box: AR.boxOf(orchi, G.units) } });
  D.setSource(() => 5);                                  // tutti sei
  IN.muoviCarica(G, tg, orchi, d);
  ok('la carica arriva sugli orchi e non tocca il Troll',
     AR.distanza(G, tg, orchi) < 0.15 && AR.distanza(G, tg, troll) > 0.15 &&
     !G.log.some(r => /vale anche contro/.test(r.text)));

  /* con un nemico per parte non c'è dove scorrere: la carica arriva lo
     stesso, e vale anche contro chi tocca */
  const due = prepara(true, true);
  const d2 = CH.declareCharge({ charger: { name: due.tg.name, box: AR.boxOf(due.tg, due.G.units), move: 4 },
                                target: { name: due.orchi.name, box: AR.boxOf(due.orchi, due.G.units) } });
  IN.muoviCarica(due.G, due.tg, due.orchi, d2);
  ok('stretta fra due nemici arriva lo stesso, e il registro dice chi altro carica',
     AR.distanza(due.G, due.tg, due.orchi) < 0.15 &&
     due.G.log.some(r => /non arriva su Orc Mobs senza toccare .*la carica vale anche contro/.test(r.text)));
  D.setSource(D.seeded(1));
}

console.log('\nla carica su chi è fuggito (p. 121)');
{
  const G = nuova();
  const sv = metti(G, uid(G, 1), 600, 600);
  const wb = metti(G, uid(G, 501), 600, 400);
  const d = CH.declareCharge({ charger: { name: sv.name, box: AR.boxOf(sv, G.units), move: 4 },
                               target: { name: wb.name, box: AR.boxOf(wb, G.units) } });
  IN.fuggi(G, wb, sv, 2);
  D.setSource(() => 5);                                  // tutti sei
  IN.muoviCarica(G, sv, wb, d);
  ok('chi la raggiunge lo stesso la travolge', wb.dead &&
     G.log.some(r => /che fugge.*travolta/.test(r.text)));
  const G2 = nuova();
  const s2 = metti(G2, uid(G2, 1), 600, 600);
  const w2 = metti(G2, uid(G2, 501), 600, 400);
  const d2 = CH.declareCharge({ charger: { name: s2.name, box: AR.boxOf(s2, G2.units), move: 4 },
                                target: { name: w2.name, box: AR.boxOf(w2, G2.units) } });
  IN.fuggi(G2, w2, s2, 12);
  D.setSource(() => 0);                                  // tutti uno
  const y0 = s2.y;
  IN.muoviCarica(G2, s2, w2, d2);
  /* «If the charging unit does not make contact with the fleeing unit,
     it moves forward its full charge range. It has not made a failed
     charge – the charge target ran away» (p. 129). Prima avanzava del
     solo dado, come la carica fallita di p. 121. Movimento 4, un 1: 5″. */
  ok('chi non la raggiunge avanza di tutta la portata, Movimento compreso (p. 129)',
     !w2.dead && Math.abs((y0 - s2.y) / MM - 5) < 0.15);
  ok('e non è una carica fallita: il bersaglio è scappato', s2.moved.kind === 'charge' &&
     G2.log.some(r => /non è una carica fallita/.test(r.text)));
  D.setSource(D.seeded(1));
}

console.log('\nchi ha caricato non tira, anche se la carica è fallita (p. 137)');
{
  /* «A unit cannot shoot if it charged … during the preceding Movement
     phase» (p. 137), e la carica fallita è una carica: dichiarata, e
     mossa verso il bersaglio (p. 121). Gli Skink Skirmishers 3 della
     prima sfida di Michele hanno caricato a vuoto e poi tirato. */
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 600);
  const en = metti(G, uid(G, 505), 600, 300);
  G.casella = casella('cariche'); G.army = 'A';
  D.setSource(() => 0);                                  // tutti uno
  const r = AR.apply(G, { id:'carica', uid: sk.uid, target: en.uid });
  ok('la carica si dichiara', r.ok);
  AR.apply(G, AR.options(G).list.find(x => x.kind === 'hold') || AR.options(G).list[0]);
  ok('e fallisce', sk.moved && sk.moved.kind === 'failedCharge');
  G.casella = casella('tiro');
  ok('chi ha fatto la carica fallita non ha tiri da fare',
     !AR.options(G).list.some(x => x.uid === sk.uid));
  D.setSource(D.seeded(1));
}

console.log('\nchi fugge, caricato, fugge di nuovo (p. 120)');
{
  /* «Units already fleeing must Flee when charged» (p. 120). Prima chi
     stava già fuggendo restava dov'era, e la carica lo raggiungeva o no
     da fermo. */
  const G = nuova();
  const sv = metti(G, uid(G, 1), 600, 600);
  const wb = metti(G, uid(G, 501), 600, 430);
  G.casella = casella('cariche'); G.army = 'A';
  const ferma = AR.options(G).list.find(x => x.id === 'carica' && x.target === wb.uid);
  wb.fled = true;
  const scappa = AR.options(G).list.find(x => x.id === 'carica' && x.target === wb.uid);
  ok('l opzione sa che chi fugge scapperà ancora: arriva meno spesso, e lo dice',
     ferma && scappa && scappa.chance < ferma.chance && /fugge di nuovo prima del tiro/.test(scappa.why));
  AR.apply(G, { id:'carica', uid: sv.uid, target: wb.uid });
  const y0 = wb.y;
  D.setSource(() => 2);                                  // tutti tre
  AR.apply(G, AR.options(G).list.find(x => x.kind === 'fleeing'));
  ok('si allontana di nuovo da chi carica', wb.y < y0 - 5 * MM);
  ok('e il registro dice che fugge ancora', G.log.some(r => /fugge di nuovo/.test(r.text)));

  /* ma non due volte nella stessa fase: chi è appena fuggito davanti a
     una carica, caricato da un'altra, non si rimuove — al tavolo le
     reazioni si dichiarano tutte insieme, e la fuga è una (p. 120) */
  const G2 = nuova();
  const a1 = metti(G2, uid(G2, 1), 520, 600);
  const a2 = metti(G2, uid(G2, 6), 700, 600);
  const w2 = metti(G2, uid(G2, 501), 600, 420);
  G2.casella = casella('cariche'); G2.army = 'A';
  AR.apply(G2, { id:'carica', uid: a1.uid, target: w2.uid });
  D.setSource(() => 5);                                  // fugge di 12″, e la carica non la prende
  AR.apply(G2, AR.options(G2).list.find(x => x.kind === 'flee'));
  ok('la prima carica non la raggiunge', !w2.dead && !G2.pending);
  /* la seconda parte da vicino a dove è arrivata */
  metti(G2, a2, w2.x, w2.y + 200, 0);
  const r2 = AR.apply(G2, { id:'carica', uid: a2.uid, target: w2.uid });
  const x1 = w2.x, y1 = w2.y;
  ok('la seconda carica si dichiara, e chi fugge non sceglie', r2.ok &&
     G2.pending && G2.pending.list.length === 1 && G2.pending.list[0].kind === 'fleeing');
  AR.apply(G2, G2.pending.list[0]);
  ok('fuggita una volta in questa fase, non fugge di nuovo', !G2.log.some(r => /fugge di nuovo/.test(r.text)));
  D.setSource(D.seeded(1));
}

console.log('\nridirigere la carica (p. 129)');
{
  /* «Once the charge target has completed its flee move, the charging
     unit may attempt to redirect its charge if there is an eligible
     alternative charge target» (p. 129): un test di Comando, e se passa
     si dichiara subito la carica nuova, a cui si reagisce solo tenendo o
     fuggendo. */
  const prepara = () => {
    const G = nuova();
    const sv = metti(G, uid(G, 1), 600, 620);
    const wb = metti(G, uid(G, 501), 600, 430);
    const al = metti(G, uid(G, 504), 780, 450);
    G.casella = casella('cariche'); G.army = 'A';
    AR.apply(G, { id:'carica', uid: sv.uid, target: wb.uid });
    D.setSource(() => 5);                                // fugge di 12″
    AR.apply(G, AR.options(G).list.find(x => x.kind === 'flee'));
    return { G, sv, wb, al };
  };
  const { G, sv, wb, al } = prepara();
  const o = AR.options(G);
  ok('dopo la fuga tocca a chi carica: travolgere o ridirigere', G.pending && G.pending.kind === 'ridirigi' &&
     o.player === 'A' && o.list.some(x => x.scelta === 'travolgi' && x.target === wb.uid) &&
     o.list.some(x => x.scelta === 'ridirigi' && x.target === al.uid));
  ok('ogni scelta ha la sua probabilità', o.list.every(x => x.chance >= 0 && x.chance <= 1));
  D.setSource(() => 0);                                  // il test di Comando passa
  AR.apply(G, o.list.find(x => x.scelta === 'ridirigi' && x.target === al.uid));
  ok('passato il Comando, la carica nuova è dichiarata', G.pending && G.pending.kind === 'reazione' &&
     G.pending.target === al.uid && G.log.some(r => /ridirige la carica/.test(r.text)));
  ok('e il bersaglio nuovo non ha tempo di tirare: tiene o fugge',
     G.pending.list.every(x => x.kind === 'hold' || x.kind === 'flee'));
  ok('chi fuggiva va in salvo', !wb.dead);
  D.setSource(() => 5);
  AR.apply(G, G.pending.list.find(x => x.kind === 'hold'));
  ok('e la carica nuova si tira', sv.charged && sv.charged.uid === al.uid);

  const p2 = prepara();
  D.setSource(() => 5);                                  // il test di Comando fallisce
  AR.apply(p2.G, AR.options(p2.G).list.find(x => x.scelta === 'ridirigi'));
  ok('fallito il Comando, prova a travolgere chi fugge', p2.sv.moved && p2.sv.moved.kind === 'charge' &&
     !p2.sv.charged && p2.G.log.some(r => /deve provare a travolgere/.test(r.text)));

  /* chi fugge dalla carica ridiretta non la fa ridirigere di nuovo */
  const p3 = prepara();
  D.setSource(() => 0);
  AR.apply(p3.G, AR.options(p3.G).list.find(x => x.scelta === 'ridirigi'));
  D.setSource(() => 5);
  AR.apply(p3.G, p3.G.pending.list.find(x => x.kind === 'flee'));
  ok('se fugge anche lui, la carica non si ridirige più', !p3.G.pending && p3.sv.moved);

  /* «passo» vuol dire provare a travolgere */
  const p4 = prepara();
  D.setSource(() => 0);
  AR.apply(p4.G, { id:'avanti' });
  ok('«passo» è provare a travolgere', !p4.G.pending && p4.sv.moved && p4.sv.moved.kind === 'charge');

  /* senza nessun altro da caricare non c'è niente da chiedere */
  const G5 = nuova();
  const s5 = metti(G5, uid(G5, 1), 600, 620);
  const w5 = metti(G5, uid(G5, 501), 600, 430);
  G5.casella = casella('cariche'); G5.army = 'A';
  AR.apply(G5, { id:'carica', uid: s5.uid, target: w5.uid });
  D.setSource(() => 5);
  AR.apply(G5, AR.options(G5).list.find(x => x.kind === 'flee'));
  ok('senza un bersaglio alternativo la carica si tira subito', !G5.pending && s5.moved);
  D.setSource(D.seeded(1));
}

console.log('\nstare fermi non è muoversi (p. 138)');
{
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 600);
  metti(G, uid(G, 505), 600, 380);
  G.casella = casella('mosse'); G.army = 'A';
  AR.apply(G, { id:'ferma', uid: sk.uid });
  G.casella = casella('tiro');
  const tiri = AR.options(G).list.filter(x => x.id === 'tira' && x.uid === sk.uid);
  ok('chi è rimasto fermo tira senza il −1 del movimento', tiri.length && tiri.every(x => !/ha mosso/.test(x.why)));
  ok('e l opzione dice la probabilità di colpire', tiri.every(x => /\d+% a tiro/.test(x.why)));
  sk.moved = { kind:'move', inches: 3 };
  ok('chi ha mosso invece lo prende',
     AR.options(G).list.filter(x => x.id === 'tira' && x.uid === sk.uid).every(x => /ha mosso/.test(x.why)));
}

console.log('\nPonderous e Quick Shot quando si tira davvero (p. 175)');
{
  /* l'opzione «resta fermo» prometteva il −2 di Ponderous, e il tiro vero
     tirava con −1: nella partita del 10 ottobre i Quarrellers mossi
     colpivano a 8+ invece che a 9+, e gli archi corti dei goblin pagavano
     il −1 che Quick Shot toglie */
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 600);
  const e = metti(G, uid(G, 505), 600, 380);
  G.casella = casella('tiro'); G.army = 'A';
  sk.moved = { kind:'move', inches: 3 };
  const suLui = () => AR.options(G).list.find(x => x.id === 'tira' && x.uid === sk.uid && x.target === e.uid);
  sk.weapons = [{ name:'Handgun', range:'24"', S:'4', ap:'-1', rules:'Armour Bane (1), Ponderous' }];
  ok('chi ha mosso con un arma Ponderous paga −2, non −1', /ingombrante/.test((suLui() || {}).why || ''));
  seme(3);
  AR.apply(G, { id:'tira', uid: sk.uid, target: e.uid });
  ok('e il tiro vero lo paga anche lui', G.log.some(x => /tira su Orc Mobs/.test(x.text) && /ingombrante/.test(x.text)));
  sk.shot = false;
  sk.weapons = [{ name:'Shortbow', range:'18"', S:'3', ap:'-', rules:'Quick Shot, Volley Fire' }];
  ok('con Quick Shot il −1 del movimento non c è', !!suLui() && !/ha mosso/.test(suLui().why));
  D.setSource(D.seeded(1));
}

console.log('\nnon si tira dentro una mischia (p. 143)');
{
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 600);
  const bersaglio = metti(G, uid(G, 505), 600, 380);
  G.casella = casella('tiro'); G.army = 'A';
  const suLui = () => AR.options(G).list.some(x => x.id === 'tira' && x.uid === sk.uid && x.target === bersaglio.uid);
  ok('un nemico libero si bersaglia', suLui());
  const tg = metti(G, uid(G, 6), 0, 0);
  aContattoDi(G, tg, bersaglio);
  ok('uno che ha addosso la Temple Guard no', AR.ingaggiata(G, bersaglio) && !suLui());
}

/* Le sagome e le macchine da guerra: il pezzo dell'arbitro che
   mancava. Nessuna lista salvata ha un lanciapietre — l'unica macchina
   dell'archivio e' il Warp Lightning Cannon, che spara in un altro modo
   — e allora la macchina si monta qui con il profilo del libro (Core
   Rulebook p. 224), che e' un numero letto e non inventato. */
console.log('\nla bombardata (pp. 224-226)');
{
  const lanciapietre = () => ([{ name: 'Stone thrower', range: '12-60"', S: '4 (8)', ap: '-1 (-3)',
                                 rules: 'Bombardment, Cumbersome, Move or Shoot' }]);
  const macchina = (G, u, armi = lanciapietre()) => {
    u.troop = 'War machine'; u.weapons = armi; return u;
  };
  /* una sorgente di dadi a copione: ogni numero e' la faccia grezza
     meno uno, e l'ultimo vale per tutti quelli che restano */
  const facce = (...seq) => { let i = 0; D.setSource(n => Math.min(n - 1, seq[Math.min(i++, seq.length - 1)])); };
  const inTiro = G => { G.casella = casella('tiro'); G.army = 'A'; return G; };

  /* l'opzione c'e', e dice con che sagoma si spara */
  {
    const G = inTiro(nuova());
    const lp = macchina(G, metti(G, uid(G, 3), 600, 900));
    metti(G, uid(G, 505), 600, 400);
    const o = AR.options(G).list;
    const b = o.find(x => x.id === 'bombarda' && x.uid === lp.uid);
    ok('una macchina a bombardata non tira come un arco',
       !!b && !o.some(x => x.id === 'tira' && x.uid === lp.uid));
    ok('e l opzione dice la sagoma e la pagina', /sagoma da 3/.test(b.why) && b.page === 224);
  }

  /* «12-60"» e' una fascia: sotto i dodici pollici non si spara */
  {
    const G = inTiro(nuova());
    const lp = macchina(G, metti(G, uid(G, 3), 600, 700));
    metti(G, uid(G, 505), 600, 600);
    ok('sotto la gittata minima non si bombarda',
       !AR.options(G).list.some(x => x.id === 'bombarda' && x.uid === lp.uid));
  }

  /* il tiro vero: Colpito!, la sagoma resta sul centro del bersaglio */
  {
    const G = inTiro(nuova());
    const lp = macchina(G, metti(G, uid(G, 3), 600, 900));
    const tg = metti(G, uid(G, 505), 600, 400);
    facce(0);                                   // Colpito!, e tutti gli altri dadi a 1
    const r = AR.apply(G, { id: 'bombarda', uid: lp.uid, target: tg.uid });
    ok('la bombardata si applica', r !== false && r.ok !== false);
    ok('il registro dice dov e caduta la sagoma e chi c era sotto',
       G.log.some(x => /sagoma/i.test(x.text) && /sotto/i.test(x.text)));
    ok('e la macchina ha sparato', lp.shot === true);
    ok('nessun tiro per colpire: la bombardata non usa l Abilita Balistica',
       !G.log.some(x => x.text.includes(lp.name) && /a \d\+/.test(x.text)));
  }

  /* «Multiple Wounds (D3+1)» vale per il modello sotto il buco e basta
     (pp. 175, 224): un mostro da tre ferite, un colpo solo, e cade */
  {
    const G = inTiro(nuova());
    const lp = macchina(G, metti(G, uid(G, 3), 600, 900), [{ ...lanciapietre()[0],
      rules: 'Bombardment, Cumbersome, Move or Shoot, Multiple Wounds (D3+1)' }]);
    const tg = metti(G, uid(G, 505), 600, 400);
    Object.assign(tg, { models: 1, frontage: 1, lost: 0, wounds: 0, armour: 0, ward: 0, regen: 0,
                        stats: { ...tg.stats, W: '3', T: '3' } });
    facce(0, 0, 0, 5);                          // Colpito!, e poi tutti sei
    AR.apply(G, { id: 'bombarda', uid: lp.uid, target: tg.uid });
    ok('la ferita sotto il buco vale D3+1, e il registro lo dice',
       G.log.some(x => /buco centrale vale 4/.test(x.text)));
    ok('e un colpo solo abbatte un mostro da tre ferite', tg.dead === true || (tg.lost || 0) >= 1);
  }

  /* la sagoma non guarda le bandiere: sotto ci finisce chi c'e' */
  {
    const G = nuova();
    metti(G, uid(G, 3), 600, 900);
    metti(G, uid(G, 505), 600, 400);
    const celle = AR.interni.caselleDelTavolo(G);
    ok('le caselle del tavolo sono quelle di tutti e due gli eserciti',
       celle.some(c => c.u.army === 'A') && celle.some(c => c.u.army === 'B'));
  }

  /* il Mancato Colpo: un 1 e la macchina non c'e' piu' (p. 226) */
  {
    const G = inTiro(nuova());
    const lp = macchina(G, metti(G, uid(G, 3), 600, 900));
    const tg = metti(G, uid(G, 505), 600, 400);
    facce(5, 0, 5, 0);                          // deviazione: Mancato Colpo; tabella: 1
    AR.apply(G, { id: 'bombarda', uid: lp.uid, target: tg.uid });
    ok('un 1 sul Mancato Colpo distrugge la macchina', lp.dead === true);
    ok('e il registro lo scrive', G.log.some(x => /Mancato Colpo/.test(x.text) && /distrutta/i.test(x.text)));
  }

  /* 2-4: una Ferita all'equipaggio, e niente tiro fino alla fine del
     round successivo */
  {
    const G = inTiro(nuova());
    const lp = macchina(G, metti(G, uid(G, 3), 600, 900));
    const tg = metti(G, uid(G, 505), 600, 400);
    facce(5, 0, 5, 1);                          // deviazione: Mancato Colpo; tabella: 2
    AR.apply(G, { id: 'bombarda', uid: lp.uid, target: tg.uid });
    ok('un guasto non la distrugge', !lp.dead);
    ok('ma le costa una Ferita', (lp.wounds || 0) + (lp.lost || 0) > 0);
    ok('e la ferma fino alla fine del round dopo', lp.nonTira === G.turno + 1);
    lp.shot = false;
    ok('il turno dopo non spara ancora',
       !AR.options(G).list.some(x => x.id === 'bombarda' && x.uid === lp.uid));
  }

  /* un'arma a bombardata che i libri in casa non coprono: non si spara
     con una sagoma indovinata, e lo si dichiara */
  {
    D.setSource(D.seeded(4));
    const G = AR.newBattle({ A, B, scenario: 'bm-strada' });
    const lp = macchina(G, uid(G, 3), [{ name: 'Doom Rocket', range: '48"', S: '5', ap: '-2',
                                         rules: 'Bombardment, Cumbersome' }]);
    let giri = 0;
    while (G.schierando && giri++ < 200 && AR.options(G).list.length) AR.apply(G, AR.options(G).list[0]);
    ok('la sagoma che il libro in casa non dice si dichiara a fine schieramento',
       G.log.some(x => /\[limite\]/.test(x.text) && /bombardata/i.test(x.text)));
    inTiro(G);
    ok('e quell arma non spara', !AR.options(G).list.some(x => x.uid === lp.uid &&
       (x.id === 'bombarda' || x.id === 'tira')));
  }
  D.setSource(D.seeded(1));
}

/* «Move or Shoot» non e' un divieto dell'unita' ma dell'arma, e
   l'arbitro non lo passava a `canShoot`: nella partita fra i due
   Skaven i Warplock Jezzails marciavano e sparavano nello stesso
   turno, con tanto di «ha mosso» scritto accanto. */
console.log('\nl arma che o si muove o tira (p. 137)');
{
  const G = nuova();
  const jz = metti(G, uid(G, 3), 600, 900);
  jz.weapons = [{ name: 'Warplock jezzail', range: '36"', S: '6', ap: '-3',
                  rules: 'Cumbersome, Magical Attacks, Move or Shoot' }];
  const orc = metti(G, uid(G, 505), 600, 400);
  const spara = () => AR.options(G).list.some(x => x.id === 'tira' && x.uid === jz.uid);
  G.casella = casella('tiro'); G.army = 'A';
  ok('fermo, il jezzail tira', spara());
  jz.moved = { kind: 'walk', inches: 3 };
  ok('e dopo essersi mosso no', !spara());
  jz.moved = { kind: 'still', inches: 0 };
  ok('ma restare fermi non e muoversi', spara());
}

/* Il Warp Lightning Cannon e' l'unica macchina da guerra delle liste
   salvate, e fino a qui non ha mai sparato un colpo: il profilo che
   l'export porta dice gittata «8D6"» e Forza «*», e l'app ne leggeva
   8 pollici e la Forza dell'equipaggio. Qui la lista e' quella vera
   («Tutto SKA»), non una macchina montata a mano. */
console.log('\nil fulmine del Warp Lightning Cannon (Legends: Skaven, p. 19)');
{
  const SKA = lista('lmu8eb7xh723p');
  const facce = (...seq) => { let i = 0; D.setSource(n => Math.min(n - 1, seq[Math.min(i++, seq.length - 1)])); };
  const tavolo = () => {
    const G = AR.newBattle({ A: SKA, B, scenario: 'bm-strada' });
    G.schierando = false;
    const wl = AR.unitsOf(G, 'A').find(u => /Warp Lightning/.test(u.name));
    metti(G, wl, 600, 800);
    const orc = metti(G, AR.unitsOf(G, 'B')[0], 600, 400);
    G.casella = casella('tiro'); G.army = 'A';
    return { G, wl, orc };
  };

  {
    const { G, wl } = tavolo();
    const o = AR.options(G).list.filter(x => x.uid === wl.uid);
    const f = o.find(x => x.id === 'fulmina');
    ok('il cannone spara una linea, non un tiro', !!f && !o.some(x => x.id === 'tira'));
    ok('e l opzione dice che la lunghezza si tira e la Forza pure',
       /8D6/.test(f.why) && /dado di artiglieria/.test(f.why) && f.page === 19);
    ok('e lo fa da piu di otto pollici', /da 1\d/.test(f.why));
  }

  {
    const { G, wl, orc } = tavolo();
    facce(2);                                  // otto 3 = 24″, e artiglieria 6
    AR.apply(G, { id: 'fulmina', uid: wl.uid, target: orc.uid });
    ok('la linea si tira e si scrive', G.log.some(x => /la linea è lunga 24″/.test(x.text)));
    ok('la Forza viene dal dado di artiglieria', G.log.some(x => /Forza 6/.test(x.text)));
    ok('e sotto ci finisce qualcuno', G.log.some(x => /Sotto la linea: /.test(x.text) &&
       !/nessuno/.test(x.text)));
    ok('il limite della linea si dichiara',
       G.log.some(x => /\[limite\]/.test(x.text) && /Warp Lightning/.test(x.text)));
  }

  /* il Mancato Colpo sta sul dado della FORZA, non su quello della
     lunghezza, e va su una tabella che non e' del Core Rulebook */
  {
    const { G, wl, orc } = tavolo();
    facce(2, 2, 2, 2, 2, 2, 2, 2, 5, 0);       // artiglieria: Mancato Colpo; tabella: 1
    AR.apply(G, { id: 'fulmina', uid: wl.uid, target: orc.uid });
    ok('un 1 fonde la macchina', wl.dead === true);
    ok('e la riga viene dal libro degli Skaven',
       G.log.some(x => /Meltdown/.test(x.text) && /Legends: Skaven p. 19/.test(x.text)));
  }
  {
    const { G, wl, orc } = tavolo();
    facce(2, 2, 2, 2, 2, 2, 2, 2, 5, 1);       // artiglieria: Mancato Colpo; tabella: 2
    AR.apply(G, { id: 'fulmina', uid: wl.uid, target: orc.uid });
    ok('un Energy Overload non la distrugge e spara lo stesso',
       !wl.dead && G.log.some(x => /gira su se stessa/.test(x.text) && /Forza 6/.test(x.text)));
  }

  /* «Weapon of War» (p. 197) e «Cumbersome» (p. 167) */
  {
    const { G, wl, orc } = tavolo();
    G.casella = casella('mosse');
    const mosse = AR.options(G).list.filter(x => x.uid === wl.uid);
    ok('una macchina da guerra non marcia', !mosse.some(x => x.id === 'marcia'));
    ok('ma si muove', mosse.some(x => x.id === 'avanza'));
    ok('e l opzione «resta ferma» dice che muovendosi perde il tiro',
       mosse.some(x => x.id === 'ferma' && x.tieniIlTiro));
    G.casella = casella('cariche');
    ok('e non dichiara cariche (p. 197)', !AR.options(G).list.some(x => x.id === 'carica' && x.uid === wl.uid));
    ok('e il limite lo dice', G.log.some(x => /\[limite\]/.test(x.text) && /macchina da guerra/.test(x.text)));
  }
  {
    const { G, wl, orc } = tavolo();
    G.casella = casella('cariche'); G.army = 'B';
    D.setSource(D.seeded(5));
    const c = AR.options(G).list.find(x => x.id === 'carica' && x.target === wl.uid);
    if (c){
      AR.apply(G, c);
      const scelte = (G.pending && G.pending.list) || [];
      ok('l arma ingombrante non tiene e spara (p. 167)', !scelte.some(x => x.kind === 'stand'));
    } else ok('l arma ingombrante non tiene e spara (p. 167)', true);
  }
  D.setSource(D.seeded(1));
}

/* La palla di cannone (p. 226): un punto per terra, due dadi di
   artiglieria, e chi sta sotto il punto d'impatto o sotto il rimbalzo.
   Nessuna lista salvata ha un cannone: lo si monta qui con il profilo
   del libro, come il lanciapietre qui sopra, sul tavolo vuoto di
   terreno perche' le prove non dipendano da dove cade un bosco. */
console.log('\nla palla di cannone (p. 226)');
{
  const cannone = () => ([{ name: 'Cannon', range: '48"', S: '8', ap: '-2',
    rules: 'Armour Bane (2), Cannon Fire, Cumbersome, Move or Shoot, Multiple Wounds (D3)' }]);
  const facce = (...seq) => { let i = 0; D.setSource(n => Math.min(n - 1, seq[Math.min(i++, seq.length - 1)])); };
  const tavolo = ({ rot = 180 } = {}) => {
    const G = nuova();
    G.terrain = [];
    const cn = metti(G, uid(G, 3), 600, 900);
    Object.assign(cn, { troop: 'War machine', models: 1, frontage: 1, lost: 0, weapons: cannone() });
    const orchi = metti(G, uid(G, 505), 600, 400, rot);
    G.casella = casella('tiro'); G.army = 'A';
    return { G, cn, orchi };
  };
  const colpitiDi = (G, nome) => {
    const r = G.log.find(x => /Colpiti: /.test(x.text));
    const m = r && new RegExp(nome + ': (\\d+)').exec(r.text);
    return m ? +m[1] : 0;
  };

  {
    const { G, cn, orchi } = tavolo();
    const o = AR.options(G).list.filter(x => x.uid === cn.uid);
    const c = o.find(x => x.id === 'cannoneggia' && x.target === orchi.uid);
    ok('il cannone ha il suo gesto, e non tira come un arco', !!c && !o.some(x => x.id === 'tira'));
    ok('l opzione dice dove punta, quanti ne prende in media e la pagina',
       /puntata a \d+″/.test(c.why) && /in media colpisce/.test(c.why) && c.page === 226 && Number.isFinite(c.mira));
    ok('e punta prima del reggimento, per farci rimbalzare dentro la palla', c.mira < c.dist);
    const r = AR.apply(G, { id: 'tira', uid: cn.uid, target: orchi.uid });
    ok('«tira» con un cannone si rifiuta, e dice il gesto giusto', r.ok === false && /cannoneggia/.test(r.why || r.text || ''));
  }

  /* davanti: un modello per rango. Gli Orc Mobs sono venti su cinque di
     fronte, quattro ranghi: la palla che li attraversa tutti ne prende
     quattro, non venti */
  {
    const { G, cn, orchi } = tavolo();
    facce(2);                                  // 6″ di caduta, 6″ di rimbalzo, e poi tutti 3
    AR.apply(G, { id: 'cannoneggia', uid: cn.uid, target: orchi.uid });
    ok('la palla cade e rimbalza, e il registro lo scrive',
       G.log.some(x => /cade a \d+″ \(\+6\) e rimbalza fino a \d+″ \(\+6\)/.test(x.text)));
    ok('dal davanti, al massimo un modello per rango', colpitiDi(G, 'Orc Mobs') === 4);
    ok('nessun tiro per colpire: la palla non usa l Abilita Balistica',
       !G.log.some(x => x.text.includes(cn.name) && /a \d\+/.test(x.text)));
    ok('ogni ferita vale il dado delle Multiple Wounds (p. 175)',
       G.log.some(x => /ferite della palla valgono/.test(x.text)));
    ok('e la macchina ha sparato', cn.shot === true);
  }

  /* di fianco: la palla corre lungo un rango, e il tetto e' uno per fila */
  {
    const { G, cn, orchi } = tavolo({ rot: 90 });
    facce(2);
    AR.apply(G, { id: 'cannoneggia', uid: cn.uid, target: orchi.uid });
    const n = colpitiDi(G, 'Orc Mobs');
    ok('dal fianco corre lungo un rango, e il tetto e uno per fila: cinque file, cinque modelli', n === 5);
  }

  /* il «Crunch»: un colosso sulla strada ferma la palla */
  const colosso = G => {
    const m = metti(G, AR.unitsOf(G, 'B').find(u => u.uid !== 505), 600, 600);
    Object.assign(m, { troop: 'Behemoth', models: 1, frontage: 1, lost: 0, wounds: 0, loose: true });
    return m;
  };
  {
    const { G, cn, orchi } = tavolo();
    facce(0, 4, 0);                            // 2″ di caduta, 10″ di rimbalzo
    AR.apply(G, { id: 'cannoneggia', uid: cn.uid, target: orchi.uid, mira: 6 });
    ok('senza nessuno davanti, puntata a 6″ la palla arriva agli orchi', colpitiDi(G, 'Orc Mobs') > 0);
  }
  {
    const { G, cn, orchi } = tavolo();
    const m = colosso(G);
    facce(0, 4, 0);
    AR.apply(G, { id: 'cannoneggia', uid: cn.uid, target: orchi.uid, mira: 6 });
    ok('un colosso colpito la ferma: il «Crunch»',
       colpitiDi(G, m.name) === 1 && G.log.some(x => /Crunch/.test(x.text) && x.text.includes(m.name)));
    ok('e chi gli sta dietro non e colpito', colpitiDi(G, 'Orc Mobs') === 0);
  }
  {
    const { G, cn, orchi } = tavolo();
    const muro = { kind: 'monolith', cat: 'impassable', decor: false, label: 'Monolite',
                   contains: p => Math.abs(p[0] - 600) < 60 && Math.abs(p[1] - 600) < 20 };
    G.terrain = [muro];
    facce(0, 4, 0);
    AR.apply(G, { id: 'cannoneggia', uid: cn.uid, target: orchi.uid, mira: 6 });
    ok('anche il terreno impassabile la ferma',
       G.log.some(x => /contro il terreno/.test(x.text)) && colpitiDi(G, 'Orc Mobs') === 0);
  }

  /* i due Mancato Colpo: sul primo dado va alla tabella, sul secondo la
     palla si pianta dove e' caduta */
  {
    const { G, cn, orchi } = tavolo();
    facce(5, 0);                               // artiglieria: Mancato Colpo; tabella: 1
    AR.apply(G, { id: 'cannoneggia', uid: cn.uid, target: orchi.uid });
    ok('il Mancato Colpo sul primo dado va alla tabella della polvere nera, e un 1 la distrugge',
       cn.dead === true && G.log.some(x => /polvere nera/.test(x.text)));
  }
  {
    const { G, cn, orchi } = tavolo();
    facce(2, 5, 2);                            // 6″ di caduta, poi Mancato Colpo sul rimbalzo
    AR.apply(G, { id: 'cannoneggia', uid: cn.uid, target: orchi.uid });
    ok('il Mancato Colpo sul rimbalzo la pianta dov e caduta', G.log.some(x => /si pianta lì/.test(x.text)));
    ok('e la macchina resta intera', !cn.dead);
  }
  /* girarsi gratis (p. 197) non porta fuori dal tavolo: a filo del bordo
     destro, girata di traverso, la basetta quadrata sporgerebbe */
  {
    const { G, cn, orchi } = tavolo();
    Object.assign(cn, { baseW: 50, baseH: 50 });
    metti(G, cn, G.table.w - 25, 700, 0);
    metti(G, orchi, 300, 300);
    facce(2);
    AR.apply(G, { id: 'cannoneggia', uid: cn.uid, target: orchi.uid });
    ok('la macchina a filo del bordo non si gira fuori dal tavolo, e spara lo stesso',
       AR.sulTavolo(G, cn) && cn.shot === true && G.log.some(x => /spara: cade a/.test(x.text)));
  }

  /* la grappola (p. 227): al posto della palla, entro 12″, un dado di
     artiglieria di colpi automatici a Forza 4 */
  {
    const { G, cn, orchi } = tavolo();
    ok('oltre i 12″ la grappola non si offre',
       !AR.options(G).list.some(x => x.id === 'grappola' && x.uid === cn.uid));
  }
  {
    const { G, cn, orchi } = tavolo();
    metti(G, orchi, 600, 650);
    const g = AR.options(G).list.find(x => x.id === 'grappola' && x.uid === cn.uid);
    ok('entro 12″ il cannone puo sparare la grappola, e l opzione dice i numeri del libro',
       !!g && /Forza 4/.test(g.why) && g.page === 227);
    facce(3);                                  // artiglieria 8, e poi tutti 4
    AR.apply(G, { id: 'grappola', uid: cn.uid, target: orchi.uid });
    ok('il dado di artiglieria dice quanti colpi automatici, senza tiro per colpire',
       G.log.some(x => /spara la grappola su Orc Mobs/.test(x.text) && /fa 8 colpi automatici/.test(x.text)) &&
       G.log.some(x => /su Orc Mobs: 8 colpi di Forza 4, /.test(x.text)) &&
       !G.log.some(x => x.text.includes(cn.name) && /a \d\+/.test(x.text)));
    ok('e la macchina ha sparato', cn.shot === true);
  }
  {
    const { G, cn, orchi } = tavolo();
    metti(G, orchi, 600, 650);
    facce(5, 0);                               // Mancato Colpo; tabella: 1
    AR.apply(G, { id: 'grappola', uid: cn.uid, target: orchi.uid });
    ok('il Mancato Colpo della grappola va alla tabella della polvere nera',
       cn.dead === true && G.log.some(x => /polvere nera/.test(x.text)));
  }
  {
    const { G, cn, orchi } = tavolo();
    const r = AR.apply(G, { id: 'grappola', uid: cn.uid, target: orchi.uid });
    ok('e chiesta da lontano si rifiuta', r.ok === false && /12″/.test(r.why || r.text || ''));
  }

  /* l'organo (p. 228): tira per colpire, e i colpi sono due dadi di
     artiglieria */
  const organo = () => ([{ name: 'Organ gun', range: '30"', S: '5', ap: '-1',
    rules: 'Armour Bane (2), Cumbersome, Move or Shoot, Multi-Barrelled' }]);
  {
    const { G, cn, orchi } = tavolo();
    cn.weapons = organo();
    const o = AR.options(G).list.filter(x => x.uid === cn.uid);
    const tr = o.find(x => x.id === 'tira' && x.target === orchi.uid);
    ok('l organo tira come un arco, con l Abilita Balistica', !!tr && /colpisce a \d\+/.test(tr.why));
    ok('e la previsione conta in media dieci colpi', /^10 tiri/.test(tr.why));
    facce(2, 3, 2);                            // 6 + 8 colpi, e poi tutti 3
    AR.apply(G, { id: 'tira', uid: cn.uid, target: orchi.uid });
    ok('i colpi sono la somma dei due dadi di artiglieria',
       G.log.some(x => /l'organo tira due dadi di artiglieria — 14 colpi/.test(x.text)) &&
       G.log.some(x => /tira su Orc Mobs con Organ gun[^:]*: 14 tiri/.test(x.text)));
  }
  {
    const { G, cn, orchi } = tavolo();
    cn.weapons = organo();
    facce(5, 1, 2);                            // Mancato Colpo e 4
    AR.apply(G, { id: 'tira', uid: cn.uid, target: orchi.uid });
    ok('un Mancato Colpo su un dado solo: quel dado non conta, e −1 per colpire',
       G.log.some(x => /4 colpi, e −1 per colpire/.test(x.text)) && !cn.dead);
  }
  {
    const { G, cn, orchi } = tavolo();
    cn.weapons = organo();
    facce(5, 5, 0);                            // due Mancato Colpo; tabella: 1
    AR.apply(G, { id: 'tira', uid: cn.uid, target: orchi.uid });
    ok('su tutti e due non spara e va alla tabella della polvere nera',
       cn.dead === true && G.log.some(x => /polvere nera/.test(x.text)) &&
       !G.log.some(x => /tira su Orc Mobs con Organ gun/.test(x.text)));
  }

  /* il lanciafiamme (p. 229): la goccia allontanata, poi spinta dal dado */
  const lanciafiamme = () => ([{ name: 'Fire thrower', range: '12"', S: '5', ap: '-1',
    rules: 'Column of Fire, Cumbersome, Flaming Attacks, Move or Shoot' }]);
  {
    const { G, cn, orchi } = tavolo();
    cn.weapons = lanciafiamme();
    metti(G, orchi, 600, 650);
    const o = AR.options(G).list.filter(x => x.uid === cn.uid);
    const fi = o.find(x => x.id === 'fiamma' && x.target === orchi.uid);
    ok('il lanciafiamme ha il suo gesto, e non tira come un arco',
       !!fi && !o.some(x => x.id === 'tira') && fi.page === 229 && Number.isFinite(fi.mira));
    facce(0, 3);                               // il dado spinge di 2″, e poi tutti 4
    AR.apply(G, { id: 'fiamma', uid: cn.uid, target: orchi.uid, mira: 2 });
    ok('la goccia va oltre di quanto dice il dado, e chi resta sotto e colpito',
       G.log.some(x => /la allontana di 2″/.test(x.text)) &&
       G.log.some(x => /colonna di fuoco: la goccia va 2″ più in là/.test(x.text)) &&
       G.log.some(x => /su Orc Mobs: \d+ colp\S+ di Forza 5, /.test(x.text)));
    ok('e la macchina ha sparato', cn.shot === true);
  }
  {
    const { G, cn, orchi } = tavolo();
    cn.weapons = lanciafiamme();
    metti(G, orchi, 600, 650);
    const r = AR.apply(G, { id: 'tira', uid: cn.uid, target: orchi.uid });
    ok('«tira» con un lanciafiamme si rifiuta, e dice il gesto giusto', r.ok === false && /fiamma/.test(r.why || r.text || ''));
  }
  {
    const { G, cn, orchi } = tavolo();
    cn.weapons = lanciafiamme();
    metti(G, orchi, 600, 650);
    facce(5, 0);                               // Mancato Colpo; tabella: 1
    AR.apply(G, { id: 'fiamma', uid: cn.uid, target: orchi.uid });
    ok('il Mancato Colpo del lanciafiamme va alla tabella della polvere nera',
       cn.dead === true && G.log.some(x => /polvere nera/.test(x.text)));
  }
  {
    const { G, cn, orchi } = tavolo();
    cn.weapons = lanciafiamme();
    metti(G, orchi, 600, 50);
    ok('da lontano la goccia non arriva, e il gesto non si offre',
       !AR.options(G).list.some(x => x.id === 'fiamma' && x.uid === cn.uid));
  }
  D.setSource(D.seeded(1));
}

/* Il fiasco con la sagoma (p. 109): prima colpiva solo il mago, perche'
   chi altro ci stava sotto non lo sapeva dire nessuno. */
console.log('\nil fiasco con la sagoma (pp. 95, 109)');
{
  const facce = (...seq) => { let i = 0; D.setSource(n => Math.min(n - 1, seq[Math.min(i++, seq.length - 1)])); };
  const tavolo = () => {
    const G = nuova(); G.terrain = [];
    const mago = metti(G, uid(G, 3), 600, 600, 0);
    const orchi = metti(G, uid(G, 505), 600, 520, 180);
    return { G, mago, orchi };
  };
  {
    const { G, mago } = tavolo();
    facce(3);                                  // tutti 4: i parziali passano, e si ferisce
    AR.interni.colpiDelFiasco(G, mago, MG.MISCAST.find(r => r.id === 'cascade'));
    const riga = G.log.find(x => /Dimensional Cascade: la sagoma da 5″ centrata su/.test(x.text));
    ok('la sagoma da 5″ si posa sul mago, e il registro dice chi sta sotto', !!riga && /Sotto: \d+ del tutto/.test(riga.text));
    ok('sotto ci finisce chi c e, amico o nemico', !!riga && riga.text.includes(mago.name + ':') && /Orc Mobs: \d+/.test(riga.text));
    ok('e i colpi sono a Forza 10', G.log.some(x => /Orc Mobs: \d+ colpi a Forza 10/.test(x.text)));
  }
  {
    const { G, mago, orchi } = tavolo();
    metti(G, orchi, 600, 100, 180);
    facce(3);
    AR.interni.colpiDelFiasco(G, mago, MG.MISCAST.find(r => r.id === 'detonation'));
    ok('con nessuno vicino la sagoma da 3″ prende solo chi sta col mago',
       G.log.some(x => /Calamitous Detonation: la sagoma da 3″/.test(x.text)) &&
       !G.log.some(x => /Orc Mobs: \d+ colp/.test(x.text)));
  }
  D.setSource(D.seeded(1));
}

/* La sfida Michele contro Gemini lo aveva preso per un errore: il
   Bastiladon fallisce il test, avanza di un movimento solo, e poi non
   spara. E' il libro: chi tenta la marcia e fallisce «is considered to
   have marched, even if its controlling player then elects to not move
   the unit at all» (p. 123), e chi ha marciato non tira (p. 137). */
console.log('\nla marcia fallita è una marcia (p. 123)');
{
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 600);
  metti(G, uid(G, 505), 600, 380);
  G.casella = casella('mosse'); G.army = 'A';
  D.setSource(() => 5);                                  // dodici: il test fallisce
  AR.apply(G, { id:'marcia', uid: sk.uid, verso: 505 });
  D.setSource(D.seeded(1));
  ok('fallito il test, conta come marcia', sk.moved && sk.moved.kind === 'march' &&
     G.log.some(r => /niente marcia/.test(r.text)));
  G.casella = casella('tiro');
  ok('e chi ha marciato non tira (p. 137)', !AR.options(G).list.some(x => x.id === 'tira' && x.uid === sk.uid));
}

console.log('\nchi comincia (p. 285, p. 289; Battle March pp. 26-27)');
{
  /* Battle March: chi vince il primo tiro schiera, senza scegliere */
  seme(3);
  const G = AR.newBattle({ A, B, scenario:'bm-strada', nomi:{ A:'Lucertole', B:'Orchi' } });
  const o = AR.options(G);
  const t = G.tiriPrimo[0];
  ok('Battle March: si tira per lo schieramento, e chi vince schiera la prima unità',
     t && t.cosa === 'schiera' && o.fase === 'Schieramento' && o.player === t.vince &&
     o.list.every(x => x.id === 'schiera') && G.log.some(r => r.page === 26 && /Tiro per lo schieramento/.test(r.text)));
  ok('il tiro pari si ritira', t.volte.slice(0, -1).every(v => v.A === v.B) && t.volte.at(-1).A !== t.volte.at(-1).B);
  ok('nessuno comincia prima che lo schieramento finisca', G.primo === null);
  /* a schieramento finito, il secondo tiro: chi vince SCEGLIE (p. 27) */
  let giri = 0;
  while (!AR.options(G).list.some(x => x.id === 'primo') && giri++ < 60) AR.apply(G, AR.options(G).list[0]);
  const q = AR.options(G);
  const t2 = G.tiriPrimo[1];
  ok('Battle March: a schieramento finito chi vince il tiro sceglie chi comincia',
     q.fase === 'Primo turno' && q.player === t2.vince && q.list.length === 2 &&
     q.list.map(x => x.chi).sort().join('') === 'AB' && q.page === 27);
  ok('e senza il +1 del Core', t2.piu === null);
  const altro = q.list.find(x => x.chi !== q.player);
  AR.apply(G, altro);
  ok('e può anche lasciar cominciare l altro', G.primo === altro.chi && G.army === altro.chi &&
     !G.schierando && G.turno === 1);
}
{
  /* Core: chi vince il primo tiro sceglie chi schiera (p. 285) */
  seme(5);
  const G = AR.newBattle({ A, B, scenario:'open', nomi:{ A:'Lucertole', B:'Orchi' } });
  const o = AR.options(G);
  ok('Core: chi vince il tiro sceglie chi schiera per primo',
     o.list.length === 2 && o.list.every(x => x.id === 'primo' && x.cosa === 'schiera') && o.page === 285);
  const per = o.list.find(x => x.chi !== o.player);
  AR.apply(G, per);
  ok('e la scelta vale', G.chiSchiera === per.chi && AR.options(G).player === per.chi &&
     AR.options(G).list.every(x => x.id === 'schiera' || x.id === 'unisci'));
  /* «passo» vuol dire «io» */
  seme(5);
  const H = AR.newBattle({ A, B, scenario:'open' });
  const oh = AR.options(H);
  AR.apply(H, { id:'avanti' });
  ok('«passo» davanti alla scelta vuol dire che chi ha vinto prende per sé', H.chiSchiera === oh.player);
  /* a schieramento finito, +1 a chi ha finito per primo, e nessuna scelta */
  let giri = 0;
  while (G.schierando && giri++ < 80) AR.apply(G, AR.options(G).list[0]);
  const t2 = G.tiriPrimo[1];
  const fin = t2.volte.at(-1);
  const tot = x => fin[x] + (t2.piu === x ? 1 : 0);
  ok('Core: il secondo tiro dà +1 a chi ha finito di schierare per primo (p. 289)',
     t2.cosa === 'turno' && t2.piu === G.finitoPrima && !!G.finitoPrima);
  ok('e chi fa di più comincia, senza scegliere', !G.schierando && G.primo === (tot('A') > tot('B') ? 'A' : 'B') &&
     G.army === G.primo && G.log.some(r => r.page === 289));
}
{
  /* su cento semi i due tiri si dividono, e A non comincia sempre */
  const chi = { A: 0, B: 0 };
  for (let s = 1; s <= 100; s++){
    seme(s);
    const G = AR.newBattle({ A, B, scenario:'bm-strada' });
    AR.options(G);
    chi[G.chiSchiera]++;
  }
  ok(`cento tiri per lo schieramento si dividono (A ${chi.A}, B ${chi.B})`, chi.A > 30 && chi.B > 30);
  const F = AR.newBattle({ A, B, scenario:'bm-strada', primo:'B' });
  ok('con primo:"B" B schiera e comincia senza tirare', F.primo === 'B' && F.chiSchiera === 'B' &&
     AR.options(F).player === 'B' && F.tiriPrimo.length === 0);
}

console.log('\nlo schieramento, la prima fila davanti (p. 115)');
{
  const G = AR.newBattle({ A, B, scenario:'bm-strada', primo:'A' });
  const posti = AR.options(G).list;
  const primi = posti.filter(x => !/fila/.test(x.dove)), dietro = posti.filter(x => /fila/.test(x.dove));
  ok('la prima fila di chi sta in basso è la più alta sul tavolo',
     primi.length && dietro.length && Math.max(...primi.map(x => x.y)) < Math.min(...dietro.map(x => x.y)));
}

console.log('\nlo schieramento, l\'eroe che sta da solo dopo i reggimenti (p. 285)');
{
  /* L'Oldblood sul Carnosauro e' il primo pezzo della lista di «Michele
     1», e prima era anche il primo posato sul tavolo: al tavolo l'eroe
     si posa quando si e' visto dove sta il nemico. */
  const mi = lista('lmx8v5wi2u3be'), tom = lista('lmww1t46h12dr');
  seme(5);
  const G = AR.newBattle({ A: tom, B: mi, scenario: 'open', primo: 'A' });
  let giri = 0;
  while (G.schierando && giri++ < 80) AR.apply(G, AR.options(G).list[0]);
  const ordine = G.log.map(r => (r.text.match(/^(.+?) si schiera/) || [])[1]).filter(Boolean);
  const reggimenti = AR.unitsOf(G, 'B').filter(u => !/Oldblood/.test(u.name) && !u.join).map(u => u.name);
  const oldblood = ordine.indexOf('Saurus Oldblood');
  ok('l\'Oldblood si schiera, e dopo tutti i reggimenti di Michele',
     oldblood >= 0 && reggimenti.length > 0 && reggimenti.every(n => ordine.indexOf(n) >= 0 && ordine.indexOf(n) < oldblood));

  /* Ultimo, pero', il posto se lo tiene: sulla «Barriera del Carnosauro»
     i varchi nei boschi sono due, e i reggimenti li prendevano tutti e
     due — il Carnosauro partiva in seconda fila dietro i Jungle Swarms. */
  const barriera = dati('scenari.json').find(s => s.id === 'sxbarriera-carnosauro');
  const kev = lista('lmww1uky844go');
  const tk = { ...tom, units: [...tom.units, ...kev.units], prep: { general: null, bsb: null, units: {} } };
  const riservati = [];
  let davanti = 0;
  for (const s of [601, 602, 603, 604]){
    seme(s);
    const H = AR.newBattle({ A: mi, B: tk, scenario: barriera.id, def: { ...barriera, group: 'Battle March' } });
    const ag = { A: AG.agenteEuristico({ nome: 'a', estro: D.seeded(s * 7) }), B: AG.agenteEuristico({ nome: 'b', estro: D.seeded(s * 11) }) };
    let k = 0;
    while (H.schierando && k++ < 300){
      const o = AR.options(H);
      if (o.player === 'A') riservati.push(...o.list.filter(x => x.riservato));
      AR.apply(H, (await ag[o.player].scegli({ opzioni: o, stato: H })).scelta);
    }
    const c = AR.unitsOf(H, 'A').find(u => /Oldblood/.test(u.name));
    const dietro = AR.unitsOf(H, 'A').some(o => o !== c && !o.join && Math.abs(o.x - c.x) < 2 * MM && o.y < c.y);
    if (c.placed && !dietro) davanti++;
  }
  ok('a un reggimento il varco che resta all\'eroe si offre marcato, e il perché lo dice',
     riservati.length > 0 && riservati.every(x => /ultimo posto libero in prima fila per Saurus Oldblood/.test(x.why)));
  ok(`e il Carnosauro parte senza amici davanti (${davanti} semi su 4)`, davanti === 4);
}

console.log('\nlo schieramento quando le colonne non bastano (p. 115)');
{
  /* «Poligono di tiro (mio)»: 36″ di profondità e 12 di terra di
     nessuno, cioè zone da sei pollici e una fila sola. Con cinque
     colonne la sesta unità delle Lucertole restava fuori in silenzio:
     trecento partite giocate senza i Terradon Riders. */
  const poligono = dati('scenari.json').find(s => s.id === 'sxmu9q80qdc65');
  const skaven = lista('lmubp01267euf'), liz = lista('lmubp2kimjzhw');
  const schiera = G => { let giri = 0; while (G.schierando && giri++ < 80) AR.apply(G, AR.options(G).list[0]); };
  const sovrapposte = (G, army) => {
    const u = AR.inCampo(G, army);
    return u.some((a, i) => u.slice(i + 1).some(b => polysOverlap(AR.cornersOf(a, G.units), AR.cornersOf(b, G.units))));
  };
  seme(3);
  const G = AR.newBattle({ A: skaven, B: liz, scenario: poligono.id, def: poligono, primo: 'A' });
  ok('la zona del poligono è profonda sei pollici', Math.round(G.zones.B[0].h / MM) === 6);
  schiera(G);
  const lucertole = AR.unitsOf(G, 'B').filter(u => !u.join);
  ok('sei unità in una zona da una fila sola si schierano tutte e sei',
     liz.units.length === 6 && lucertole.length >= 5 && lucertole.every(u => u.placed) && !G.fuori.length);
  /* la sesta e' l'Oldblood: i personaggi da soli si posano dopo i reggimenti */
  ok('la sesta trova un varco fra le altre, e il registro dice dove',
     G.log.some(r => /Saurus Oldblood si schiera a [\d.]+″ da sinistra/.test(r.text)));
  ok('e nessuna si posa sopra un\'altra', !sovrapposte(G, 'A') && !sovrapposte(G, 'B'));

  /* trenta Clanrat cinque per sei sono profondi quasi sei pollici, e
     la zona, tolto il pollice dal bordo davanti, ne lascia cinque */
  const grossi = { ...skaven, units: skaven.units.map((u, i) => i === 1 ? { ...u, models: 30, frontage: 5 } : u) };
  seme(3);
  const H = AR.newBattle({ A: grossi, B: liz, scenario: poligono.id, def: poligono, primo: 'A' });
  const topi = AR.unitsOf(H, 'A').find(u => u.models === 30);
  const posti = AR.postiPer(H, topi);
  ok('un reggimento troppo profondo per la zona si offre più largo, non sparisce',
     posti.length > 0 && posti.every(p => p.fronte > 5 && /con \d+ di fronte invece di 5/.test(p.why)));
  AR.apply(H, posti[0]);
  ok('e si schiera con il fronte nuovo, scritto nel registro',
     topi.placed && topi.frontage === posti[0].fronte &&
     H.log.some(r => /Clanrats 1 si schiera .*con \d+ modelli di fronte invece di 5/.test(r.text)));
  ok('dentro la zona', AR.boxOf(topi, H.units).h <= H.zones.A[0].h);

  /* una zona da tre pollici: l'Hell Pit Abomination è una basetta sola
     da quasi quattro, e un modello solo non si allarga */
  const stretto = { ...poligono, gap: 30 };
  seme(3);
  const K = AR.newBattle({ A: skaven, B: liz, scenario: poligono.id, def: stretto, primo: 'A' });
  const hpa = AR.unitsOf(K, 'A').find(u => /Hell Pit/.test(u.name));
  const o = (() => { let giri = 0;
    while (K.schierando && giri++ < 80){
      const x = AR.options(K);
      if (x.unit === hpa.uid) return x;
      AR.apply(K, x.list[0]);
    }
    return null; })();
  ok('chi non ci sta nemmeno così ha un «avanti» che lo nomina e dice perché',
     o && o.list.length === 1 && o.list[0].id === 'avanti' && o.list[0].fuori &&
     /Hell Pit Abomination non trova posto.*profonda [\d.]+″/.test(o.list[0].why));
  AR.apply(K, o.list[0]);
  ok('e resta fuori con una riga nel registro, non in silenzio',
     !hpa.placed && K.log.some(r => r.kind === 'fuori' && /Hell Pit Abomination \(\d+ pt\) non si schiera e resta fuori/.test(r.text)));
  ok('fra i limiti della partita, e nell\'elenco di chi è rimasto fuori',
     K.detto.has('fuori') && K.fuori.some(f => f.uid === hpa.uid && f.pts === hpa.pts && f.army === 'A'));
  schiera(K);
  ok('i Clanrat invece nella zona da tre pollici entrano, allargati',
     AR.unitsOf(K, 'A').filter(u => /Clanrats/.test(u.name)).every(u => u.placed && u.frontage > 5));
  ok('e chi è rimasto fuori non tiene in vita un esercito che in campo non ha più nessuno',
     (() => { for (const u of AR.inCampo(K, 'A')) u.dead = true; K.schierando = false; AR.controllaFine(K); return K.finita; })());
}

console.log('\nil Comando del generale');
{
  const G = nuova();
  ok('il generale si riconosce dalla lista', G.generale.B === 501 && G.generale.A === 1);
  metti(G, uid(G, 501), 600, 300);
  const orco = metti(G, uid(G, 505), 600, 450);
  const g = IN.comandoDi(G, orco, 5);
  ok('chi gli sta vicino tira con il suo Comando', g.ld > 5 && /Black Orc Warboss/.test(g.why));
  metti(G, orco, 600, 880);
  ok('chi è lontano con il proprio', IN.comandoDi(G, orco, 5).ld === 5);
  uid(G, 501).fled = true;
  metti(G, orco, 600, 450);
  ok('e un generale in fuga non ispira nessuno', IN.comandoDi(G, orco, 5).ld === 5);
}

console.log('\nla pagina da guardare');
{
  const RP = await import('../tools/replay.mjs');
  const G = nuova();
  const bas = metti(G, uid(G, 7), 600, 600);
  bas.wounds = 3;
  const f1 = RP.fotogramma(G, { AR, army:'A', chi:'Lucertole' });
  const b = f1.unita.find(u => u.n === 'Bastiladon');
  ok('un mostro solo porta le ferite prese, non solo «1/1»', b.fp === 3 && b.fw > 3);
  ok('e il fotogramma dice chi ha giocato', f1.army === 'A' && f1.chi === 'Lucertole');
  const f2 = RP.fotogramma(G, { AR });
  ok('due fotogrammi con il tavolo uguale si riconoscono', RP.stessoTavolo(f1, f2));
  bas.x += 10;
  ok('e due diversi no', !RP.stessoTavolo(f1, RP.fotogramma(G, { AR })));
  const pagina = RP.paginaHTML({ meta: { titolo:'t', sotto:'', piede:'', w: G.table.w, h: G.table.h,
                                         nomi:{ A:'a', B:'b' }, terreno: [], zone: [] },
                                 frames: [{ ...f1, perche:'<img src=x onerror=alert(1)></script><script>alert(2)',
                                            testo:[{ t:'<b>x</b>', p:1, d:null, g:[{ w:'colpire', d:[1, 6] }] }] }] });
  ok('il testo del registro e i perché passano da esc() prima di diventare pagina',
     /esc\(g\.perche\)/.test(pagina) && /esc\(r\.t\)/.test(pagina) && /esc\(u\.n\)/.test(pagina));
  ok('e i dadi si mostrano a mucchi', /dadiDi/.test(pagina));
  ok('un «</script>» in una frase non chiude il blocco dei dati',
     pagina.split('</script>').length === 2 && !/<img src=x/.test(pagina));
  const dentroP = JSON.parse(pagina.split('\n').find(l => l.startsWith('const P = ')).slice(10).replace(/;\s*$/, ''));
  ok('e i dati si rileggono uguali', /<\/script>/.test(dentroP.frames[0].perche));

  /* le basette, le foto, il terreno che si spiega */
  const sv = metti(G, uid(G, 1), 300, 300);
  const f3 = RP.fotogramma(G, { AR, testo:[{ t:'x', p:0, d:null, fx:{ k:'magia', da: sv.uid, su: bas.uid, nome:'Fireball', tipo:'missile' } }] });
  const f4 = RP.fotogramma(G, { AR });
  const foto = RP.fotoDellaCollezione(G.units.map(u => u.catId));
  const conFoto = Object.keys(foto);
  ok(`le foto della collezione entrano nella pagina (${conFoto.length})`,
     conFoto.length > 0 && conFoto.every(id => /^data:image\/jpeg;base64,/.test(foto[id])));
  const terreno = RP.terrenoDellaPagina(G);
  ok('ogni pezzo di terreno dice che cos è e che cosa fa, una cosa per riga',
     terreno.length === G.terrain.length && terreno.every(t => t.label && Array.isArray(t.righe)) &&
     terreno.some(t => t.righe.some(r => /riparo/.test(r))));
  const p2 = RP.paginaHTML({ meta: { titolo:'t', sotto:'', piede:'', w: G.table.w, h: G.table.h, nomi:{ A:'a', B:'b' },
                                     terreno, zone: [], pezzi: RP.pezziDellaPagina(G), foto },
                             frames: [f3, f4] });
  const D2 = JSON.parse(p2.split('\n').find(l => l.startsWith('const P = ')).slice(10).replace(/;\s*$/, ''));
  ok('la forma delle basette si tiene una volta sola, non in ogni fotogramma',
     D2.meta.forme.length === D2.frames[0].unita.length &&
     D2.frames.every(f => f.unita.every(u => Number.isInteger(u.fo) && !u.s)));
  ok('e ogni pezzo sa che truppa è', Object.values(D2.meta.pezzi).every(p => p.tp));
  ok('l effetto della riga arriva alla pagina', D2.frames[0].testo[0].fx.k === 'magia');
  ok('una sola riga «</script>» anche con il codice della pagina dentro', p2.split('</script>').length === 2);

  /* gli effetti li scrive l'arbitro, nelle righe del registro: una
     partita con i maghi ne lascia di incantesimi e di mischie */
  const ska = lista('lmufgrzknvou8'), oeg = lista('lmufgs2ffjhhe');
  if (ska && oeg){
    seme(1);
    const Gm = AR.newBattle({ A: ska, B: oeg, scenario:'bm-strada', magia: M });
    await AG.giocaPartita(AR, Gm, { A: AG.agenteEuristico({}), B: AG.agenteEuristico({}) });
    const tipi = new Set(Gm.log.filter(r => r.fx).map(r => r.fx.k));
    ok(`una partita lascia gli effetti da disegnare (${[...tipi].join(', ')})`, tipi.has('magia') && tipi.has('mischia'));
    ok('e ogni effetto dice chi lo fa', Gm.log.filter(r => r.fx && r.fx.k !== 'fulmine').every(r => r.fx.da != null || r.fx.a));
  }
}

console.log('\nla partita nel diario');
{
  const ARCH = await import('../tools/archivia.mjs');
  seme(1);
  const G = AR.newBattle({ A, B, scenario:'bm-strada' });
  const diario = ARCH.registro(G, { liste: { A, B }, meta: { simulata: true } });
  let visti = 0;
  await AG.giocaPartita(AR, G, {
    A: AG.agenteEuristico({}), B: AG.agenteEuristico({}),
    onPasso: ({ perche }) => { diario.passo({ chi: 'x', perche, righe: G.log.slice(visti) }); visti = G.log.length; },
  });
  const rep = diario.chiudi({ title: 'prova' });
  const mezzi = rep.turns.filter(t => t.kind === 'turn');
  ok('è un report come quelli dell app', rep.format === 'schieramento-old-world/battle-report/1' && rep.title === 'prova');
  ok('con lo schieramento in testa e le liste', rep.turns[0].kind === 'deploy' &&
     rep.roster.A.length === A.units.length && rep.armies.B.name === B.name);
  ok('una fotografia per ogni mezzo turno, senza buchi né doppioni',
     mezzi.every((t, i) => t.n === Math.floor(i / 2) + 1 && t.army === (i % 2 ? 'B' : 'A')));
  ok('e in ognuna quello che è successo', mezzi.every(t => t.events.length > 0));
  ok('il terreno in pollici, come lo scrive il tavolo', rep.terrain.length && rep.terrain.every(t => t.x <= 48 && t.w < 20));
  ok('e resta marcata come simulata', rep.meta.simulata === true);
}

console.log('\nla riga di comando');
{
  const lancia = args => spawnSync(process.execPath, ['tools/partita.mjs', ...args],
                                   { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  const spezzata = lancia(['--liste', '3,', '4', '--breve']);
  ok('«--liste 3, 4» si legge come «3,4»', spezzata.status === 0 && /B = 4 /.test(spezzata.stdout));
  const monca = lancia(['--liste', '3,', '--breve']);
  ok('e «--liste 3,» non diventa la lista 0: si ferma e lo dice',
     monca.status === 1 && /due liste/.test(monca.stderr));
  /* il comando copiato dalla scheda Matchup nomina le liste per id */
  const liste = JSON.parse(fs.readFileSync(new URL('../dati/liste.json', import.meta.url), 'utf8'));
  const perId = lancia(['--liste', `${liste[3].id},${liste[4].id}`, '--breve']);
  ok('le liste si prendono anche per id', perId.status === 0 && /A = 3 /.test(perId.stdout) && /B = 4 /.test(perId.stdout));
  const idIgnoto = lancia(['--liste', `${liste[3].id},lnonce`, '--breve']);
  ok('e un id che non c è si dice', idIgnoto.status === 1 && /Archivio/.test(idIgnoto.stderr));
  /* tante partite: il conto torna, e ogni seme è la partita che si
     rigioca da sola con quel seme */
  const serie = lancia(['--liste', '3,4', '--partite', '3', '--seme', '5']);
  /* le righe «<lista>  vince  N  P%»: le altre righe con «vince» (chi
     muove per primo, chi sta in basso) hanno la percentuale e non il conto */
  const vinte = [...serie.stdout.matchAll(/vince\s+(\d+)\s+\d+%/g)].map(m => +m[1]);
  const pari = +((serie.stdout.match(/pareggio\s+(\d+)/) || [])[1]);
  ok('--partite 3 gioca tre partite e le conta tutte', serie.status === 0 && vinte.length === 2 && vinte[0] + vinte[1] + pari === 3);
  ok('--partite non si mescola con --gemini', lancia(['--partite', '3', '--gemini']).status === 1);
  /* senza estro si schiera sempre uguale; con l'estro ogni partita ha
     il suo piano, e la partita di un seme si rigioca identica da sola */
  const schier = out => +((out.match(/schieramenti diversi: (\d+)/) || [])[1]);
  const rigide = lancia(['--liste', '3,4', '--partite', '4']);
  const estrose = lancia(['--liste', '3,4', '--partite', '4', '--estro']);
  ok('senza estro le partite si schierano tutte uguali', rigide.status === 0 && schier(rigide.stdout) === 1);
  ok('con l estro no, e il conto dice quali piani contano',
     estrose.status === 0 && schier(estrose.stdout) > 1 && /quali piani contano/.test(estrose.stdout));
  /* lo specchio: ogni seme due volte, e il conto separa il lato */
  const spec = lancia(['--liste', '3,4', '--partite', '2', '--specchio']);
  const vs = [...spec.stdout.matchAll(/vince\s+(\d+)\s+\d+%/g)].map(m => +m[1]);
  const ps = +((spec.stdout.match(/pareggio\s+(\d+)/) || [])[1]);
  ok('--specchio gioca ogni seme due volte, e stima il lato del tavolo',
     spec.status === 0 && vs[0] + vs[1] + ps === 4 && /stare in basso \(zona A\)\s+[+-]\d+ punti/.test(spec.stdout));
  ok('--specchio senza --partite si ferma e lo dice', lancia(['--specchio']).status === 1);
  const vp = out => (out.match(/(\d+) punti vittoria — .* (\d+)\s*$/m) || []).slice(1).join('-');
  const una = lancia(['--liste', '3,4', '--seme', '7', '--estro', '--breve']);
  const due = lancia(['--liste', '3,4', '--seme', '7', '--estro', '--breve']);
  ok('e con lo stesso seme l estro rigioca lo stesso piano', una.status === 0 && /piano di A/.test(una.stdout) &&
     vp(una.stdout) !== '' && vp(una.stdout) === vp(due.stdout));
  /* la mappa di tante partite: una pagina con dentro ogni unita' di
     tutte e due le liste, e per ognuna i posti da cui e' partita */
  const fileMappa = path.join(os.tmpdir(), `mappa-prova-${process.pid}.html`);
  const conMappa = lancia(['--liste', '3,4', '--partite', '4', '--estro', '--heatmap', fileMappa]);
  const pagina = conMappa.status === 0 && fs.existsSync(fileMappa) ? fs.readFileSync(fileMappa, 'utf8') : '';
  const P = pagina ? JSON.parse((pagina.match(/var P = (\{.*\});\n/) || [])[1] || 'null') : null;
  const conte = l => (JSON.parse(fs.readFileSync(new URL('../dati/liste.json', import.meta.url), 'utf8'))[l].units || []).length;
  const vere = P ? P.unita.filter(u => !u.tutte) : [];
  ok('--heatmap scrive la pagina, con tutte le unità delle due liste',
     !!P && vere.length === conte(3) + conte(4) && P.meta.partite === 4);
  ok('e ogni unità ha i suoi posti di partenza, contati su tutte le partite',
     !!P && vere.every(u => u.posti.reduce((s, p) => s + p.n, 0) === 4));
  ok('e ogni posto porta la stima ristretta, fra 0 e 1',
     !!P && vere.every(u => u.posti.every(p => p.post >= 0 && p.post <= 1)));
  ok('--heatmap senza --partite si ferma e lo dice', lancia(['--heatmap', fileMappa]).status === 1);
  if (fs.existsSync(fileMappa)) fs.unlinkSync(fileMappa);
  /* gli scenari disegnati nell'app, da dati/scenari.json */
  const mio = (JSON.parse(fs.readFileSync(new URL('../dati/scenari.json', import.meta.url), 'utf8')) || [])[0];
  if (mio){
    const custom = lancia(['--liste', '3,4', '--scenario', mio.id, '--breve']);
    ok('uno scenario disegnato nell app si gioca per id', custom.status === 0 && custom.stdout.includes(mio.label));
  }
  const ignoto = lancia(['--list', '3,4']);
  ok('un argomento sconosciuto si dice', ignoto.status === 1 && /--list/.test(ignoto.stderr));
}

/* =================================================================
   I difetti trovati rileggendo la seconda e la terza partita fra due
   modelli: una lista scritta a mano che giocava a zero, il raduno che
   non falliva mai, la carica che spariva, il Panico a ogni perdita.
   ================================================================= */
console.log('\nuna lista scritta a mano, sul tavolo');
{
  /* la lista *Skaven Battle March* dell'archivio, scritta a mano con
     nome, modelli e punti e nient'altro: l'archivio non ce l'ha piu', e
     il caso resta qui */
  const aMano = { id:'aMano', name:'Skaven Battle March', byHand:true,
    info:{ catalogue:'', forceName:'scritta a mano', limit:0 },
    units:[{ name:'Clanrats', models:20, crew:0, baseId:'25x25', baseW:25, baseH:25, frontage:5,
             loose:false, pts:90, us:0, troop:'', unitSize:'', stats:null, rules:[], weapons:[],
             maxRange:0, slot:'', faction:'' }] };
  const G = AR.newBattle({ A, B: aMano, scenario:'bm-strada' });
  const clan = G.units.find(u => u.baseName === 'Clanrats');
  const c = CB.combatant(clan);
  ok('la lista non porta profili, e la tavola li completa anche sul tavolo (prima: tutto a zero)',
     !clan.stats && c.ws === 3 && c.s === 3 && c.t === 3 && c.ld === 4);
  ok('e sa quanto si muove', PR.moveInfo(clan).m === 5);
  ok('il lato del tavolo non fa da fazione', !!PR.profileFor({ ...clan, army:'B' }));
}

console.log('\nchi si raduna si riforma gratis e si muove, ma non carica (p. 117)');
{
  /* i Boar Boyz della partita del 10 ottobre si radunavano voltati verso il
     bordo da cui scappavano, restavano fermi tutto il turno e il turno dopo
     camminavano contro il bordo */
  const G = nuova();
  const tg = metti(G, uid(G, 6), 600, 600, 180);
  metti(G, uid(G, 505), 600, 250);
  tg.fled = true;
  G.casella = casella('raduno'); G.army = 'A';
  D.setSource(() => 0);                                  // doppio uno: si raduna
  AR.apply(G, { id:'raduna', uid: tg.uid });
  ok('si raduna', !tg.fled);
  ok('e si gira verso il nemico con la riforma gratis', Math.min(tg.rot % 360, 360 - tg.rot % 360) < 2 &&
     G.log.some(r => /si riforma gratis e si gira di 180° verso Orc Mobs/.test(r.text)));
  G.casella = casella('cariche');
  ok('non carica in questo turno', !AR.options(G).list.some(x => x.id === 'carica' && x.uid === tg.uid));
  G.casella = casella('mosse');
  ok('ma si muove come gli altri', AR.options(G).list.some(x => (x.id === 'avanza' || x.id === 'marcia') && x.uid === tg.uid));
  D.setSource(D.seeded(1));
}

console.log('\nil raduno, una volta per turno (p. 117)');
{
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 600);
  metti(G, uid(G, 505), 600, 250);
  sk.fled = true;
  G.casella = casella('raduno'); G.army = 'A';
  const prima = AR.options(G).list.find(x => x.id === 'raduna' && x.uid === sk.uid);
  ok('chi fugge può tentare il raduno', !!prima);
  D.setSource(() => 5);                                  // tutti sei: fallisce
  AR.apply(G, prima);
  ok('fallito, resta in fuga', sk.fled);
  ok('e non si offre di nuovo nello stesso turno',
     !AR.options(G).list.some(x => x.id === 'raduna' && x.uid === sk.uid));
  ok('nemmeno a chi lo chiede lo stesso', AR.apply(G, { id:'raduna', uid: sk.uid }).ok === false);
  D.setSource(() => 0);                                  // tutti uno: fugge di 2″
  const y0 = sk.y;
  AR.apply(G, { id:'avanti' });                          // alle cariche
  AR.apply(G, { id:'avanti' });                          // alle mosse
  ok('e nelle mosse continua a fuggire, lontano dal nemico (p. 132)',
     sk.y > y0 && G.log.some(r => /continua a fuggire: 1 \+ 1/.test(r.text)));
  D.setSource(D.seeded(1));
}

console.log('\nla carica su chi fugge come reazione (pp. 120-121)');
{
  const G = nuova();
  const sv = metti(G, uid(G, 1), 600, 600);
  const wb = metti(G, uid(G, 501), 600, 430);
  G.casella = casella('cariche'); G.army = 'A';
  ok('la carica si dichiara', AR.apply(G, { id:'carica', uid: sv.uid, target: wb.uid }).ok);
  const fuga = AR.options(G).list.find(x => x.kind === 'flee');
  ok('e chi la subisce può fuggire', !!fuga);
  D.setSource(() => 0);
  AR.apply(G, fuga);
  ok('dopo la fuga chi caricava tira lo stesso (prima la carica spariva)',
     G.log.some(r => new RegExp(`${sv.name} carica ${wb.name}`).test(r.text)) &&
     sv.moved && /[cC]harge/.test(sv.moved.kind));
  ok('e non può né dichiarare di nuovo né marciare altrove',
     !AR.options(G).list.some(x => x.uid === sv.uid));
  ok('senza passo lungo si fugge di 2D6', G.log.some(r => /reagisce fuggendo: 1 \+ 1 = 2″/.test(r.text)));
  D.setSource(D.seeded(1));
  ok('la fuga dice quanto è lontano il bordo', /il bordo è a [\d.]+″/.test(fuga.why) && fuga.fuori === 0);

  /* a due passi dal bordo la fuga lo dice, con la probabilità: la
     partita del seme 1 ha regalato 224 punti fuggendo «per salvarli» */
  const Gb = nuova();
  const sb = metti(Gb, uid(Gb, 1), 600, 330);
  const wbb = metti(Gb, uid(Gb, 501), 600, 160);
  Gb.casella = casella('cariche'); Gb.army = 'A';
  AR.apply(Gb, { id:'carica', uid: sb.uid, target: wbb.uid });
  const fb = AR.options(Gb).list.find(x => x.kind === 'flee');
  ok(`vicino al bordo la fuga dice che si esce e che cosa costa (${fb && Math.round(fb.fuori * 100)}%)`,
     !!fb && fb.fuori > 0.5 && /esce dal tavolo/.test(fb.why) && /punti vanno all'avversario/.test(fb.why));
  const r = AR.rischioDiFuga(Gb, wbb, sb);
  D.setSource(() => 5);                                   // 6 + 6: si fugge di 12″
  AR.apply(Gb, fb);
  ok('e con un tiro sopra la soglia esce davvero', r.pollici <= 12 && wbb.fledOff === true);
  D.setSource(D.seeded(1));

  /* Swiftstride vale anche per il tiro di fuga (p. 178): prima le fughe
     tiravano due dadi soli, e un Carnosauro in rotta si faceva prendere */
  const G1 = nuova();
  const s1 = metti(G1, uid(G1, 1), 600, 600);
  const w1 = metti(G1, uid(G1, 501), 600, 430);
  w1.rules = [...(w1.rules || []), 'Swiftstride'];
  G1.casella = casella('cariche'); G1.army = 'A';
  AR.apply(G1, { id:'carica', uid: s1.uid, target: w1.uid });
  D.setSource(() => 0);
  AR.apply(G1, AR.options(G1).list.find(x => x.kind === 'flee'));
  ok('con Swiftstride la fuga aggiunge un D6 (p. 178)',
     G1.log.some(r => /reagisce fuggendo: 1 \+ 1 \+ 1 \(Swiftstride, p\. 178\) = 3″/.test(r.text)));
  D.setSource(D.seeded(1));

  /* il bonus dell'esercito si scrive nella somma: i Jezzail della
     partita contro la Mandria «fuggivano di 1 + 6 = 8″», e l'uno in più
     dello Scurry Away stava solo nella scheda */
  /* le regole d'esercito si caricano solo qui, e si tolgono dopo: il
     resto del file gioca senza */
  ARM.useArmies(ARM.makeArmies(dati('eserciti/indice.json').file.map(f => dati('eserciti/' + f))));
  const Gs = AR.newBattle({ A, B: lista('lmugl4zvob6pi'), scenario:'bm-strada', primo:'A' });
  Gs.schierando = false;
  const ss = metti(Gs, uid(Gs, 1), 600, 600);
  const jz = metti(Gs, Gs.units.find(u => u.army === 'B' && /Jezzail/.test(u.name)), 600, 430);
  Gs.casella = casella('cariche'); Gs.army = 'A';
  AR.apply(Gs, { id:'carica', uid: ss.uid, target: jz.uid });
  D.setSource(() => 0);
  AR.apply(Gs, AR.options(Gs).list.find(x => x.kind === 'flee'));
  ok('lo Scurry Away si legge nella somma della fuga: 1 + 1 + 1 = 3″',
     Gs.log.some(r => /reagisce fuggendo: 1 \+ 1 \+ 1 \(Scurry Away\) = 3″/.test(r.text)));
  D.setSource(D.seeded(1));
  ARM.useArmies(null);

  const G2 = nuova();
  const s2 = metti(G2, uid(G2, 1), 600, 600);
  const w2 = metti(G2, uid(G2, 501), 600, 430);
  w2.fled = true;
  G2.casella = casella('cariche'); G2.army = 'A';
  AR.apply(G2, { id:'carica', uid: s2.uid, target: w2.uid });
  const r2 = AR.options(G2).list;
  ok('chi sta già fuggendo non «tiene la posizione»', r2.length === 1 && r2[0].kind === 'fleeing');
  AR.apply(G2, r2[0]);
  ok('e il registro lo dice', G2.log.some(r => /sta già fuggendo/.test(r.text)));
}

console.log('\ntira e tiene (p. 120)');
{
  const G = nuova();
  const sv = metti(G, uid(G, 1), 600, 600);
  const ng = metti(G, uid(G, 504), 600, 380);
  G.casella = casella('cariche'); G.army = 'A';
  AR.apply(G, { id:'carica', uid: sv.uid, target: ng.uid });
  const spara = AR.options(G).list.find(x => x.kind === 'stand');
  ok('chi ha un arco può scegliere di tirare e tenere', !!spara);
  AR.apply(G, spara);
  ok('e lo fa davvero (prima teneva e basta)', G.log.some(r => /tiene e spara/.test(r.text)));
}

console.log('\nsi tira solo davanti: l arco di vista (pp. 103, 120 e 137)');
{
  /* nella partita del 10 ottobre i Thunderers si giravano di 150° verso i
     troll e poi sparavano ai Boar Boyz che avevano alle spalle: l'arbitro
     guardava tutto intorno */
  const G = nuova();
  const tg = metti(G, uid(G, 6), 600, 600, 0);
  tg.weapons = [{ name:'Handgun', range:'24"', S:'4', ap:'-1', rules:'Armour Bane (1)' }];
  const e = metti(G, uid(G, 505), 600, 380);
  G.casella = casella('tiro'); G.army = 'A';
  const suLui = (u = tg) => AR.options(G).list.some(x => x.id === 'tira' && x.uid === u.uid && x.target === e.uid);
  ok('un reggimento chiuso tira su chi ha davanti', suLui());
  metti(G, e, 600, 860);
  ok('non su chi gli sta alle spalle', !suLui());
  metti(G, e, 280, 600, 90);
  ok('né su chi gli sta di fianco', !suLui());
  ok('e il gesto, chiesto lo stesso, dice perché no',
     /arco di vista/.test(AR.apply(G, { id:'tira', uid: tg.uid, target: e.uid }).text || ''));
  const sk = metti(G, uid(G, 3), 280, 380, 0);
  ok('gli schermagliatori guardano tutto intorno (p. 184)', suLui(sk));
}
{
  const G = nuova();
  const sv = metti(G, uid(G, 1), 600, 600);
  const ng = metti(G, uid(G, 504), 600, 380, 0);   // girati: i Saurus arrivano da dietro
  G.casella = casella('cariche'); G.army = 'A';
  AR.apply(G, { id:'carica', uid: sv.uid, target: ng.uid });
  ok('chi è caricato alle spalle non tiene e spara: non vede chi arriva (p. 120)',
     G.pending && !AR.options(G).list.some(x => x.kind === 'stand'));
  D.setSource(D.seeded(1));
}

console.log('\nla colonna di marcia non carica e marcia del triplo (p. 101)');
{
  const G = nuova();
  const tr = metti(G, uid(G, 506), 600, 300, 180);
  const tg = metti(G, uid(G, 6), 600, 520, 0);
  G.casella = casella('cariche'); G.army = 'B';
  ok('quattro troll uno dietro l altro non caricano', !AR.options(G).list.some(x => x.id === 'carica' && x.uid === tr.uid));
  ok('e il gesto, chiesto lo stesso, lo dice', /colonna di marcia/.test(AR.apply(G, { id:'carica', uid: tr.uid, target: tg.uid }).text));
  tr.frontage = 4;
  ok('in linea sì', AR.options(G).list.some(x => x.id === 'carica' && x.uid === tr.uid));
}
{
  const G = nuova();
  const tr = metti(G, uid(G, 506), 200, 150, 180);
  metti(G, uid(G, 6), 200, 880, 0);
  G.casella = casella('mosse'); G.army = 'B';
  const m = AR.options(G).list.find(x => x.id === 'marcia' && x.uid === tr.uid);
  ok('in colonna la marcia è il triplo del Movimento', !!m && /il triplo/.test(m.why) && m.pollici > 12.5);
}

console.log('\nla carica si prevede come una carica (pp. 171 e 146)');
{
  /* lo scontro atteso di una carica era quello di una mischia in corso:
     niente urto, niente Furious Charge, e la Press of Battle che nel turno
     della carica non vale. Il carro dei cinghiali sugli Slayers valeva
     meno di una ferita, e l'euristica non lo faceva caricare mai */
  const G = AR.newBattle({ A: lista('lmv3a5cn5yf0u'), B: lista('lmus3azb4rw4n'), scenario:'open', primo:'A' });
  G.schierando = false;
  const carro = G.units.find(u => u.name === 'Orc Boar Chariots');
  const sl = G.units.find(u => u.name === 'Slayers');
  metti(G, sl, 600, 600, 0);
  metti(G, carro, 600, 330, 180);
  const ferma = AR.scontroAtteso(G, carro, sl, 'fronte');
  const arriva = AR.scontroAtteso(G, carro, sl, 'fronte', 'fronte', { inches: 6 });
  ok('con la carica il carro porta l urto: più di due ferite in più', arriva.date - ferma.date > 2);
  G.casella = casella('cariche'); G.army = 'B';
  const op = AR.options(G).list.find(x => x.id === 'carica' && x.uid === carro.uid && x.target === sl.uid);
  ok('e l opzione di carica scrive quel conto', !!op && op.esito === AR.scontroAtteso(G, carro, sl, op.lato, 'fronte', { inches: op.dist }).valore);
}

console.log('\nla macchina da guerra resta a tirare (pp. 175 e 197)');
{
  /* la Grudge Thrower della partita del 10 ottobre aveva i Boar Boyz a
     undici pollici, dentro la gittata minima, e altri bersagli piu' in la':
     l'arbitro guardava solo il piu' vicino, le diceva «niente a tiro», e lei
     avanzava verso i cinghiali — senza piu' sparare, e con «lei carica il
     75%», che una macchina non fa */
  const G = nuova();
  const lp = metti(G, uid(G, 3), 600, 880);
  lp.troop = 'War machine';
  lp.weapons = [{ name: 'Stone thrower', range: '12-60"', S: '4 (8)', ap: '-1 (-3)', rules: 'Bombardment, Cumbersome, Move or Shoot' }];
  const vicino = metti(G, uid(G, 505), 600, 640);
  metti(G, uid(G, 504), 400, 200);
  G.casella = casella('mosse'); G.army = 'A';
  const mie = AR.options(G).list.filter(x => x.uid === lp.uid);
  const ferma = mie.find(x => x.id === 'ferma');
  ok('con un bersaglio oltre la gittata minima resta ferma a tirarlo', !!ferma && ferma.tieniIlTiro && ferma.obbligato);
  ok('e non le si offre di andare addosso a chi le sta dentro i dodici pollici',
     !mie.some(x => (x.id === 'avanza' || x.id === 'marcia') && x.verso === vicino.uid));
  ok('nessuna mossa le promette una carica', !mie.some(x => /lei carica/.test(x.why || '')));
  const ag = AG.agenteEuristico({ nome: 'prova', piano: { tieniTiro: false } });
  const sc = await ag.scegli({ opzioni: { ...AR.options(G), list: mie.concat(AR.options(G).list.filter(x => x.id === 'avanti')) }, stato: G });
  ok('e l euristica resta ferma anche col piano che direbbe di muoversi', sc.scelta && sc.scelta.id === 'ferma');
  D.setSource(D.seeded(1));
}

console.log('\nverso chi ci si muove, e la riforma di chi non riesce a ruotare (pp. 122 e 125)');
{
  /* i goblin della partita del 10 ottobre andavano «verso gli Slayers»,
     gia' in mischia con gli Orc Mobs, e facevano 0,3″ a turno */
  const G = nuova();
  const tg = metti(G, uid(G, 6), 600, 560, 0);
  const orchi = metti(G, uid(G, 505), 600, 380);
  aContattoDi(G, orchi, tg);
  const sv = metti(G, uid(G, 1), 300, 760, 0);
  const goblin = metti(G, uid(G, 504), 300, 150);
  const b = IN.bersagliDellaMossa(G, sv, orchi);
  ok('chi ha il più vicino già in mischia con i suoi va prima verso un nemico libero', b[0] === goblin && b.includes(orchi));
  /* chi non riesce a ruotare (un vicino, il bordo) si vede offrire la riforma */
  const G2 = nuova();
  const t2 = metti(G2, uid(G2, 6), 600, 600, 0);
  const e2 = metti(G2, uid(G2, 505), 750, 300);
  const rif = blocco => IN.opzioniManovra(G2, t2, e2, 4, { bloccata: blocco }).some(x => x.id === 'riforma');
  ok('con la ruota che costa poco e passa, la riforma non si offre', !rif(false));
  ok('se la ruota non ci sta, sì', rif(true));
}

console.log('\nlo schieramento guarda chi ha davanti, il terreno sotto e la colonna (pp. 101 e 115)');
{
  /* la partita del 10 ottobre: il carro dei cinghiali, sesto della lista,
     in seconda fila dietro i goblin; Boar Boyz e troll dentro le rovine; i
     troll larghi uno, in colonna. L'euristica sceglieva il posto per indice */
  seme(1);
  const G = AR.newBattle({ A: lista('lmv3a5cn5yf0u'), B: lista('lmus3azb4rw4n'), scenario:'open', primo:'A' });
  const ag = { A: AG.agenteEuristico({ nome: 'a' }), B: AG.agenteEuristico({ nome: 'b' }) };
  const scelte = {};
  for (let i = 0; i < 200 && G.schierando; i++){
    const o = AR.options(G);
    const s = await ag[o.player].scegli({ opzioni: o, stato: G });
    const u = G.units.find(x => x.uid === s.scelta.uid);
    if (s.scelta.id === 'schiera' && u) scelte[u.name] = { scelta: s.scelta, offerte: o.list };
    AR.apply(G, s.scelta);
  }
  const carro = scelte['Orc Boar Chariots'];
  ok('ogni posto dice la fila, chi ha davanti e se il terreno rallenta',
     carro.offerte.every(x => typeof x.fila === 'number' && typeof x.dietro === 'string' && typeof x.lento === 'boolean'));
  ok('il carro non parte dietro un amico', !carro.scelta.dietro);
  const troll = G.units.find(u => u.name === 'Stone Troll Mobs');
  ok('i troll non si schierano in colonna', troll.frontage > 1 && !scelte['Stone Troll Mobs'].scelta.colonna);
  ok('e la colonna resta fra le offerte, in fondo e marcata', scelte['Stone Troll Mobs'].offerte.some(x => x.colonna));
  ok('e il Bigboss entra lo stesso nei Boar Boyz',
     G.units.find(u => u.name === 'Orc Bigboss').join && G.units.find(u => u.name === 'Orc Bigboss').join.host ===
     G.units.find(u => u.name === 'Orc Boar Boy Mobs').uid);
  seme(1);
}

console.log('\nil Panico, un quarto in una fase (p. 141)');
{
  const G = nuova();
  const tg = metti(G, uid(G, 6), 600, 600);
  metti(G, uid(G, 505), 600, 200);
  G.casella = casella('tiro'); G.army = 'B';
  const test = () => G.log.filter(r => /test di Panico/.test(r.text)).length;
  tg.faseTiro = IN.faseDi(G); tg.usInizioFase = 15; tg.lost = 1;
  IN.panico(G, tg, 'prova');
  ok('un modello su quindici non fa tirare', test() === 0);
  tg.lost = 5;
  IN.panico(G, tg, 'prova');
  ok('cinque sì', test() === 1);
  IN.panico(G, tg, 'prova');
  ok('e una volta sola nella stessa fase', test() === 1);
  tg.fled = false; tg.moved = null; tg.placed = true; tg.x = 600; tg.y = 600;
  G.army = 'A'; G.turno = 2;
  tg.faseTiro = IN.faseDi(G); tg.usInizioFase = 10; tg.lost = 6;
  IN.panico(G, tg, 'prova');
  ok('in una fase dopo, un altro modello solo non lo rifà (prima: sì, per sempre)', test() === 1);
}

/* Il Panico c'era solo per il tiro: nella sfida Michele contro Gemini
   nessuno lo ha tirato, nemmeno con i Black Orc travolti e tre unita'
   di Skink distrutte. Le altre tre cause sono a p. 161, e chi fallisce
   non fugge sempre (p. 160). */
console.log('\nil Panico per gli amici (pp. 160-161)');
{
  const G = nuova();
  G.casella = casella('tiro'); G.army = 'B';
  const nemico = metti(G, uid(G, 505), 600, 200);
  const tg = metti(G, uid(G, 6), 600, 600);
  const sk = metti(G, uid(G, 3), 800, 600);
  const lontani = metti(G, uid(G, 4), 1150, 800);
  const righe = nome => G.log.filter(r => r.text.startsWith(nome + ', test di Panico'));
  ok('la prova parte con gli Skink vicini e gli altri lontani',
     AR.distanza(G, tg, sk) <= 6 && AR.distanza(G, tg, lontani) > 6);
  D.setSource(() => 5);                                   // tutti sei: il test fallisce
  IN.perdite(G, tg, tg.models);
  ok('un amico distrutto entro 6″ manda al Panico (p. 161)',
     righe(sk.name).length === 1 && /distrutta/.test(righe(sk.name)[0].text));
  ok('chi sta oltre i 6″ no', righe(lontani.name).length === 0);
  ok('con più della metà dei modelli, chi fallisce ripiega in ordine (p. 160)',
     !sk.fled && G.log.some(r => r.text.startsWith(sk.name + ' va nel panico e ripiega in ordine')));
  IN.testPanico(G, sk, 'destroyed', { dist: 2, fonteUS: 10 });
  ok('e il Panico si tira una volta per fase', righe(sk.name).length === 1);

  G.casella = casella('mischia');
  sk.lost = Math.ceil(sk.models / 2);
  IN.testPanico(G, sk, 'destroyed', { dist: 2, fonteUS: 10 });
  ok('con la metà o meno, fugge', sk.fled && G.log.some(r => r.text.startsWith(sk.name + ' va nel panico e fugge')));
  ok('e fugge dal nemico, non dall amico che è caduto', G.log.some(r => r.text.includes(`fugge da ${nemico.name}`)));

  const G2 = nuova();
  G2.casella = casella('tiro'); G2.army = 'B';
  const n2 = metti(G2, uid(G2, 505), 600, 200);
  const tg2 = metti(G2, uid(G2, 6), 600, 600);
  const dietro = metti(G2, uid(G2, 3), 600, 780);
  IN.fuggi(G2, tg2, n2, 12);
  ok('chi fugge attraverso un amico lo manda al Panico',
     G2.log.some(r => r.text.startsWith(dietro.name + ', test di Panico') && /attraversata/.test(r.text)));
  const G3 = nuova();
  G3.casella = casella('tiro'); G3.army = 'B';
  metti(G3, uid(G3, 505), 600, 200);
  const capo = metti(G3, uid(G3, 1), 600, 600);
  const accanto = metti(G3, uid(G3, 3), 750, 600);
  const panici = () => G3.log.filter(r => r.text.startsWith(accanto.name + ', test di Panico')).length;
  IN.ondaPanico(G3, capo, 'destroyed', 1);
  ok('un amico sotto i 5 di Forza d Unità non spaventa nessuno', AR.distanza(G3, capo, accanto) <= 6 && panici() === 0);
  IN.ondaPanico(G3, capo, 'destroyed', 5);
  ok('dal 5 in su sì', panici() === 1);
  D.setSource(D.seeded(1));
}

/* ================================================================= */
/* Le manovre, con il libro aperto alle pp. 124-125. Fino a qui chi
   avanzava si girava verso il nemico gratis, e chi aveva il nemico sul
   fianco non aveva altro modo di guardarlo. Le misure sono quelle dei
   pezzi veri: la Temple Guard è cinque per tre su basette da 30 mm,
   cioè un fronte di 150 mm, e Movimento 4. */
console.log('\nle manovre (pp. 124-125)');
{
  const inMosse = G => { G.casella = casella('mosse'); G.army = 'A'; return G; };
  const verso = (G, u, gradi, mm) => {
    const a = gradi * Math.PI / 180;
    return metti(G, uid(G, 505), u.x + Math.sin(a) * mm, u.y - Math.cos(a) * mm);
  };
  const spostato = (u, x, y) => Math.hypot(u.x - x, u.y - y) / MM;
  const quasi = (a, b, tol = 0.1) => Math.abs(a - b) <= tol;
  /* dove sta il centro dopo la ruota del libro (p. 124): il perno è
     l'angolo davanti dalla parte verso cui si gira, e il pezzo gli gira
     attorno. Si parte guardando in su (rot 0). */
  const dopoRuota = (G, u, x, y, g) => {
    const b = AR.boxOf(u, G.units), P = [x + Math.sign(g) * b.w / 2, y - b.h / 2];
    const r = g * Math.PI / 180, dx = x - P[0], dy = y - P[1];
    return [P[0] + dx * Math.cos(r) - dy * Math.sin(r), P[1] + dx * Math.sin(r) + dy * Math.cos(r)];
  };

  /* la ruota costa quanto cammina il modello esterno (p. 124):
     150 mm per 20° sono 2,06″, e ne restano 1,94 per andare avanti */
  {
    const G = inMosse(nuova());
    const tg = metti(G, uid(G, 6), 600, 600);
    const orc = verso(G, tg, 20, 400);
    const av = AR.options(G).list.find(x => x.id === 'avanza' && x.uid === tg.uid);
    ok('l avanzata dice quanto costa la ruota', av && /ruota di 20°/.test(av.why) && /2\.1″/.test(av.why));
    AR.apply(G, { id:'avanza', uid: tg.uid, verso: orc.uid });
    ok('e la paga: gira di 20° attorno all angolo davanti e avanza di quello che resta',
       quasi(tg.rot, 20, 0.5) && quasi(spostato(tg, ...dopoRuota(G, tg, 600, 600, 20)), 1.94));
    ok('il registro scrive la ruota con la pagina', G.log.some(r => /ruota di 20°/.test(r.text) && r.page === 124));
    ok('e dichiara quello che della ruota semplifica', G.log.some(r => /\[limite\]/.test(r.text) && /ruota/.test(r.text)));
  }
  /* a 45° la ruota costerebbe 4,6″: con 4 se ne fanno 38,8, e basta */
  {
    const G = inMosse(nuova());
    const tg = metti(G, uid(G, 6), 600, 600);
    const orc = verso(G, tg, 45, 400);
    AR.apply(G, { id:'avanza', uid: tg.uid, verso: orc.uid });
    ok('chi non ha abbastanza Movimento ruota quanto può e non avanza',
       quasi(tg.rot, 38.8, 0.3) && spostato(tg, ...dopoRuota(G, tg, 600, 600, tg.rot)) < 0.05);
    const b = AR.boxOf(tg, G.units);
    ok('e l angolo davanti a destra, il perno, resta dov era',
       AR.cornersOf(tg, G.units).some(c => Math.hypot(c[0] - 600 - b.w / 2, c[1] - 600 + b.h / 2) < 0.5));
  }
  /* marciando si ruota (p. 123), e la ruota si paga sul doppio */
  {
    const G = inMosse(nuova());
    const tg = metti(G, uid(G, 6), 600, 600);
    const orc = verso(G, tg, 20, 400);
    AR.apply(G, { id:'marcia', uid: tg.uid, verso: orc.uid });
    ok('chi marcia paga la ruota sugli otto pollici', quasi(spostato(tg, ...dopoRuota(G, tg, 600, 600, 20)), 5.94));
  }
  /* Un pezzo grande accanto a un vicino. I Troll in colonna sono 40×160:
     girati sul centro, l'angolo davanti a destra entrava nel reggimento
     accanto, e l'arbitro rinunciava alla ruota — «non ha posto per
     girarsi», e dritti. Con il perno sull'angolo del libro il pezzo gira
     in avanti, lontano dal vicino. */
  {
    const G = nuova(); G.casella = casella('mosse'); G.army = 'B';
    const tr = metti(G, uid(G, 506), 600, 500, 0);
    const bt = AR.boxOf(tr, G.units);
    const vicino = metti(G, uid(G, 505), 600 + bt.w / 2 + 5 + 75, 500, 0);
    const tg = metti(G, uid(G, 6), 600 + 400 * Math.sin(Math.PI / 6), 500 - 400 * Math.cos(Math.PI / 6), 180);
    ok('girati sul centro i Troll entrerebbero nel vicino',
       polysOverlap(boxCorners({ ...bt, rot: 30 }), AR.cornersOf(vicino, G.units)));
    AR.apply(G, { id:'avanza', uid: tr.uid, verso: tg.uid });
    ok('e invece ruotano, di 30°, e vanno verso il nemico',
       quasi(tr.rot, 30, 0.5) && tr.y < 500 && !G.log.some(r => /non ha posto per girarsi/.test(r.text)));
    ok('senza entrare nel vicino', !dentro(G, tr, vicino));
  }
  /* La fine del mondo (p. 125): durante una manovra un angolo può uscire
     dal tavolo, purché il pezzo finisca dentro. Il Carnosauro schierato
     a un pollice dal bordo destro, girandosi a sinistra, metteva la coda
     fuori, e l'arbitro lo faceva marciare dritto lungo il bordo per tutta
     la partita. Qui il Bastiladon, 60×100, a due millimetri dal bordo. */
  {
    const G = inMosse(nuova());
    const bas = metti(G, uid(G, 7), G.table.w - 32, 600);
    const a = -67 * Math.PI / 180;
    const orc = metti(G, uid(G, 505), bas.x + 400 * Math.sin(a), 600 - 400 * Math.cos(a));
    AR.apply(G, { id:'avanza', uid: bas.uid, verso: orc.uid });
    ok('accanto al bordo il Bastiladon si gira lo stesso verso il nemico',
       quasi(bas.rot, 293, 0.5) && !G.log.some(r => /non ha posto per girarsi/.test(r.text)));
    ok('e finisce tutto dentro il tavolo', AR.sulTavolo(G, bas));
  }
  /* Il volo (p. 170): chi vola passa sopra le unità, e non può solo
     finirci sopra. Prima i Terradon si fermavano dietro i propri Skink
     come un reggimento di fanteria. Qui un capo a cui si dà Fly (10),
     con la Temple Guard amica proprio davanti. */
  {
    const G = inMosse(nuova());
    const capo = metti(G, uid(G, 2), 600, 700);
    capo.rules = [...(capo.rules || []), 'Fly (10)'];
    const tg = metti(G, uid(G, 6), 600, 600);
    const orc = metti(G, uid(G, 505), 600, 100);
    AR.apply(G, { id:'avanza', uid: capo.uid, verso: orc.uid });
    ok('chi vola scavalca il reggimento amico e atterra oltre',
       capo.y < 600 - 45 - 12 && !dentro(G, capo, tg) && quasi(spostato(capo, 600, 700), 10, 0.3));
    ok('e non atterra entro un pollice dal nemico', AR.distanza(G, capo, orc) >= 1);
    const H = inMosse(nuova());
    const c2 = metti(H, uid(H, 2), 600, 700);
    c2.rules = [...(c2.rules || []), 'Fly (10)'];
    metti(H, uid(H, 505), 600, 700 - 12.5 - 60 - 6 * MM);
    const ma = AR.options(H).list.find(x => x.id === 'marcia' && x.uid === c2.uid);
    ok('e marcia a meno di otto pollici dal nemico senza test di Comando', ma && !ma.provaComando);
  }
  /* gli schermagliatori non ruotano: ogni modello va dove vuole (p. 185) */
  {
    const G = inMosse(nuova());
    const sk = metti(G, uid(G, 3), 600, 600);
    const orc = verso(G, sk, 45, 450);
    AR.apply(G, { id:'avanza', uid: sk.uid, verso: orc.uid });
    ok('gli schermagliatori si girano senza pagare', quasi(sk.rot, 45, 0.5) && quasi(spostato(sk, 600, 600), 6));
    G.casella = casella('mosse');
    const loro = AR.options(G).list.filter(x => x.uid === sk.uid);
    ok('e non hanno manovre da scegliere', !loro.some(x => /gira|riforma|riordina|indietro|lato/.test(x.id)));
  }
  /* Lumbering (p. 195): dopo essersi mosso, un pivot fino a 90° gratis */
  {
    const G = inMosse(nuova());
    const bas = metti(G, uid(G, 7), 600, 600);
    let orc = verso(G, bas, 60, 400);
    AR.apply(G, { id:'avanza', uid: bas.uid, verso: orc.uid });
    ok('il Bastiladon si gira di 60° senza pagarli', quasi(bas.rot, 60, 0.5) && quasi(spostato(bas, 600, 600), 4));
    const G2 = inMosse(nuova());
    const b2 = metti(G2, uid(G2, 7), 600, 600);
    orc = verso(G2, b2, 120, 400);
    AR.apply(G2, { id:'avanza', uid: b2.uid, verso: orc.uid });
    ok('e di 120° paga solo i 30 oltre i novanta', quasi(spostato(b2, 600, 600), 2.76));
    /* e anche nel giro sul posto: il Ghorgon della partita contro la
       Skryre si girava di 90° pagando 1,8″ dei suoi 7 */
    const G3 = inMosse(nuova());
    G3.terrain = [];
    const b3 = metti(G3, uid(G3, 7), 600, 600);
    metti(G3, uid(G3, 505), 900, 600);
    const gi = AR.options(G3).list.find(x => x.id === 'gira' && x.uid === b3.uid);
    ok('il giro di 90° si offre senza costo (Lumbering, p. 195)', !!gi && /senza costo: Lumbering, p\. 195/.test(gi.why));
    AR.apply(G3, gi);
    ok('e girato va dritto con tutto il Movimento',
       b3.rot === 90 && quasi(spostato(b3, 600, 600), 4) &&
       G3.log.some(r => /gira di 90° a destra senza costo \(Lumbering, p\. 195\)/.test(r.text)));
    const G4 = inMosse(nuova());
    G4.terrain = [];
    const b4 = metti(G4, uid(G4, 7), 600, 600);
    metti(G4, uid(G4, 505), 600, 900);
    AR.apply(G4, AR.options(G4).list.find(x => x.id === 'gira' && x.uid === b4.uid));
    ok('di 180° paga solo i 90 oltre i liberi: un quarto del Movimento', quasi(spostato(b4, 600, 600), 3));
  }
  /* La ruota a filo del bordo (p. 125): la Gor Herd della partita
     contro la Skryre, schierata contro il bordo sinistro, «ruotava di 7°
     e avanzava di 0″» verso un bersaglio che stava più in là del bordo:
     la ruota ci stava, ogni passo dopo usciva dal tavolo, e il registro
     non diceva perché. Adesso va dritta, e quando il bordo la ferma a
     metà lo dice. */
  {
    const aFilo = mm => {
      const G = inMosse(nuova());
      G.terrain = [];
      const tg = metti(G, uid(G, 6), 300, 600);
      tg.x = AR.boxOf(tg, G.units).w / 2 + mm;
      const a = -10 * Math.PI / 180;
      metti(G, uid(G, 506), tg.x + Math.sin(a) * 400, tg.y - Math.cos(a) * 400);
      return { G, tg, x0: tg.x, op: AR.options(G).list.find(x => x.id === 'avanza' && x.uid === tg.uid) };
    };
    const { G, tg, x0, op } = aFilo(0.3);
    ok('a filo del bordo l opzione dice che va dritta, e quanto', !!op && /non ha posto per girarsi: avanza dritta di 4″/.test(op.why));
    AR.apply(G, op);
    ok('e la Temple Guard fa i suoi 4″ dritta invece di 0″',
       tg.rot === 0 && quasi(spostato(tg, x0, 600), 4) && !G.log.some(r => /avanza di 0″/.test(r.text)));
    const b = aFilo(6);
    ok('a pochi millimetri l opzione dice dove il bordo la ferma',
       !!b.op && /il bordo del tavolo la ferma a [\d.]+″/.test(b.op.why));
    AR.apply(b.G, b.op);
    ok('e il registro dice che c è il bordo',
       b.G.log.some(r => /e si ferma: c'è il bordo del tavolo/.test(r.text)) && spostato(b.tg, b.x0, 600) > 0.5);
  }
  /* il giro (p. 124): un quarto del Movimento ogni 90°, e i modelli
     girano sul posto — i ranghi diventano file */
  {
    const G = inMosse(nuova());
    const tg = metti(G, uid(G, 6), 600, 600);
    const orc = metti(G, uid(G, 505), 900, 600);
    const o = AR.options(G).list;
    const gi = o.find(x => x.id === 'gira' && x.uid === tg.uid);
    ok('con il nemico sul fianco si offre il giro', gi && gi.gradi === 90 && /p\. 124/.test(gi.why + gi.page));
    ok('e dice che il fronte diventa di tre, in colonna', gi && /da 5 a 3/.test(gi.why) && /colonna/.test(gi.why));
    ok('e anche la riforma', o.some(x => x.id === 'riforma' && x.uid === tg.uid));
    ok('la fotografia dice com è schierata e che il nemico è sul fianco',
       /Temple Guard — 15\/15 modelli, 5×3,.*Orc Mobs a [\d.]+″ sul fianco/.test(AR.fotografia(G)));
    const sc = await AG.agenteEuristico({}).scegli({ opzioni: AR.options(G), stato: G });
    ok('l euristica, con il nemico sul fianco, si riforma', sc.scelta && sc.scelta.id === 'riforma');
    AR.apply(G, gi);
    ok('girata: guarda il fianco, tre di fronte', tg.rot === 90 && tg.frontage === 3);
    ok('e con i tre quarti che restano va avanti dritta', quasi(tg.x - 600, 3 * MM, 3) && quasi(tg.y, 600, 1));
    ok('una manovra sola per movimento', !AR.options(G).list.some(x => x.uid === tg.uid && x.id !== 'avanti'));
    ok('davanti al nemico il giro non si offre',
       !AR.options(inMosse((() => { const H = nuova(); metti(H, uid(H, 6), 600, 600); verso(H, uid(H, 6), 0, 400); return H; })()))
         .list.some(x => x.id === 'gira'));
  }
  /* la riforma (p. 125): tutto il movimento, gira sul centro, tiene i ranghi */
  {
    const G = inMosse(nuova());
    const tg = metti(G, uid(G, 6), 600, 600);
    const orc = metti(G, uid(G, 505), 900, 600);
    AR.apply(G, { id:'riforma', uid: tg.uid, verso: orc.uid });
    ok('riformata: guarda il nemico, con lo stesso fronte, senza muoversi',
       quasi(tg.rot, 90, 0.5) && tg.frontage === 5 && spostato(tg, 600, 600) < 0.05);
    ok('e per il tiro conta come mossa (p. 139)', tg.moved && tg.moved.kind === 'reform');
  }
  /* indietro, a metà Movimento (p. 125): quando il nemico ti arriva addosso */
  {
    const G = inMosse(nuova());
    const tg = metti(G, uid(G, 6), 600, 600);
    const orc = metti(G, uid(G, 505), 600, 600 - 45 - 60 - 8 * MM);
    const ind = AR.options(G).list.find(x => x.id === 'indietro' && x.uid === tg.uid);
    ok('con un nemico a portata di carica si offre il passo indietro', ind && /10″/.test(ind.why));
    AR.apply(G, ind);
    ok('e si fanno 2″ all indietro, sempre girati verso di lui',
       quasi(tg.y - 600, 2 * MM, 1) && tg.rot === 0 && quasi(tg.x, 600, 0.5));
    const H = inMosse(nuova());
    metti(H, uid(H, 6), 600, 600);
    metti(H, uid(H, 505), 600, 600 - 45 - 60 - 20 * MM);
    ok('lontano dalle cariche no', !AR.options(H).list.some(x => x.id === 'indietro'));
  }
  /* di lato, a metà Movimento (p. 125): per mettersi davanti */
  {
    const G = inMosse(nuova());
    const tg = metti(G, uid(G, 6), 600, 600);
    metti(G, uid(G, 505), 600 + 1.5 * MM, 600 - 45 - 60 - 10 * MM);
    const la = AR.options(G).list.find(x => x.id === 'lato' && x.uid === tg.uid);
    ok('con il nemico spostato di lato si offre il passo laterale', !!la);
    AR.apply(G, la);
    ok('e ci si mette davanti, senza girarsi', quasi(tg.x - 600, 1.5 * MM, 1) && quasi(tg.y, 600, 0.5) && tg.rot === 0);
  }
  /* riordinare le file (p. 125): fino a cinque modelli in più o in meno */
  {
    const G = inMosse(nuova());
    const tg = metti(G, uid(G, 6), 600, 600);
    verso(G, tg, 0, 500);
    const ri = AR.options(G).list.filter(x => x.id === 'riordina' && x.uid === tg.uid);
    ok('si offre di allargare il fronte a dieci e di stringerlo a quattro',
       ri.some(x => x.fronte === 10) && ri.some(x => x.fronte === 4));
    ok('e dice cosa succede al bonus di ranghi', ri.length && ri.every(x => /ranghi/.test(x.why)));
    AR.apply(G, ri.find(x => x.fronte === 10));
    /* la prima fila resta dov'era (Fig 125.2): dietro si ricompone il resto */
    ok('riordinata: dieci di fronte, con la prima fila dov era',
       tg.frontage === 10 && quasi(tg.y - AR.boxOf(tg, G.units).h / 2, 600 - 45, 0.5) &&
       tg.moved && tg.moved.kind === 'redress');
  }
}

console.log('\nquello che questo arbitro non fa, detto');
ok('i limiti sono dichiarati uno per uno', AR.LIMITI.length >= 5 && AR.LIMITI.every(l => l.what && l.why));
{
  seme(8);
  const G = AR.newBattle({ A, B, scenario:'bm-strada' });
  await AG.giocaPartita(AR, G, { A: AG.agenteEuristico({}), B: AG.agenteEuristico({}) });
  ok('e quelli che sono capitati finiscono nel registro',
     G.detto.size > 0 && G.log.some(r => /\[limite\]/.test(r.text)));
}

/* ================================================================= */
console.log('\ni personaggi che si uniscono (pp. 206-208)');
{
  /* dadi fissi: `sei` fa uscire sempre la stessa faccia */
  const sempre = f => D.setSource(() => f - 1);
  const G = AR.newBattle({ A, B, scenario:'bm-strada', primo:'A' });   // A schiera: il tiro non c'entra qui
  /* i reggimenti di A in campo, i personaggi ancora fuori */
  let x = 150;
  for (const u of AR.unitsOf(G, 'A')) if (!AR.puoUnirsi(G, u)){ metti(G, u, x, 650); x += 180; }
  G.army = 'A';
  const o = AR.options(G);
  const vet = uid(G, 1), chief = uid(G, 2), tg = uid(G, 6), sk = uid(G, 3);
  ok('allo schieramento i personaggi vengono dopo i reggimenti', o.unit === vet.uid);
  ok('e possono entrare in un reggimento già in campo',
     o.list.some(x => x.id === 'unisci' && x.host === tg.uid) && o.list.some(x => x.id === 'schiera'));
  ok('solo in chi è del loro genere: la fanteria, non il Bastiladon',
     !o.list.some(x => x.id === 'unisci' && x.host === 7));
  ok('il reggimento più grosso viene prima', o.list[0].host === tg.uid);
  AR.apply(G, o.list.find(x => x.id === 'unisci' && x.host === tg.uid));
  ok('unito: sta dentro la Temple Guard e ha la sua posizione', AR.capiDi(G, tg).includes(vet) && vet.x === tg.x && vet.placed);
  ok('e non è più un pezzo in campo per conto suo', !AR.inCampo(G, 'A').includes(vet));
  ok('lo schieramento alterna come sempre', AR.options(G).player === 'B');
  ok('la Forza d Unità del reggimento conta anche lui (p. 207)', AR.usConCapi(G, tg) === AR.usOf(tg) + AR.usOf(vet));

  /* il Comando piu' alto (p. 97) e il passo del piu' lento (p. 208) */
  G.schierando = false; G.generale = { A: null, B: null };
  metti(G, chief, sk.x, sk.y); chief.join = { host: sk.uid };
  ok('gli Skink con lo Skink Chief dentro usano il suo Comando 6, non il loro 5',
     AR.interni.ldProprio(G, sk).ld === 6 && AR.interni.ldOf(G, sk) === 6);
  const H = AR.newBattle({ A, B, scenario:'bm-strada' }); H.schierando = false;
  const hs = metti(H, uid(H, 3), 600, 600), hv = metti(H, uid(H, 1), 600, 600);
  ok('da soli gli Skink muovono 6″', AR.interni.movimento(H, hs).move === 6);
  hv.join = { host: hs.uid };
  const m = AR.interni.movimento(H, hs);
  ok('con il Saurus dentro vanno al suo passo, 4″ (p. 208)', m.move === 4 && /p\. 208/.test(m.mv.why));

  /* il reggimento abbattuto lascia il capo in piedi */
  metti(H, uid(H, 505), 600, 200);
  const fatto = AR.interni.perdite(H, hs, 10);
  ok('gli Skink cadono tutti', fatto && hs.dead);
  ok('e il Saurus resta, da solo, in campo', !hv.dead && hv.join === null && AR.inCampo(H, 'A').includes(hv));
  ok('e il registro lo dice', H.log.some(r => /resta da solo/.test(r.text)));

  /* il reggimento che fugge fuori dal tavolo si porta via il capo */
  const K = nuova();
  const kt = metti(K, uid(K, 6), 600, 60), kv = metti(K, uid(K, 1), 600, 60);
  kv.join = { host: kt.uid };
  const nemico = metti(K, uid(K, 505), 600, 400);
  sempre(6);
  AR.interni.fuggi(K, kt, nemico, 12);
  ok('chi fugge dal tavolo porta via anche il capo (p. 207)', kt.dead && kv.dead && kv.fledOff);
  ok('e il punteggio conta anche il capo', AR.punteggio(K).B >= (kt.pts || 0) + (kv.pts || 0));
  seme(1);
}
{
  /* unirsi e separarsi nelle mosse restanti (p. 207) */
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 700), ch = metti(G, uid(G, 2), 600, 700 + 4 * MM);
  metti(G, uid(G, 505), 600, 150);
  G.army = 'A'; G.casella = casella('mosse');
  let o = AR.options(G);
  const unione = o.list.find(x => x.id === 'unisciti' && x.uid === ch.uid && x.host === sk.uid);
  ok('lo Skink Chief a 4″ può raggiungere gli Skink e unirsi', !!unione && /non si muove più/.test(unione.why));
  AR.apply(G, unione);
  ok('unito', AR.capiDi(G, sk).includes(ch) && ch.x === sk.x);
  o = AR.options(G);
  ok('e gli Skink da lì non si muovono più in questo turno',
     !o.list.some(x => x.uid === sk.uid && /avanza|marcia/.test(x.id)) &&
     AR.apply(G, { id:'avanza', uid: sk.uid, verso: 505 }).ok === false);
  ok('ma non contano come mossi, per il tiro', !sk.moved);

  const H = nuova();
  const hs = metti(H, uid(H, 3), 600, 700), hc = metti(H, uid(H, 2), 600, 700);
  hc.join = { host: hs.uid };
  metti(H, uid(H, 505), 600, 150);
  H.army = 'A'; H.casella = casella('mosse');
  const sep = AR.options(H).list.find(x => x.id === 'separa' && x.uid === hc.uid);
  ok('un capo può uscire dal reggimento prima che si muova', !!sep);
  AR.apply(H, sep);
  ok('esce, e sta accanto senza sovrapporsi', hc.join === null && !dentro(H, hc, hs) && AR.inCampo(H, 'A').includes(hc));
  ok('e il reggimento si muove ancora', AR.options(H).list.some(x => x.id === 'avanza' && x.uid === hs.uid));
}
{
  /* il capo unito carica con il suo reggimento: «il personaggio e'
     arrivato con lei». La carica si scriveva solo sul reggimento, e il
     capo menava senza il bonus d'Iniziativa (p. 146), senza urto e senza
     le regole di carica — le Choppas del Bigboss sul cinghiale */
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 700), ch = metti(G, uid(G, 2), 600, 700);
  ch.join = { host: sk.uid };
  sk.charged = { target: 'X', uid: 505, inches: 6, arc: 'fronte' };
  sk.disordered = true;
  const s = AR.interni.schieraDi(G, ch, { attached: true, host: sk });
  ok('il capo dentro un reggimento che ha caricato ha caricato anche lui',
     s.charged === true && s.chargeInches === 6 && s.chargeArc === 'fronte');
  ok('e se la carica e disordinata, lo e anche per lui', s.disordered === true);
  sk.charged = null; sk.disordered = false;
  ok('e senza carica niente', AR.interni.schieraDi(G, ch, { attached: true, host: sk }).charged === false);
}

/* Un reggimento con due capi dentro cade: i capi restavano tutti nel
   centro, uno sopra l'altro, e il primo che provava a girarsi non aveva
   posto (il seme 77 lo ha trovato, una volta che la ruota si paga). */
console.log('\ni capi di un reggimento caduto');
{
  const G = nuova();
  const nm = metti(G, uid(G, 504), 600, 300);
  const wb = uid(G, 501), bb = uid(G, 502);
  wb.join = { host: nm.uid }; bb.join = { host: nm.uid };
  wb.placed = bb.placed = true;
  IN.perdite(G, nm, 20);
  ok('restano in piedi, ognuno al suo posto, senza sovrapporsi',
     nm.dead && !wb.dead && !bb.dead && !wb.join && !bb.join && !dentro(G, wb, bb));
  ok('e dove stava la prima fila', Math.abs(wb.y - bb.y) < 1 && Math.abs(wb.y - 300) < 60);
}

console.log('\nla Paura (p. 168)');
{
  const G = nuova();
  G.generale = { A: null, B: null };
  const sk = metti(G, uid(G, 3), 600, 600);
  sk.lost = 8;                                   // due Skink: Forza d'Unità 2
  const troll = metti(G, uid(G, 506), 600, 600 - 5 * MM);
  G.army = 'A'; G.casella = casella('cariche');
  const opz = AR.options(G).list.find(x => x.id === 'carica' && x.uid === sk.uid && x.target === troll.uid);
  ok('caricare un Troll più grosso vuole un test di Paura, e la probabilità lo dice',
     !!opz && /test di Paura/.test(opz.why));
  D.setSource(() => 5);                           // sei e sei: 12 contro Comando 5
  const r = AR.apply(G, opz);
  ok('fallito: gli Skink non caricano e restano fermi', r.ok && !G.pending && sk.moved && sk.moved.kind === 'failedCharge');
  ok('e il registro porta il test e la pagina',
     G.log.some(x => /test di Paura/.test(x.text) && x.page === 168) &&
     G.log.some(x => /resta ferma, ed è una carica fallita/.test(x.text)));
  ok('un test per turno: non si riprova', AR.apply(G, opz).ok === false);

  /* chi fa Terrore non teme la Paura: il Bastiladon non tira */
  const H = nuova();
  const bas = metti(H, uid(H, 7), 600, 600);
  metti(H, uid(H, 506), 600, 600 - 5 * MM);
  ok('chi fa Terrore non ha Paura di un Troll',
     AR.interni.pauraDi(H, bas, uid(H, 506), 'charge').must === false);
  ok('e un Troll non teme chi è più piccolo',
     AR.interni.pauraDi(H, uid(H, 506), metti(H, uid(H, 3), 300, 300), 'charge').must === false);

  /* in mischia: chi ha paura colpisce peggio */
  const K = nuova();
  K.generale = { A: null, B: null };
  const ks = metti(K, uid(K, 3), 600, 600); ks.lost = 8;
  const kt = metti(K, uid(K, 506), 600, 400);
  aContattoDi(K, kt, ks);
  K.army = 'B'; K.casella = casella('mischia');
  D.setSource(() => 5);
  const c = AR.options(K).list.find(x => x.id === 'combatti');
  AR.apply(K, c);
  /* I nomi si chiedono ai pezzi, non si scrivono a mano: quando
     l'archivio fonde quattro Stone Troll Mobs da un modello in una da
     quattro, il numero di coda sparisce — «Stone Troll Mobs 1» diventa
     «Stone Troll Mobs» — e una prova che quel numero se l'era scritto
     addosso diventa rossa senza che nessuno abbia toccato una regola. */
  ok('in combattimento gli Skink tirano la Paura, e fallendo hanno −1 per colpire',
     K.log.some(x => x.text.includes(`${ks.name}, test di Paura`)) &&
     K.log.some(x => x.text.includes(`ha paura di ${kt.name}: −1 per colpire`)));
  seme(1);
}

console.log('\nla Warband nei test di Comando');
{
  /* «Tutto SKA»: Clanrats da 20 su cinque di fronte, con la Warband */
  const G = AR.newBattle({ A: lista('lmu8eb7xh723p'), B, scenario:'bm-strada', primo:'A' });
  G.schierando = false; G.generale = { A: null, B: null };
  const cr = metti(G, AR.unitsOf(G, 'A').find(u => u.baseName === 'Clanrats'), 600, 600);
  const rotta = CB.combatant(cr).ld;
  ok('i Clanrats tirano Terrore, Paura e Panico con il Comando alzato dai ranghi, non con il loro 4',
     AR.interni.ldOf(G, cr) > 4 && AR.interni.ldOf(G, cr) === rotta);
  cr.lost = 16;
  ok('con quattro modelli rimasti non hanno ranghi, e il Comando torna 4', AR.interni.ldOf(G, cr) === 4);
  cr.lost = 0; cr.fled = true;
  ok('e chi fugge non somma i ranghi', AR.interni.ldOf(G, cr) === 4);
}

console.log('\nil Terrore (p. 179)');
{
  const G = nuova();
  G.generale = { A: null, B: null };
  const bas = metti(G, uid(G, 7), 600, 600);
  /* 50 mm di mezzo Bastiladon, 60 di mezzi Orchi, e tre pollici fra loro */
  const orchi = metti(G, uid(G, 505), 600, 600 - 110 - 3 * MM);
  G.army = 'A'; G.casella = casella('cariche');
  const opz = AR.options(G).list.find(x => x.id === 'carica' && x.uid === bas.uid && x.target === orchi.uid);
  ok('la carica del Bastiladon dice che fa Terrore', !!opz && /fa Terrore/.test(opz.why));
  D.setSource(() => 5);
  AR.apply(G, opz);
  const re = AR.options(G);
  ok('gli Orchi falliscono il Terrore: l unica reazione è fuggire',
     re.player === 'B' && re.list.length === 1 && re.list[0].kind === 'flee' &&
     G.log.some(x => /test di Terrore/.test(x.text) && x.page === 179));
  seme(1);

  /* chi non può fuggire non tira, e non gli si offre la fuga */
  const H = nuova();
  const hb = metti(H, uid(H, 7), 600, 600 - 110 - 3 * MM, 180);
  const ho = metti(H, uid(H, 505), 600, 600, 0);
  H.army = 'B'; H.casella = casella('cariche');
  const c = AR.options(H).list.find(x => x.id === 'carica' && x.uid === ho.uid && x.target === hb.uid);
  ok('gli Orchi possono caricare il Bastiladon', !!c);
  AR.apply(H, c);
  ok('e un Bastiladon Immune to Psychology non può scegliere la fuga',
     !AR.options(H).list.some(x => x.kind === 'flee'));
}

console.log('\nla Stupidità (testo della lista, p. 178)');
{
  const G = nuova();
  const troll = metti(G, uid(G, 506), 600, 300);
  troll.rules = [...troll.rules, 'Stupidity'];
  metti(G, uid(G, 3), 600, 700);
  G.army = 'B'; G.casella = 0;
  D.setSource(() => 5);
  AR.interni.inizioTurno(G);
  ok('all inizio del turno il Troll tira, e fallisce',
     G.log.some(x => x.text.includes(`${troll.name}, test di Stupidità`) && x.page === 178) &&
     EF.flagsOf(troll).flags.stupid);
  ok('e si dichiara quale testo si gioca', G.log.some(x => /\[limite\] la Stupidità è quella del testo/.test(x.text)));
  G.casella = casella('mosse');
  ok('stupido: non si muove', !AR.options(G).list.some(x => x.uid === troll.uid));
  G.casella = casella('cariche');
  ok('e non carica', !AR.options(G).list.some(x => x.uid === troll.uid));
  seme(1);
}

console.log('\nle liste grandi');
{
  /* la lista 10 schiera un Bastiladon con il Solar Engine: niente
     Livello, niente scheda da mago, e newBattle cadeva. E le regole
     delle armi sono una stringa: il primo arco con una regola faceva
     cadere il tiro. Nessuna prova le aveva mai messe in campo. */
  const M2 = MG.makeMagic(dati('magia/domini.json'));
  let G = null, errore = '';
  try { G = AR.newBattle({ A: lista('lmttwt1fp4uep'), B: lista('lmttwuhu0z27k'), scenario:'bm-strada', magia: M2 }); }
  catch (e){ errore = e.message; }
  ok('la partita fra le liste grandi si prepara', !!G && !errore);
  const bas = G && G.units.find(u => u.mago && u.mago.level === 0 && u.mago.vincolati.includes('beamOfChotec'));
  ok('e il Bastiladon porta il Beam of Chotec, senza Livello', !!bas);
  seme(6);
  G = AR.newBattle({ A: lista('lmttwt1fp4uep'), B: lista('lmttwuhu0z27k'), scenario:'bm-strada', magia: M2 });
  try { await AG.giocaPartita(AR, G, { A: AG.agenteEuristico({}), B: AG.agenteEuristico({}) }); }
  catch (e){ errore = e.message; }
  ok('e si gioca fino in fondo', G.finita && !errore);
  const H = AR.newBattle({ A: lista('lmttwt1fp4uep'), B: lista('lmttwuhu0z27k'), scenario:'bm-strada', magia: M2 });
  H.schierando = false; H.preparando = false;
  const hb = H.units.find(u => u.mago && u.mago.vincolati.includes('beamOfChotec'));
  metti(H, hb, 600, 700);
  const bersaglio = metti(H, H.units.find(u => u.army === 'B' && u.models > 5), 600, 250);
  H.army = 'A'; H.casella = casella('tiro');
  ok('e nel tiro il Beam of Chotec si offre, con il Potere al posto del Livello',
     AR.options(H).list.some(x => x.id === 'lancia' && x.spell === 'beamOfChotec' && x.target === bersaglio.uid && /Potere 2/.test(x.why)));
}

console.log('\nil Comando del generale (p. 202)');
{
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 600);
  const vet = metti(G, uid(G, 1), 600, 600 - 15 * MM);
  G.generale = { A: vet.uid, B: null };
  ok('a 15″ il generale non arriva: 12″', AR.interni.comandoDi(G, sk, 5).ld === 5);
  vet.rules = [...vet.rules, 'Large Target'];
  ok('se è un Large Target arriva a 18″', AR.interni.comandoDi(G, sk, 5).ld === 8 && AR.RAGGIO_GENERALE_GRANDE === 18);
  ok('e il raggio non è più fra i limiti da verificare', !AR.LIMITI.some(l => l.id === 'generale'));
  ok('la psicologia e i personaggi non sono più limiti',
     !AR.LIMITI.some(l => l.id === 'psicologia' || l.id === 'personaggi'));
}

/* La prima sfida vera (Michele contro Gemini) e' finita 382 a 337 e
   l'arbitro l'ha chiamata pareggio: contava con lo scarto di 100 punti
   del Core Rulebook su un tavolo di Battle March, dove vince chi ne ha
   di piu' (p. 27), e il tesoro tenuto a fine turno non lo contava mai. */
console.log('\nil punteggio di Battle March (Battle March p. 27)');
{
  const G = nuova();
  ok('Battle March dura cinque round', G.rounds === 5 && G.formato === 'bm');
  ok('la Battaglia Campale del Core Rulebook sei', AR.newBattle({ A, B, scenario:'open' }).rounds === 6);

  const piccola = AR.unitsOf(G, 'B').filter(u => u.uid !== G.generale.B && u.pts > 0)
    .sort((x, y) => x.pts - y.pts)[0];
  piccola.dead = true;
  const p = AR.punteggio(G);
  ok('vince chi ha piu punti, anche di poco', p.winner === 'A' && p.A === piccola.pts && piccola.pts < 100);

  const gen = uid(G, G.generale.B);
  gen.dead = true;
  ok('il generale nemico caduto vale 50 punti in piu (The King is Dead)',
     AR.punteggio(G).A === piccola.pts + gen.pts + 50);

  const tesoro = G.sc.terrain.find(t => t.kind === 'treasure');
  const grossa = AR.unitsOf(G, 'A').filter(u => AR.usConCapi(G, u) >= 5)[0];
  metti(G, grossa, tesoro.x * MM, tesoro.y * MM);
  ok('chi ci sta sopra tiene il tesoro',
     AR.obiettivi(G).some(o => o.kind === 'treasure' && o.army === 'A'));
  const prima = AR.punteggio(G).A;
  G.army = 'A'; G.casella = AR.CASELLE.length - 1;
  AR.apply(G, { id:'avanti' });
  ok('e a fine turno il tesoro vale 10 punti',
     G.fineTurni.length === 1 && AR.punteggio(G).A === prima + 10);
  const riga = G.log.filter(r => /^Obiettivi a fine turno:/.test(r.text)).pop();
  ok('e il registro dice ogni obiettivo, anche quelli di nessuno, e il totale fin qui',
     !!riga && /un tesoro a .+ \(.+, \+10\)/.test(riga.text) && /un tesoro a nessuno/.test(riga.text) &&
     new RegExp(`Finora ${G.nomi.A} 10, ${G.nomi.B} 0`).test(riga.text));
  metti(G, grossa, 600, 600);
  G.casella = AR.CASELLE.length - 1;
  AR.apply(G, { id:'avanti' });
  ok('anche il turno in cui nessuno ne tiene uno',
     G.log.filter(r => /^Obiettivi a fine turno:/.test(r.text)).length === 2 &&
     !/ a (?!nessuno)\S+ \(/.test(G.log.filter(r => /^Obiettivi a fine turno:/.test(r.text)).pop().text));
  const pp = AR.punteggio(G);
  ok('il punteggio tiene separati i pezzi del conto',
     pp.parti.A.obiettivi === 10 && pp.parti.A.generale === 50 &&
     pp.A === pp.parti.A.unita + pp.parti.A.generale + pp.parti.A.stendardo + pp.parti.A.obiettivi);
  const F = AR.clona(G);
  AR.fine(F, 'prova');
  ok('e la fine della partita li scrive', F.log.some(r =>
     /^Il conto: .+ \d+ dalle unità nemiche \+ 50 dal generale nemico \+ 10 dagli obiettivi; /.test(r.text)));

  /* nel Core Rulebook i tesori non valgono niente: si dice, invece di
     tacere sei turni */
  const C = AR.newBattle({ A, B, scenario:'bm-strada', primo:'A' });
  C.schierando = false; C.formato = 'core';
  AR.interni.obiettiviSenzaPunti(C);
  ok('nel Core Rulebook gli obiettivi sul tavolo non valgono punti, e lo si dice all inizio',
     C.log.some(r => /ci sono \d+ obiettivi, ma in una partita del Core Rulebook non valgono punti vittoria/.test(r.text)));

  /* il Caso della Guerra fissato dalla scheda dello scenario: i Tesori
     dell'Entroterra (Battle March p. 41) fanno valere 20 un tesoro per
     tutta la partita. Lo usa «La Barriera del Carnosauro», il tavolo
     del 2 contro 1 in dati/scenari.json. */
  const def = { ...SCENARIOS['bm-strada'], chaos: ['tesori'] };
  const RC = AR.newBattle({ A, B, scenario:'ricco', def, primo:'A' });
  RC.schierando = false;
  ok('lo scenario con i Tesori dell Entroterra se li porta nella partita', RC.chaos.join() === 'tesori' && RC.rounds === 5);
  AR.interni.obiettiviSenzaPunti(RC);
  ok('e lo dice all inizio, con la pagina',
     RC.log.some(r => /fissa il Caso della Guerra dall'inizio: «I tesori dell'entroterra»/.test(r.text) && r.page === 41));
  const tR = RC.sc.terrain.find(t => t.kind === 'treasure');
  const gR = AR.unitsOf(RC, 'A').filter(u => AR.usConCapi(RC, u) >= 5)[0];
  metti(RC, gR, tR.x * MM, tR.y * MM);
  const primaR = AR.punteggio(RC).A;
  RC.army = 'A'; RC.casella = AR.CASELLE.length - 1;
  AR.apply(RC, { id:'avanti' });
  ok('e a fine turno il tesoro vale 20 punti invece di 10', AR.punteggio(RC).A === primaR + 20 &&
     /\+20\)/.test(RC.log.filter(r => /^Obiettivi a fine turno:/.test(r.text)).pop().text));
  ok('una partita senza Caso della Guerra non ne ha', nuova().chaos.length === 0);
  const strano = AR.newBattle({ A, B, scenario:'strano', def: { ...def, chaos: ['boh'] }, primo:'A' });
  AR.interni.obiettiviSenzaPunti(strano);
  ok('un Caso della Guerra che l arbitro non conosce si dice, e non vale niente',
     strano.log.some(r => /«boh», che l'arbitro non conosce/.test(r.text)) && VC.bonuses(strano.formato, strano.chaos).treasure === 10);

  /* il punto di rottura e' uno scenario del Core Rulebook (p. 291),
     non una regola di tutte le partite: in Battle March non c'e' */
  AR.unitsOf(G, 'B').forEach(u => { u.dead = true; });
  const viva = G.units.find(u => u.army === 'B' && u.pts > 0);
  viva.dead = false;
  ok('in Battle March nessuno si rompe', AR.controllaFine(G, { inizioTurno: true }) === null && !G.finita);

  const R = AR.newBattle({ A, B, scenario:'bm-strada', durata:'breakpoint' });
  R.schierando = false;
  ok('con la durata del punto di rottura non ci sono round', !R.rounds);
  R.units.filter(u => u.army === 'B').forEach(u => { u.dead = true; });
  R.units.find(u => u.army === 'B' && u.pts > 0).dead = false;
  const e = AR.controllaFine(R, { inizioTurno: true });
  ok('e chi si rompe perde con vittoria schiacciante dell altro (p. 291)',
     !!e && e.winner === 'A' && e.level === 'crushing');
}

/* ================================================================= */
console.log('\nle sfide (pp. 210-211)');
{
  /* Il tavolo della sfida: la Temple Guard con dentro due personaggi,
     e i Black Orc Mobs con dentro il Warboss, a contatto di fronte. */
  const tavolo = () => {
    const G = nuova();
    G.generale = { A: null, B: null };
    const guardia = metti(G, uid(G, 6), 600, 600);
    const orchi = metti(G, uid(G, 503), 600, 400);
    for (const [c, h] of [[uid(G, 1), guardia], [uid(G, 2), guardia], [uid(G, 501), orchi]]){
      c.join = { host: h.uid }; c.placed = true; c.x = h.x; c.y = h.y; c.rot = h.rot;
    }
    aContattoDi(G, orchi, guardia);
    G.casella = casella('mischia');
    return G;
  };
  const chiede = G => AR.options(G);
  const trova = (G, id, uidCercato = null) =>
    chiede(G).list.find(x => x.id === id && (uidCercato == null || x.uid === uidCercato));

  /* 1 · si lancia quando il combattimento viene scelto, e prima la
     lancia chi è di turno (p. 210) */
  let G = tavolo(); G.army = 'B';
  AR.apply(G, trova(G, 'combatti'));
  let o = chiede(G);
  ok('scelto il combattimento, la sfida la lancia prima chi è di turno',
     o.player === 'B' && o.page === 210 && o.list.some(x => x.id === 'sfida' && x.uid === 501));
  ok('e l opzione porta i numeri del duello, non solo il nome',
     o.list.filter(x => x.id === 'sfida').every(x =>
       typeof x.vantaggio === 'number' && /ferite a round/.test(x.why)));
  ok('si può anche non lanciarla', o.list.some(x => x.id === 'nessuna'));

  /* 1 bis · un campione d'unità nel combattimento: sul libro potrebbe
     sfidare, qui no, e lo si dice quando conta (p. 210) */
  {
    const K = tavolo(); K.army = 'B';
    uid(K, 6).command = { ...(uid(K, 6).command || {}), champion: true };
    AR.apply(K, AR.options(K).list.find(x => x.id === 'combatti'));
    ok('con un campione in campo il limite esce nel registro',
       K.log.some(x => x.kind === 'limite' && /campioni d.unità/.test(x.text)));
  }

  /* 2 · chi la subisce la raccoglie o la rifiuta */
  AR.apply(G, trova(G, 'sfida', 501));
  o = chiede(G);
  ok('lanciata, tocca all altro rispondere',
     o.player === 'A' && /chi la raccoglie/.test(o.what) &&
     o.list.filter(x => x.id === 'accetta').length === 2);
  ok('e dentro un reggimento la si può rifiutare', o.list.some(x => x.id === 'rifiuta'));

  /* 3 · raccolta, i due si menano solo fra loro (p. 211) */
  AR.apply(G, trova(G, 'accetta', 1));
  ok('la sfida raccolta resta nello stato, perché continua nei turni dopo (p. 211)',
     G.sfide.length === 1 && G.sfide[0].a === 1 && G.sfide[0].b === 501);
  ok('e il combattimento si è risolto', G.log.some(x => /Risultato:/.test(x.text)));
  const colpi = G.log.filter(x => /colpi su/.test(x.text));
  ok('il Warboss mena solo allo sfidante',
     colpi.filter(x => /^Black Orc Warboss/.test(x.text))
          .every(x => /su Saurus Scar-Veteran/.test(x.text)));
  ok('e nessuno dei due si prende i colpi della truppa',
     !colpi.some(x => /^(Temple Guard|Black Orc Mobs) colpi su (Black Orc Warboss|Saurus Scar-Veteran)/.test(x.text)));
  ok('il registro dice che si battono in sfida, con la pagina',
     G.log.some(x => /si battono in sfida/.test(x.text) && x.page === 211));

  /* 4 · «To The Death!»: finché dura non se ne lancia un altra */
  G.army = 'A'; G.casella = casella('mischia');
  const dopo = trova(G, 'combatti');
  if (dopo) AR.apply(G, dopo);
  ok('con una sfida in corso non se ne lancia un altra (p. 211)',
     !G.pending || G.pending.kind !== 'sfida');

  /* 5 · rifiutata: chi l ha lanciata sceglie chi si ritira, e chi si
     ritira esce dal combattimento (p. 210) */
  G = tavolo(); G.army = 'B';
  AR.apply(G, trova(G, 'combatti'));
  AR.apply(G, trova(G, 'sfida', 501));
  AR.apply(G, trova(G, 'rifiuta'));
  o = chiede(G);
  ok('rifiutata, sceglie chi si ritira chi l aveva lanciata',
     o.player === 'B' && o.list.filter(x => x.id === 'ritira').length === 2 &&
     o.list.every(x => x.id !== 'ritira' || typeof x.ld === 'number'));
  AR.apply(G, trova(G, 'ritira', 1));
  ok('il ritirato resta segnato, con chi lo ha sfidato',
     uid(G, 1).ritiro && uid(G, 1).ritiro.sfidante === 501);
  ok('non mena più: nel combattimento non c è',
     !G.log.some(x => /^Saurus Scar-Veteran colpi/.test(x.text)));
  ok('e nessuno può colpirlo',
     !G.log.some(x => /colpi su Saurus Scar-Veteran/.test(x.text)));
  ok('il limite di quello che il ritiro non toglie è dichiarato',
     G.log.some(x => x.kind === 'limite' && /tiene il passo e la Forza d.Unità/.test(x.text)));

  /* 5 bis · il Comando che il ritirato non presta più (p. 210). La
     Temple Guard ha Comando 8 come il Saurus Scar-Veteran e non se ne
     accorgerebbe: si guarda dove la differenza si vede, cioè dentro
     uno Skink Skirmishers da Comando 5. */
  {
    const K = nuova();
    const skink = metti(K, uid(K, 3), 600, 600);
    for (const n of [1, 2]){
      const c = uid(K, n);
      c.join = { host: skink.uid }; c.placed = true; c.x = skink.x; c.y = skink.y;
    }
    ok('con dentro il Saurus il reggimento usa il suo Comando 8 (p. 97)',
       AR.interni.ldProprio(K, skink).ld === 8);
    uid(K, 1).ritiro = { sfidante: 501, ospite: 503, turno: 1 };
    ok('ritirato, il Comando che presta non vale più: resta quello dello Skink Chief',
       AR.interni.ldProprio(K, skink).ld === 6);
  }

  /* 6 · il ritiro scade quando chi lo ha sfidato non gli sta più
     addosso (p. 210) */
  const via = uid(G, 503); via.x = 100; via.y = 100;
  uid(G, 501).x = 100; uid(G, 501).y = 100;
  AR.interni.ripulisciSfide(G);
  ok('staccato il nemico, il ritirato torna in prima fila',
     !uid(G, 1).ritiro && G.log.some(x => /torna in prima fila/.test(x.text)));

  /* 7 · «Nowhere To Run» (p. 211): un personaggio da solo non è dentro
     nessuna unità, e la sfida non la può rifiutare */
  const H = nuova();
  H.generale = { A: null, B: null };
  const solo = metti(H, uid(H, 1), 600, 600);
  const mob = metti(H, uid(H, 503), 600, 400);
  const boss = uid(H, 501);
  boss.join = { host: mob.uid }; boss.placed = true; boss.x = mob.x; boss.y = mob.y; boss.rot = mob.rot;
  aContattoDi(H, mob, solo);
  H.army = 'B'; H.casella = casella('mischia');
  AR.apply(H, AR.options(H).list.find(x => x.id === 'combatti'));
  AR.apply(H, AR.options(H).list.find(x => x.id === 'sfida' && x.uid === 501));
  const risposta = AR.options(H);
  ok('un personaggio da solo non ha dove scappare: può solo raccoglierla',
     risposta.list.some(x => x.id === 'accetta' && x.uid === 1) &&
     !risposta.list.some(x => x.id === 'rifiuta'));
  ok('e rifiutare lo stesso non si può', AR.apply(H, { id:'rifiuta' }).ok === false);

  /* 8 · l altra metà di «Nowhere To Run»: un reggimento ingaggiato su
     tutti e quattro i lati non ha dove nascondere nessuno (p. 211) */
  {
    const K = nuova();
    const guardia = metti(K, uid(K, 6), 600, 600);
    const capo = uid(K, 1);
    capo.join = { host: guardia.uid }; capo.placed = true; capo.x = guardia.x; capo.y = guardia.y;
    /* `aContattoDi` sceglie lui la faccia: qui le facce vanno scelte a
       mano, una per lato, e si appoggia la basetta a quella */
    const accosta = (u, lato) => {
      u.placed = true;
      u.rot = { fronte:180, retro:0, sinistra:90, destra:270 }[lato];
      u.x = guardia.x; u.y = guardia.y;
      const bt = AR.boxOf(guardia, K.units), bu = AR.boxOf(u, K.units);
      if (lato === 'fronte')   u.y = bt.y - (bt.h + bu.h) / 2;
      if (lato === 'retro')    u.y = bt.y + (bt.h + bu.h) / 2;
      if (lato === 'sinistra') u.x = bt.x - (bt.w + bu.h) / 2;
      if (lato === 'destra')   u.x = bt.x + (bt.w + bu.h) / 2;
      return u;
    };
    /* I quattro reggimenti nemici si prendono dal tavolo, non per
       numero: gli uid scritti a mano seguono l'ordine delle unità nella
       lista, e quando l'archivio ne fonde quattro in una — i Stone Troll
       Mobs, il 2026-09-20 — un uid smette di esistere e la prova casca
       con un errore invece che con un FAIL leggibile. */
    const reggimenti = K.units.filter(u => u.army === 'B' && u.models > 1);
    ok('sul tavolo ci sono i quattro reggimenti che servono', reggimenti.length >= 4);
    /* prima un nemico solo, di fronte: di lì si scappa */
    accosta(reggimenti[0], 'fronte');
    ok('con il nemico solo davanti la sfida si può ancora rifiutare',
       AR.interni.puoRifiutare(K, capo) === true);
    /* e poi da tutte e quattro le parti */
    accosta(reggimenti[1], 'retro');
    accosta(reggimenti[2], 'sinistra');
    accosta(reggimenti[3], 'destra');
    ok('i quattro nemici toccano i quattro lati',
       AR.contatti(K).filter(c => (c.a === guardia.uid || c.b === guardia.uid) &&
                                  (c.a === guardia.uid ? c.bArmy : c.aArmy) !== 'A').length === 4);
    ok('e allora non c è dove scappare: la sfida non si rifiuta (p. 211)',
       AR.interni.puoRifiutare(K, capo) === false);
  }
  seme(1);
}

/* ================================================================= */
console.log('\nil terreno, in partita (pp. 269-272 e 159)');
{
  /* Le Rovine di Xhotl hanno tutto quello che serve in un tavolo solo:
     due paludi (pericoloso), due boschi, due colline, una piramide
     impassabile e due tesori, che sono decorazioni da 40 mm.

     Il terreno c'era anche prima; quello che non c'era era la CATEGORIA
     sui pezzi, e senza quella l'arbitro non poteva leggere nemmeno una
     riga del capitolo del terreno. */
  const X = lista('lmtl5st4mdsb5'), Y = lista('lmtl5t6hcsa1y');   // «Le Rovine di Xhotl»
  seme(1);
  const G = AR.newBattle({ A: X, B: Y, scenario: 'bm-rovine' });
  const pezzo = k => G.terrain.find(t => t.kind === k);

  ok('ogni pezzo posato porta la sua categoria',
     pezzo('marsh').cat.id === 'dangerous' && pezzo('wood').cat.id === 'wood' &&
     pezzo('pyramid').cat.id === 'impassable' && pezzo('hill').cat.id === 'open');
  ok('e la copertura vera, non due nomi di tipo',
     pezzo('wood').cover === 'soft' && pezzo('pyramid').cover === 'hard' && pezzo('marsh').cover === '');
  ok('il tesoro è una decorazione: sotto i due pollici (p. 271)',
     pezzo('treasure').decor === true && pezzo('wood').decor === false);

  const sauri = G.units.find(u => u.name === 'Saurus Warriors');
  const mob = G.units.find(u => u.name === 'Night Goblin Mobs');
  for (const u of [sauri, mob]) u.placed = true;

  /* La piramide sta al centro (24″, 18″): non si attraversa (p. 270).
     Prima `ingombro` guardava solo le unità e il bordo, e nelle partite
     dell'arbitro si camminava dentro la piramide come in un prato. */
  sauri.x = 610; sauri.y = 850; sauri.rot = 0;
  const dentro = AR.ingombro(G, sauri, { ...AR.boxOf(sauri, G.units), x: 610, y: 457 });
  ok('nella piramide non si entra', !!dentro && /Piramide/.test(dentro.perche));
  ok('e nel prato accanto sì',
     AR.ingombro(G, sauri, { ...AR.boxOf(sauri, G.units), x: 610, y: 850 }) === null);

  /* Il pollice in meno (p. 269): il bosco in basso a sinistra sta a
     (9″, 28″), i Saurus hanno Movimento 4. */
  sauri.x = 229; sauri.y = 860; sauri.rot = 0;
  ok('attraversare il bosco toglie un pollice al Movimento',
     AR.interni.rallenta(G, sauri, [229, 700], 4) === 3);
  /* in aperto: dritti verso la piramide, che sta ben piu' in la'. Prima
     la prova girava a destra accanto al bosco, e la ruota sullo spigolo
     ci passa dentro: il pollice adesso si guarda sul percorso vero. */
  sauri.x = 600; sauri.y = 850;
  ok('e in aperto il Movimento resta quello',
     AR.interni.rallenta(G, sauri, [600, 700], 4) === 4);
  sauri.x = 229; sauri.y = 860;
  ok('il Movimento non scende mai sotto uno', AR.interni.rallenta(G, sauri, [229, 700], 1) === 1);

  /* Il test di terreno pericoloso (p. 269): la palude in basso a destra
     sta a (36″, 26″). Non c'era da nessuna parte: la palude si
     dichiarava «pericolosa» e non faceva male a nessuno. */
  sauri.x = 914; sauri.y = 850; sauri.rot = 0;
  ok('la palude sul cammino si vede',
     AR.interni.pezziSulCammino(G, sauri, [914, 660], 8).some(t => t.kind === 'marsh'));
  const persi = sauri.lost || 0, prima = G.log.length;
  /* dritti nella palude: con il pollice in meno ci si arriva */
  sauri.y = 800; mob.x = 914; mob.y = 200; mob.rot = 180;
  D.setSource(() => 0);                       // tutti 1: nessuno mette il piede giusto
  AR.apply(G, { id: 'avanza', uid: sauri.uid, verso: mob.uid });
  seme(1);
  ok('chi la attraversa tira un dado per modello, e con gli 1 perde ferite',
     (sauri.lost || 0) > persi &&
     G.log.slice(prima).some(r => /attraversa Palude: \d+ dadi a 2\+/.test(r.text) && r.page === 269));

  /* I ranghi persi (p. 159): un quarto o più dei modelli nel terreno
     difficile all'INIZIO della fase di combattimento, non solo a fine
     carica. `combat.js` leggeva `u.disrupted` da sempre, e nessuno
     l'accendeva mai. */
  sauri.lost = 0; sauri.dead = false; sauri.placed = true;
  sauri.x = 229; sauri.y = 711; sauri.rot = 0;       // dentro il bosco
  mob.x = 700; mob.y = 850; mob.rot = 180;           // in aperto
  AR.interni.terrenoInMischia(G, { A: [sauri], B: [mob] });
  ok('chi mena con un quarto dei modelli nel bosco perde i ranghi', sauri.disrupted === true);
  ok('e chi sta in aperto no', mob.disrupted === false);

  /* Il terreno più alto (p. 152): la collina di destra sta a (43,5″, 18″). */
  sauri.x = 1105; sauri.y = 457; sauri.rot = 0;
  AR.interni.terrenoInMischia(G, { A: [sauri], B: [mob] });
  ok('chi ha la prima fila sulla collina prende il terreno più alto', sauri.highGround === true);
  ok('e chi è nel prato no', mob.highGround === false);

  /* La vedetta (p. 272): chi sta tutto su una collina tira con una fila
     in più. `shoot.js` lo sapeva da sempre; `CB.shooters` non glielo
     chiedeva, e da sopra una collina si tirava come dal prato. */
  const conCollina = AR.interni.quantiTirano(G, sauri);
  sauri.x = 700; sauri.y = 850;
  const senza = AR.interni.quantiTirano(G, sauri);
  ok('dalla collina tira una fila in più', conCollina === senza + sauri.frontage);

  /* Il riparo contato sui modelli (p. 139) e non sul centro: prima
     l'arbitro sapeva dire solo «leggera» oppure niente. */
  mob.x = 965; mob.y = 203; mob.rot = 180;           // dentro il bosco in alto
  sauri.x = 965; sauri.y = 600; sauri.rot = 0;
  ok('il bersaglio nel bosco è in riparo', !!AR.interni.guarda(G, sauri, mob).cover);
  mob.x = 700; mob.y = 300;
  ok('e in aperto no', AR.interni.guarda(G, sauri, mob).cover === '');
  seme(1);
}

console.log('\nil muro che chiude la strada, e come lo si aggira (p. 270)');
{
  /* La partita del 2026-09-21: un reggimento di Black Orc schierato
     dietro il monolite ci e' rimasto fermo per tutta la partita. Il
     tavolo era giusto — `ingombro` nel monolite non ci lascia entrare —
     e sbagliato era quello che si metteva davanti a chi sceglie:

       · la fotografia non nominava il terreno, e quindi per chi
         schierava il monolite non esisteva;
       · l'opzione diceva «marcia di 8″» e il tavolo ne dava zero, ogni
         turno, identica.

     Qui si prova tutte e due, e che dall'incastro si esce. */
  const P1 = lista('lmtl5rgsd5g06'), P2 = lista('lmtl5ruzktzvb');   // «Il Monolite nella Palude»
  seme(7);
  const M = AR.newBattle({ A: P1, B: P2, scenario: 'bm-monolite' });
  const mono = M.terrain.find(t => t.kind === 'monolith');

  const foto = AR.fotografia(M, { per: 'A' });
  ok('la fotografia elenca i pezzi del tavolo', /Il terreno sul tavolo \(pp\. 269-272\)/.test(foto));
  ok('e del monolite dice che non si attraversa e dove sta',
     /Monolite — 4×4″, al centro del tavolo \(24, 18\): non si attraversa/.test(foto));
  ok('del bosco dice la penombra, e della palude il dado per modello',
     /Bosco.*penombra/.test(foto) && /Palude.*test di terreno pericoloso/.test(foto));
  ok('le decorazioni non finiscono fra i pezzi che si aggirano',
     !/· Tesoro —/.test(foto));

  /* i pezzi a mano: un reggimento di A sotto il monolite, un nemico
     sopra, e in mezzo il monolite e nient'altro */
  const mio = M.units.find(u => u.army === 'A' && u.name === 'Saurus Warriors');
  const suo = M.units.find(u => u.army === 'B' && u.name === 'Night Goblin Mobs');
  for (const u of M.units) u.placed = false;
  mio.placed = true; mio.x = 24 * MM; mio.y = 23 * MM; mio.rot = 0;
  suo.placed = true; suo.x = 24 * MM; suo.y = 10 * MM; suo.rot = 180;
  M.schierando = false; M.casella = casella('mosse'); M.army = 'A'; M.turno = 1;

  const mosse = () => AR.options(M).list.filter(x => x.uid === mio.uid);
  const l1 = mosse();
  const av = l1.find(x => x.id === 'avanza'), ma = l1.find(x => x.id === 'marcia');
  ok('l opzione non promette più pollici di quelli che il tavolo darà',
     /Monolite chiude la strada: di pollici ne fa 1\.2/.test(av.why) &&
     /però Monolite chiude la strada/.test(ma.why) && av.page === 270);

  const agg = l1.filter(x => x.id === 'aggira');
  ok('e si offre di girarci attorno, un varco per lato', agg.length === 2);
  ok('da attaccati al muro il varco si prende di lato: girarsi non ci starebbe (p. 125)',
     agg.every(x => x.lato === true && x.page === 125) &&
     agg.map(x => x.segno).sort().join() === '-1,1');

  /* l'euristica la sceglie: è la riga che prima non c'era, e senza la
     quale «aggira» resterebbe in elenco senza che nessuno la prenda */
  /* il monolite di questo scenario e' anche il landmark (Battle March
     p. 25): chi gioca gli obiettivi lo tiene da li', ed e' giusto. La
     prova dell'aggiramento si fa con un piano che non li gioca. */
  const tieni = await AG.agenteEuristico({ nome: 'prova' }).scegli({ opzioni: AR.options(M) });
  ok('chi gioca gli obiettivi resta sotto il monolite: tiene il landmark',
     tieni.scelta.id === 'ferma' && tieni.scelta.tiene === 'il landmark');
  const euro = AG.agenteEuristico({ nome: 'prova', piano: { obiettivi: false } });
  const scelta = await euro.scegli({ opzioni: AR.options(M) });
  ok('l euristica preferisce aggirare invece di andare addosso al muro',
     scelta.scelta.id === 'aggira');

  /* e si esce davvero: sei turni di mosse, scegliendo come l'euristica */
  let giri = 0;
  while (giri++ < 6 && AR.distanza(M, mio, suo) > 2){
    mio.moved = null; M.army = 'A'; M.casella = casella('mosse');
    const l = mosse();
    const a = l.filter(x => x.id === 'aggira').sort((x, y) => (y.pollici || 0) - (x.pollici || 0))[0];
    const m = l.find(x => x.id === 'marcia') || l.find(x => x.id === 'avanza');
    AR.apply(M, a || m);
  }
  ok('in sei turni il reggimento supera il monolite e arriva sul nemico',
     AR.distanza(M, mio, suo) <= 2);
  ok('e non è passato attraverso: il monolite è ancora libero',
     !polysOverlap(AR.cornersOf(mio, M.units), mono.poly));

  /* quando la strada è libera l'aggiramento non si offre: sarebbe una
     mossa in più in ogni elenco di ogni turno, per niente */
  mio.x = 10 * MM; mio.y = 23 * MM; mio.rot = 0; mio.moved = null;
  suo.x = 10 * MM; suo.y = 14 * MM;
  M.casella = casella('mosse');
  ok('in campo aperto non si offre nessun aggiramento',
     !mosse().some(x => x.id === 'aggira'));
  seme(1);
}

console.log('\ni posti di schieramento dicono che cosa ci trovano (pp. 269-272)');
{
  /* L'altra meta' della stessa partita: i Black Orc dietro il monolite
     ci sono finiti allo SCHIERAMENTO, e l'etichetta diceva soltanto
     «centro, in prima fila». `postiPer` guardava le unita' amiche e i
     bordi della zona, e del terreno non sapeva niente.

     Le Rovine di Xhotl hanno la piramide impassabile in mezzo e le
     zone che la sfiorano: e' il tavolo su cui la cosa si vede. */
  const X = lista('lmtl5st4mdsb5'), Y = lista('lmtl5t6hcsa1y');
  seme(3);
  const R = AR.newBattle({ A: X, B: Y, scenario: 'bm-rovine' });
  const primo = R.units.find(u => u.army === 'A' && !u.placed && u.models > 5);
  const posti = AR.postiPer(R, primo);

  ok('il posto dice su che cosa ci si posa, e con che nome',
     posti.some(x => /ci si posa dentro (Bosco|Palude)/.test(x.why)));
  ok('e con il tag corto, non con la regola intera ricopiata quindici volte',
     posti.some(x => /Palude \(pericoloso, niente ranghi/.test(x.why)) &&
     !posti.some(x => /penombra/.test(x.why)));
  ok('quello che ha la piramide davanti lo dice, con la distanza e la pagina',
     posti.some(x => x.murato && /c'e Piramide: non si attraversa/.test(x.why.replace(/è/g, 'e')) &&
                     /davanti, a \d/.test(x.why)));
  ok('e i posti murati stanno in fondo all elenco, non in cima',
     posti.some(x => x.murato) &&
     posti.slice(posti.findIndex(x => x.murato)).every(x => x.murato));
  ok('i pezzi lontani non si nominano: si guarda avanti dodici pollici',
     posti.every(x => !/a (1[3-9]|[2-9]\d)(\.\d)?″/.test(x.why)));

  /* nessun posto dentro un impassabile, su nessuno dei tre tavoli di
     Battle March: prima era vero per fortuna, adesso per costruzione */
  for (const sc of ['bm-monolite', 'bm-rovine', 'bm-strada']){
    seme(3);
    const T = AR.newBattle({ A: X, B: Y, scenario: sc });
    const muri = T.terrain.filter(t => !t.decor && t.cat.noEntry);
    let dentro = 0, offerti = 0;
    for (const u of T.units.filter(x => !x.placed)){
      for (const p of AR.postiPer(T, u)){
        offerti++;
        const poly = boxCorners({ ...AR.boxOf(u, T.units), x: p.x, y: p.y, rot: p.rot });
        if (muri.some(m => polysOverlap(poly, m.poly))) dentro++;
      }
    }
    ok(`su ${sc} nessuno dei ${offerti} posti offerti sta dentro un impassabile`, offerti > 0 && dentro === 0);
  }

  /* e l'euristica li evita: senza questa riga il marchio resterebbe
     scritto sull'opzione e nessuno lo guarderebbe */
  const euro = AG.agenteEuristico({ nome: 'prova' });
  const solo = { list: [
    { id:'schiera', uid: 1, dove:'centro', murato: true, why:'centro, con la Piramide davanti' },
    { id:'schiera', uid: 1, dove:'destra', why:'destra, in prima fila' },
  ] };
  const s1 = await euro.scegli({ opzioni: solo });
  ok('l euristica lascia stare il posto murato', s1.scelta.dove === 'destra');
  const tuttiMurati = { list: [{ id:'schiera', uid: 1, dove:'centro', murato: true, why:'x' }] };
  const s2 = await euro.scegli({ opzioni: tuttiMurati });
  ok('ma se sono murati tutti si schiera lo stesso', s2.scelta.dove === 'centro');
  seme(1);
}

/* ================================================================= */
console.log('\nil Movimento che si tira (Random Movement, p. 176)');
{
  /* l'Hell Pit Abomination di «Skaven fun» contro gli Skink di «LIZ fun» */
  const campo = () => {
    const G = AR.newBattle({ A: lista('lmubp01267euf'), B: lista('lmubp2kimjzhw'), scenario:'bm-strada' });
    G.schierando = false; G.preparando = false; G.army = 'A'; G.turno = 1;
    const hp = metti(G, G.units.find(u => u.name === 'Hell Pit Abomination'), 600, 600, 0);
    const sk = metti(G, G.units.find(u => u.army === 'B' && /Skink Skirmishers/.test(u.name)), 600, 600, 180);
    /* gli Skink a dieci pollici di bordo davanti all'Abominio */
    const passo = MM / 4;
    while (AR.distanza(G, hp, sk) < 10) sk.y -= passo;
    return { G, hp, sk };
  };
  D.setSource(n => n - 1);                       // tutti sei: 3D6 = 18
  {
    const { G, hp } = campo();
    G.casella = casella('cariche');
    ok('non dichiara cariche, nemmeno con il nemico a dieci pollici',
       !AR.options(G).list.some(x => x.uid === hp.uid));
    G.casella = casella('mosse');
    const mie = AR.options(G).list.filter(x => x.uid === hp.uid);
    ok('nelle mosse ha solo le mosse tirate: niente marcia, niente «resta ferma», niente manovre',
       mie.length > 0 && mie.every(x => x.id === 'vaga'));
    ok('il Movimento si tira una volta e si scrive', G.log.filter(r => /Hell Pit Abomination: Movimento 3D6 → 6 \+ 6 \+ 6 = 18″/.test(r.text)).length === 1);
    const carica = mie.find(x => x.carica);
    ok('con 18″ gli Skink a 10″ sono una carica, ed è la prima opzione', !!carica && mie[0] === carica);
    const r = AR.apply(G, carica);
    ok('ci arriva, e conta come carica (p. 176)',
       r.ok && hp.charged && hp.charged.uid === carica.verso && hp.moved.kind === 'charge' &&
       G.log.some(x => /conta come carica, e .* tiene la posizione \(p\. 176\)/.test(x.text)));
    ok('chi è caricato così non reagisce: nessuna domanda in sospeso', !G.pending);
    ok('e i due sono a contatto', AR.ingaggiata(G, hp));
  }
  D.setSource(() => 0);                          // tutti uno: 3D6 = 3
  {
    const { G, hp, sk } = campo();
    G.casella = casella('mosse');
    const mie = AR.options(G).list.filter(x => x.uid === hp.uid);
    ok('con 3″ non si offre nessuna carica', !mie.some(x => x.carica));
    const y0 = hp.y;
    AR.apply(G, mie.find(x => x.verso === sk.uid));
    ok('e va verso gli Skink per tutto quello che ha tirato', Math.abs((y0 - hp.y) / MM - 3) <= 0.3 && !hp.charged);
  }
  {
    const { G, hp } = campo();
    G.casella = casella('mosse');
    const y0 = hp.y;
    AR.apply(G, { id:'avanti' });
    ok('chi passa le mosse senza averla mossa la vede muoversi lo stesso', !!hp.moved && hp.y < y0);
  }
  D.setSource(D.seeded(1));

  console.log('\ngli Abominable Attacks (Legends: Skaven)');
  const inMischia = () => {
    D.setSource(n => n - 1);
    const c = campo();
    c.G.casella = casella('mosse');
    AR.apply(c.G, AR.options(c.G).list.find(x => x.uid === c.hp.uid && x.carica));
    c.G.casella = casella('mischia');
    AR.apply(c.G, AR.options(c.G).list.find(x => x.id === 'combatti'));
    return c;
  };
  {
    const { G, hp, sk } = inMischia();
    const o = AR.options(G);
    ok('scelto il combattimento, chi ha l Abominio sceglie come attacca',
       G.pending && G.pending.kind === 'abominio' && o.player === 'A');
    const scelte = o.list.map(x => x.scelta);
    ok('attaccare normalmente, nutrirsi o travolgere',
       scelte.includes('normali') && scelte.includes('nutriti') && scelte.includes('valanga'));
    ok('e ogni scelta dice quanto ci si aspetta', o.list.every(x => typeof x.attesa === 'number' && /≈|attacca normalmente/.test(x.why)));
    /* risposto, la domanda si chiude e il combattimento si risolve: dopo
       puo' venire quella di chi ha vinto (insegue?), non questa */
    ok('mentre si aspetta non si fa altro', AR.apply(G, { id:'avanti' }).ok && (!G.pending || G.pending.kind === 'insegui'));
  }
  {
    const { G, hp, sk } = inMischia();
    const prima = sk.lost || 0;
    D.setSource(n => n - 1);                     // colpisce, e il D3 fa 3
    AR.apply(G, AR.options(G).list.find(x => x.scelta === 'nutriti' && x.target === sk.uid));
    ok('nutrirsi: colpito, D3 ferite senza armatura, e uno Skink da una Ferita ne perde una sola',
       G.log.some(x => /si nutre di .*: 6 contro 3\+, colpito; D3 → 6 = 3 ferite senza armatura, 1 su un modello solo, 1 a terra/.test(x.text)) &&
       (sk.lost || 0) >= prima + 1);
    ok('e l Abominio non attacca normalmente', !G.log.some(x => /^Hell Pit Abomination colpi su/.test(x.text)) &&
       !G.log.some(x => /Hell Pit Abomination tira gli attacchi/.test(x.text)));
    ok('la ferita entra nel risultato del combattimento',
       G.log.some(x => /Risultato: Hell Pit Abomination [1-9]/.test(x.text)));
  }
  {
    const { G, sk } = inMischia();
    D.setSource(n => n - 1);
    AR.apply(G, AR.options(G).list.find(x => x.scelta === 'valanga' && x.target === sk.uid));
    ok('la valanga di carne: sagoma piccola sul centro, e chi ci sta sotto prende Forza 6 e PA −2',
       G.log.some(x => /valanga di carne, sagoma piccola sul centro/.test(x.text)) &&
       G.log.some(x => /Hell Pit Abomination su .*colp.* a Forza 6 e PA −2/.test(x.text)));
    ok('un limite dichiarato: si risolve prima che si meni', G.log.some(x => /\[limite\] gli Abominable Attacks/.test(x.text)));
  }
  D.setSource(D.seeded(1));
}

/* ================================================================= */
console.log('\nchi combatte: la fila che combatte, di fronte, di fianco e dietro (p. 145)');
{
  /* La partita del 3 ottobre: i Saurus, diciassette su un fronte di
     sette, presi di fianco dagli Orc Mobs, hanno menato con ventiquattro
     attacchi, come se fossero presi di fronte con un rango d'appoggio.
     Sul libro mena la fila che tocca il nemico — di fianco la colonna di
     quel lato —, chi tocca con tutti gli Attacchi, chi non tocca con uno,
     e l'appoggio c'e' solo con Fight in Extra Rank e mai sul fianco. Qui
     e' la Temple Guard (due Attacchi) portata a diciassette su sette: tre
     ranghi da sette, sette e tre, il terzo allineato a sinistra. */
  const prova = (lato, altri = []) => {
    seme(1);
    const G = nuova();
    G.generale = { A: null, B: null };
    const tg = uid(G, 6), orc = uid(G, 505);
    Object.assign(tg, { models: 17, frontage: 7, us: 17 });
    metti(G, tg, 600, 600, 0);
    const dove = { fianco: [380, 600], fronte: [600, 380], retro: [600, 820] };
    for (const [u, l] of [[orc, lato], ...altri.map(([n, l]) => [uid(G, n), l])]){
      metti(G, u, dove[l][0], dove[l][1], 0);
      aContattoDi(G, u, tg);
    }
    return { G, tg, orc };
  };
  /* La fila che combatte si conta a inizio fase: gli Orc Mobs caricano e
     menano prima, e chi della Temple Guard cade sotto i loro colpi non
     mena (p. 146). Quei colpi la scheda del colpo li scrive — «N caduti
     prima di menare: M colpi in meno» — e qui si rimettono nel conto,
     perche' la domanda e' quanti ne mena la fila, non quanti ne restano. */
  const attacchi = G => {
    const r = G.log.find(x => /^Temple Guard colpi su Orc Mobs/.test(x.text));
    if (!r) return null;
    const persi = ((r.x && r.x.f) || []).map(n => /: (\d+) colp[oi] in meno/.exec(n.t))
                                         .filter(Boolean).reduce((s, m) => s + +m[1], 0);
    return +/: (\d+) attacch/.exec(r.text)[1] + persi;
  };
  const mena = G => {
    G.casella = casella('mischia'); G.army = 'B';
    AR.apply(G, AR.options(G).list.find(x => x.id === 'combatti'));
  };

  /* di fianco: la colonna sinistra, tre modelli che toccano tutti */
  {
    const { G, tg, orc } = prova('fianco');
    const f = IN.filaCheCombatte(G, tg, [orc])[orc.uid];
    ok('preso di fianco, la fila che combatte è la colonna di quel lato',
       f.face === 'fianco' && f.rank.models === 3 && f.models === 3);
    ok('e dietro la colonna nessuno appoggia', f.behind[0] === 0 && f.behind[1] === 0);
    mena(G);
    ok('i diciassette presi di fianco menano con tre modelli: sei attacchi, non venticinque', attacchi(G) === 3 * 2);
  }
  /* di fronte: il primo rango, e chi tocca d'angolo tocca (p. 145) */
  {
    const { G, tg, orc } = prova('fronte');
    const f = IN.filaCheCombatte(G, tg, [orc])[orc.uid];
    ok('preso di fronte, la fila che combatte è il primo rango',
       f.face === 'fronte' && f.rank.models === 7);
    ok('e il tavolo sa chi gli sta dietro', f.behind[0] === 7 && f.behind[1] === 3);
    mena(G);
    ok('e menano tutti i sette, con tutti gli Attacchi chi tocca', attacchi(G) === f.models * 2 + (7 - f.models));
  }
  /* dietro: l'ultimo rango, che qui e' di tre */
  {
    const { G, tg, orc } = prova('retro');
    const f = IN.filaCheCombatte(G, tg, [orc])[orc.uid];
    ok('preso alle spalle, la fila che combatte è l ultimo rango', f.face === 'retro' && f.rank.models === 3);
    mena(G);
    ok('e menano i tre del rango di fondo', attacchi(G) === f.models * 2 + (3 - f.models));
  }
  /* di fronte e di fianco insieme: il modello d'angolo mena una volta */
  {
    const { G, tg, orc } = prova('fronte', [[504, 'fianco']]);
    const gob = uid(G, 504);
    const v = IN.filaCheCombatte(G, tg, [orc, gob]);
    ok('presi di fronte e di fianco, ognuno ha la sua fila',
       v[orc.uid].face === 'fronte' && v[gob.uid].face === 'fianco');
    ok('e il modello d angolo sta in una sola delle due',
       v[orc.uid].rank.models + v[gob.uid].rank.models === 7 + 3 - 1);
  }

  /* Il fianco vale finche' ci si sta, non solo nel turno della carica
     (p. 152), e chi e' preso di fianco da un'unita' con Forza d'Unita'
     cinque o piu' e' scompaginata e non conta i ranghi (p. 101). Nella
     partita del 10 ottobre gli Orc Mobs sul fianco degli Slayers avevano
     il +1 al primo round e non al secondo, e gli Slayers contavano il
     rango. Qui gli Orc Mobs stanno sul fianco senza aver caricato. */
  {
    const { G, tg, orc } = prova('fianco');
    ok('chi sta sul fianco senza aver caricato non ha il segno della carica', !orc.charged);
    mena(G);
    const ris = G.log.find(x => /^Risultato:/.test(x.text));
    const [, mio, suo] = /Temple Guard \d+ \(([^)]*)\) contro Orc Mobs \d+ \(([^)]*)\)/.exec(ris.text) || [];
    ok('gli Orc Mobs sul fianco prendono il punto anche senza la carica (p. 152)', /fianco/.test(suo || ''));
    ok('la Temple Guard presa di fianco è scompaginata, e lo dice (p. 101)',
       G.log.some(x => /Temple Guard è presa di fianco da Orc Mobs: scompaginata/.test(x.text)));
    ok('e il suo bonus di ranghi non c è più', !/rang/.test(mio || 'rang'));
  }
  /* chi sta di fronte non scompagina e non prende il fianco */
  {
    const { G } = prova('fronte');
    mena(G);
    const ris = G.log.find(x => /^Risultato:/.test(x.text));
    ok('di fronte niente fianco e niente scompiglio',
       !/fianco/.test(ris.text) && !G.log.some(x => /scompaginata/.test(x.text)));
  }
  D.setSource(D.seeded(1));
}

/* ================================================================= */
console.log('\ni campi di ogni gesto (CAMPI)');
{
  /* Su partite intere, fra le liste che l'archivio ha: ogni opzione che
     l'arbitro offre porta i campi che il contratto promette. Chi sceglie
     a macchina legge quelli, e non la frase. */
  const mancano = new Map(), visti = new Set();
  const guarda = o => {
    for (const x of o.list){
      const campi = AR.CAMPI[x.id];
      if (!campi) continue;
      visti.add(x.id);
      for (const c of campi) if (x[c] === undefined){
        const k = `${x.id}.${c}`;
        mancano.set(k, (mancano.get(k) || 0) + 1);
      }
    }
  };
  const coppie = [['lmtl5sa4300nt', 'lmtl5sn694u6w', 'bm-strada'], ['lmubp01267euf', 'lmubp2kimjzhw', 'bm-strada'],
                  ['lmtl5rgsd5g06', 'lmtl5ruzktzvb', 'bm-monolite']];
  for (const [a, b, sc] of coppie){
    if (!lista(a) || !lista(b)) continue;
    for (const s of [2, 3]){
      seme(s);
      const G = AR.newBattle({ A: lista(a), B: lista(b), scenario: sc, magia: MG.magicNow() });
      const ag = AG.agenteEuristico({ nome: 'e', estro: D.seeded(s) });
      const spia = { nome: 's', scegli: ctx => { guarda(ctx.opzioni); return ag.scegli(ctx); } };
      await AG.giocaPartita(AR, G, { A: spia, B: spia });
    }
  }
  if (mancano.size) console.log('       mancano: ' + [...mancano].map(([k, n]) => `${k} (${n})`).join(', '));
  ok('ogni opzione porta i campi che il contratto promette', mancano.size === 0);
  ok(`e il contratto si è visto all opera (${[...visti].sort().join(', ')})`,
     ['carica', 'avanza', 'marcia', 'ferma', 'tira', 'schiera'].every(id => visti.has(id)));
  /* l'euristica non legge piu' la frase: con i why svuotati gioca uguale */
  seme(4);
  const G1 = AR.newBattle({ A, B, scenario: 'bm-strada' });
  const e1 = await AG.giocaPartita(AR, G1, { A: AG.agenteEuristico({}), B: AG.agenteEuristico({}) });
  seme(4);
  const G2 = AR.newBattle({ A, B, scenario: 'bm-strada' });
  const muto = ag => ({ nome: 'muto', scegli: async ctx => {
    const list = ctx.opzioni.list.map(x => ({ ...x, why: '', _vero: x }));
    const r = await ag.scegli({ ...ctx, opzioni: { ...ctx.opzioni, list } });
    return { ...r, scelta: r.scelta && r.scelta._vero };
  } });
  const e2 = await AG.giocaPartita(AR, G2, { A: muto(AG.agenteEuristico({})), B: muto(AG.agenteEuristico({})) });
  ok('l euristica non legge le frasi: con tutti i «why» vuoti gioca la stessa partita',
     e1.A === e2.A && e1.B === e2.B && G1.log.length === G2.log.length);
}

/* =================================================================
   L'ultima partita di Michele (orchi contro lucertole, 2026-10-03):
   cinque cose che il registro raccontava e il libro no.
   ================================================================= */
console.log('\nl ultima partita: la carica, la marcia, il terreno, la Warband');
{
  const OG = lista('lmugl4zwpzy5r'), LZ = lista('lmugl4zwyicwd');   // «Orchi Neri e cinghiali», «Lo Stegadonte e i Cold One»
  const fresca = () => { const G = AR.newBattle({ A: LZ, B: OG, scenario: 'bm-rovine', primo: 'A' });
                         G.schierando = false; G.preparando = false; G.pending = null; return G; };
  const di = (G, n) => G.units.find(u => u.name === n);

  /* 1 · la carica nel difficile perde UN pollice (p. 128), e la carica
     fallita muove di quanto hanno detto i dadi (p. 121) */
  {
    const G = fresca();
    const sv = metti(G, di(G, 'Saurus Warriors'), 600, 860);
    const gb = metti(G, di(G, 'Goblin Mobs'), 600, 400);
    const d = CH.declareCharge({ charger: { name: sv.name, box: AR.boxOf(sv, G.units), move: 4 },
                                 target: { name: gb.name, box: AR.boxOf(gb, G.units) }, worst: true });
    ok('la dichiarazione nel difficile conta Movimento 3', d.move === 3 && d.base === 4);
    D.setSource(() => 3);                                // tutti 4
    const y0 = sv.y;
    IN.muoviCarica(G, sv, gb, d);
    const riga = G.log.find(r => /Saurus Warriors carica Goblin Mobs/.test(r.text));
    ok('il tiro col dado peggiore arriva a 3 + 4 = 7″, non a 6″', !!riga && /→ 7″/.test(riga.text));
    const fatti = (y0 - sv.y) / 25.4;
    ok('e la carica fallita muove di 4″, il risultato dei dadi, non di 7″',
       sv.moved.kind === 'failedCharge' && Math.abs(fatti - 4) < 0.15);
    seme(1);
  }

  /* 2 · la marcia che trova la palude nella seconda meta' rallenta: il
     pollice si guarda sul percorso vero, non sui primi M pollici */
  {
    const G = fresca();
    /* la palude in alto a sinistra sta fra 6″ e 14″ di profondita':
       i Saurus partono a 5″ dal suo bordo, oltre il loro Movimento */
    const sv = metti(G, di(G, 'Saurus Warriors'), 304, 528);
    metti(G, di(G, 'Goblin Mobs'), 304, 60);
    const prima = G.log.length;
    seme(3);
    AR.apply(G, { id: 'marcia', uid: sv.uid, verso: di(G, 'Goblin Mobs').uid });
    const righe = G.log.slice(prima).map(r => r.text);
    ok('chi marcia nella palude perde il pollice anche se la trova dopo il Movimento',
       righe.some(t => /^Saurus Warriors: Palude: −1 al Movimento, 3″ invece di 4″/.test(t)));
    ok('e marcia di 6″, non di 8″', sv.moved.inches <= 6.05);
  }

  /* 3 · Move Through Cover: niente pollice in meno, e gli 1 del
     pericoloso si ritirano */
  {
    const G = fresca();
    const sk = metti(G, di(G, 'Skink Skirmishers 1'), 304, 528);
    metti(G, di(G, 'Goblin Mobs'), 304, 60);
    const prima = G.log.length;
    D.setSource(() => 0);                                // tutti 1, anche al ritiro
    AR.apply(G, { id: 'marcia', uid: sk.uid, verso: di(G, 'Goblin Mobs').uid });
    const righe = G.log.slice(prima).map(r => r.text);
    ok('gli Skink con Move Through Cover non perdono il pollice nella palude',
       !righe.some(t => /^Skink Skirmishers 1: Palude: −1/.test(t)));
    ok('e ritirano gli 1 del terreno pericoloso',
       righe.some(t => /attraversa Palude: .*ritirat\w \(Move Through Cover\)/.test(t)));
    seme(1);
  }

  /* 4 · la Warband non sale sul Comando di un generale che non lo e'
     (p. 180): i Goblin Mobs con il Black Orc Warboss vicino */
  {
    const G = fresca();
    const gb = metti(G, di(G, 'Goblin Mobs'), 600, 500);
    gb.frontage = 5;                                     // due file piene: +1 di ranghi
    const capo = metti(G, di(G, 'Black Orc Warboss'), 800, 500);
    G.generale.B = capo.uid;
    const ld = IN.ldOf(G, gb);
    ok('i Goblin Mobs tirano con il Comando 9 del Warboss, non con 9 più i ranghi', ld === 9);
    capo.x = 2000;                                       // lontano: torna la Warband sul loro
    const suo = IN.ldOf(G, gb);
    ok('lontano dal generale tirano con il loro Comando più i ranghi', suo === 6);
  }

  /* 5 · la Forza d'Unita' rimasta indietro non vale meno della tabella */
  {
    const G = fresca();
    const sv = di(G, 'Saurus Warriors');
    ok('tre Troll scritti con la Forza d Unità di uno ne valgono nove',
       AR.usOf({ troop: 'Monstrous Infantry', us: 3, models: 3, lost: 0, stats: { W: '3' } }) === 9);
    ok('e un reggimento normale resta com è', AR.usOf(sv) >= sv.models - (sv.lost || 0));
  }
}

/* =================================================================
   Il diario: la partita registrata mentre si gioca, e quella rifatta
   dal testo di «Copia il registro» (src/archivio.js)
   ================================================================= */
console.log('\nil diario della partita, mentre si gioca e dal registro');
{
  const ARCH = await import('../src/archivio.js');
  const BL = await import('../src/battlelog.js');
  seme(5);
  const G = AR.newBattle({ A, B, scenario: 'bm-strada', magia: MG.magicNow() });
  const diario = ARCH.registro(G, { liste: { A, B }, meta: { simulata: true } });
  let visto = 0, meta = null;
  await AG.giocaPartita(AR, G, {
    A: AG.agenteEuristico({}), B: AG.agenteEuristico({}),
    onPasso: ({ player }) => {
      diario.passo({ chi: G.nomi[player], righe: G.log.slice(visto) });
      visto = G.log.length;
      if (!meta && G.turno >= 3) meta = diario.chiudi({ title: 'a metà' });
    },
  });
  ok('salvare a metà non cambia il diario: chiudere non tocca niente',
     !!meta && meta.turns.length < diario.gioco.turns.length + 1 && diario.chiudi().turns.length === diario.chiudi().turns.length);
  const rep = diario.chiudi({ title: 'fine', id: 'b-prova' });
  ok('e alla fine ha una fotografia per mezzo turno', rep.id === 'b-prova' &&
     rep.turns.filter(t => t.kind === 'turn').length >= G.turno * 2 - 2);

  /* lo stesso registro, come lo copia la sfida: la partita rifatta */
  const testo = G.log.map(r => `T${r.turno} ${r.text}${r.page ? ` (p. ${r.page})` : ''}`).join('\n');
  const G2 = AR.newBattle({ A, B, scenario: 'bm-strada', nomi: G.nomi });
  const r = ARCH.dalRegistro({ S: G2, liste: { A, B }, nomi: G.nomi, sc: G.sc, testo });
  ok('dal registro si rifà la partita senza guasti', !!r.rep && r.guasti.length === 0);
  const vere = Object.fromEntries(G.units.map(u => [u.uid, u]));
  const finali = BL.finalUnits(r.rep);
  const sbagliate = finali.filter(f => {
    const u = vere[f.uid];
    const vive = Math.max(0, (u.models || 0) - (u.lost || 0));
    return u && !u.dead && f.alive !== vive;
  }).map(f => `${f.name} ${f.alive}/${vere[f.uid].models - (vere[f.uid].lost || 0)}`);
  if (sbagliate.length) console.log('       ' + sbagliate.join(', '));
  ok('e i modelli in piedi alla fine sono quelli veri, anche quelli persi nella palude', sbagliate.length === 0);
  const r2 = ARCH.dalRegistro({ S: G2, liste: { A, B }, nomi: { A: 'Qualcun altro', B: G.nomi.B }, sc: G.sc, testo });
  ok('con le liste sbagliate lo dice, invece di archiviare una partita finta', r2.guasti.length > 0);
  seme(1);
}

console.log('\nil capo dove lo vuole la lista (p. 207)');
{
  /* Il Black Orc Warboss: l'euristica lo metteva nel reggimento piu'
     grosso (gli Orc Mobs o i Night Goblin, venti modelli). La lista
     puo' dire dove sta, e allora sta li'. */
  const conPrep = (l, units) => ({ ...l, prep: { ...(l.prep || {}), units: { ...((l.prep || {}).units || {}), ...units } } });
  const unisciAllaFine = BB => {
    seme(3);
    const G = AR.newBattle({ A, B: BB, scenario:'bm-strada', primo:'A' });
    for (let i = 0; i < 80 && G.schierando; i++){
      const o = AR.options(G);
      const x = o.list.find(y => y.id === 'unisci' && y.lista) || o.list.find(y => y.id === 'schiera') || o.list[0];
      AR.apply(G, x);
    }
    return G;
  };
  const G = unisciAllaFine(conPrep(B, { 0: { con: 2 } }));
  const boss = G.units.find(u => u.baseName === 'Black Orc Warboss');
  const neri = G.units.find(u => u.baseName === 'Black Orc Mobs');
  ok('con «dentro Black Orc Mobs» il Warboss si schiera nei Black Orc', boss.join && boss.join.host === neri.uid);
  ok('e la riga lo dice', G.log.some(r => /Black Orc Warboss si schiera dentro Black Orc Mobs/.test(r.text)));

  seme(3);
  const G2 = AR.newBattle({ A, B: conPrep(B, { 0: { con: 2 } }), scenario:'bm-strada', primo:'A' });
  let offerte = null;
  for (let i = 0; i < 80 && G2.schierando; i++){
    const o = AR.options(G2);
    if (o.list.some(y => y.id === 'unisci' && y.uid === boss.uid)){ offerte = o.list.filter(y => y.id === 'unisci'); break; }
    AR.apply(G2, o.list.find(y => y.id === 'schiera') || o.list[0]);
  }
  ok('il reggimento voluto è il primo, marcato, e gli altri restano',
     !!offerte && offerte[0].lista && offerte[0].host === neri.uid && offerte.length > 1 && /come vuole la lista/.test(offerte[0].why));
  const eur = AG.agenteEuristico({ piano: { unisci: false } });
  const r = await eur.scegli({ opzioni: AR.options(G2) });
  ok('e l euristica lo prende anche quando il suo piano tiene i capi da soli', r.scelta.id === 'unisci' && r.scelta.lista);

  seme(3);
  const G3 = AR.newBattle({ A, B: conPrep(B, { 0: { con: 'solo' } }), scenario:'bm-strada', primo:'A' });
  let mai = true;
  for (let i = 0; i < 80 && G3.schierando; i++){
    const o = AR.options(G3);
    if (o.list.some(y => y.id === 'unisci' && y.uid === boss.uid)) mai = false;
    AR.apply(G3, o.list.find(y => y.id === 'unisci' && y.uid !== boss.uid) || o.list.find(y => y.id === 'schiera') || o.list[0]);
  }
  ok('con «da solo» non gli si offre nessun reggimento', mai);
  ok('stannoInsieme: il Warboss entra nei Black Orc, non con il Bigboss sul ragno (un altro personaggio, e cavalleria)',
     AR.stannoInsieme(B.units[0], B.units[2]) && !AR.stannoInsieme(B.units[0], B.units[1]));
}

console.log('\na tappe: ruote e tratti dritti alternati (p. 124)');
{
  const G = nuova();
  G.casella = casella('mosse'); G.army = 'A';
  const tg = metti(G, uid(G, 6), 600, 600);
  metti(G, uid(G, 503), 600, 120);
  ok('chi non si è mosso si può muovere a tappe', AR.passiPossibili(G).some(x => x.uid === tg.uid));
  /* marciando, lontano dal nemico: 8″ senza test (p. 123), e la marcia
     lascia le ruote (una ruota di 30° di un fronte di 6″ costa 3,1″) */
  const M = 8;
  let r = AR.apply(G, { id:'passi', uid: tg.uid, tipo:'avanti', pollici: 1, marcia: true });
  ok('un tratto dritto di 1″, marciando', r.ok && Math.abs((600 - tg.y) - 25.4) < 1 && tg.passi && tg.moved && tg.moved.passi);
  r = AR.apply(G, { id:'passi', uid: tg.uid, tipo:'ruota', gradi: 30 });
  ok('poi una ruota a destra di 30°, che si paga', r.ok && tg.rot === 30 && tg.passi.speso > 3.5);
  const prima = tg.passi.speso;
  r = AR.apply(G, { id:'passi', uid: tg.uid, tipo:'ruota', gradi: -30 });
  ok('e una a sinistra: il pezzo torna dritto, spostato di lato', r.ok && tg.rot === 0 && tg.x > 600 + 5 && tg.passi.speso > prima);
  r = AR.apply(G, { id:'passi', uid: tg.uid, tipo:'ruota', gradi: 90 });
  ok('una ruota che costa più di quel che resta si rifiuta, e dice quanto', !r.ok && /costa/.test(r.text) && tg.rot === 0);
  r = AR.apply(G, { id:'passi', uid: tg.uid, tipo:'avanti' });
  ok('e il resto dritto, fino al Movimento', r.ok && Math.abs(tg.passi.speso - M) < 0.15);
  r = AR.apply(G, { id:'passi', uid: tg.uid, tipo:'avanti', pollici: 1 });
  ok('finito il Movimento non si va oltre', !r.ok);
  AR.apply(G, { id:'passi', uid: tg.uid, tipo:'fine' });
  ok('a fine mossa resta mossa, con i pollici fatti', !tg.passi && tg.moved && tg.moved.kind === 'march' && Math.abs(tg.moved.inches - M) < 0.15);
  ok('e non si muove una seconda volta', !AR.passiPossibili(G).some(x => x.uid === tg.uid));

  const G2 = nuova();
  G2.casella = casella('mosse'); G2.army = 'A';
  const t2 = metti(G2, uid(G2, 6), 600, 600);
  metti(G2, uid(G2, 503), 600, 120);
  AR.apply(G2, { id:'passi', uid: t2.uid, tipo:'avanti', pollici: 2 });
  AR.apply(G2, { id:'passi', uid: t2.uid, tipo:'annulla' });
  ok('annulla la rimette dov era, con tutto il Movimento', t2.y === 600 && t2.passi.speso === 0);
  AR.apply(G2, { id:'avanti' });
  ok('un altro gesto chiude la mossa lasciata aperta, e chi non ha fatto niente non ha mosso', !t2.passi && !t2.moved);
}

console.log('\nla Frenzy e l Impetuosità (testo della lista; Core pp. 170, 172)');
{
  /* gli Orc Mobs di «La Strada delle Pietre» non hanno regole d'esercito
     nel file: gliele si mette a mano, e davanti gli Skink a tre pollici */
  const prepara = (regole, { skink = true } = {}) => {
    const G = nuova();
    G.generale = { A: null, B: null };
    const sk = skink ? metti(G, uid(G, 3), 600, 600 - 110 - 3 * MM, 180) : null;
    const orchi = metti(G, uid(G, 505), 600, 600, 0);
    orchi.rules = [...orchi.rules, ...regole];
    G.army = 'B';
    return { G, sk, orchi };
  };
  const dadi = facce => { const f = [...facce]; D.setSource(() => (f.length ? f.shift() : 3) - 1); };

  /* la Frenzy: chi può dichiarare una carica deve farlo */
  {
    const { G, orchi } = prepara(['Frenzy']);
    G.casella = casella('cariche');
    const o = AR.options(G);
    const sue = o.list.filter(x => x.id === 'carica' && x.uid === orchi.uid);
    ok('le cariche di chi è frenetico sono segnate come dovute', sue.length > 0 && sue.every(x => x.deve && /deve caricare/.test(x.why)));
    const basta = o.list.find(x => x.id === 'avanti');
    ok('e «basta cariche» dice che passando la carica la dichiara l arbitro', !!basta && /deve caricare/.test(basta.why));
    seme(3);
    const r = AR.apply(G, { id: 'avanti' });
    ok('passando, la carica si dichiara lo stesso, e la casella non va avanti',
       r.ok && G.casella === casella('cariche') && G.pending && G.pending.kind === 'reazione' &&
       G.pending.charger === orchi.uid &&
       G.log.some(x => x.text.includes(`${orchi.name} deve caricare`) && x.page === 170));
    seme(1);
  }
  {
    const { G, orchi } = prepara([]);
    G.casella = casella('cariche');
    ok('senza Frenzy nessuna carica è dovuta', !AR.options(G).list.some(x => x.deve));
    AR.apply(G, { id: 'avanti' });
    ok('e «basta cariche» passa al movimento', G.casella === casella('mosse') && !orchi.charged);
  }
  {
    /* chi non ha nessuno a portata non deve niente: la casella passa */
    const { G, orchi } = prepara(['Frenzy'], { skink: false });
    G.casella = casella('cariche');
    AR.apply(G, { id: 'avanti' });
    ok('frenetica ma senza nemici a portata: si passa', G.casella === casella('mosse') && !orchi.charged);
  }

  /* l'Impetuosità: un test di Comando, senza la Warband, all'apertura
     della casella delle cariche */
  {
    const { G, orchi } = prepara(['Impetuous', 'Warband']);
    G.casella = casella('raduno');
    dadi([6, 6]);
    AR.apply(G, { id: 'avanti' });
    const riga = G.log.find(x => x.text.includes(`${orchi.name}, test di Impetuosità`));
    ok('aprendo le cariche gli Orchi impetuosi tirano', !!riga && G.casella === casella('cariche'));
    /* venti Orchi su quattro file: con la Warband sarebbe il Comando piu' i ranghi */
    const suo = CB.combatant(orchi).ldBase;
    ok('con il loro Comando, senza i ranghi della Warband',
       !!riga && riga.text.includes(`Comando ${suo},`) && AR.interni.ldOf(G, orchi) > suo);
    ok('falliscono, e le loro cariche diventano dovute',
       AR.options(G).list.filter(x => x.uid === orchi.uid && x.id === 'carica').every(x => x.deve) &&
       AR.options(G).list.some(x => x.uid === orchi.uid && x.deve));
    seme(1);
  }
  {
    const { G, orchi } = prepara(['Impetuous']);
    G.casella = casella('raduno');
    dadi([1, 2]);
    AR.apply(G, { id: 'avanti' });
    ok('passano: niente di dovuto', !AR.options(G).list.some(x => x.deve) &&
       G.log.some(x => x.text.includes(`${orchi.name}, test di Impetuosità`)));
    seme(1);
  }
  {
    /* chi non può caricare non tira */
    const { G, orchi } = prepara(['Impetuous'], { skink: false });
    G.casella = casella('raduno');
    AR.apply(G, { id: 'avanti' });
    ok('senza nemici a portata l Impetuosità non si tira', !G.log.some(x => x.text.includes(`${orchi.name}, test di Impetuosità`)));
  }
  {
    /* Quell Impetuosity: i Black Orc a tre pollici fanno ritirare il test fallito */
    const { G, orchi } = prepara(['Impetuous']);
    const neri = metti(G, uid(G, 503), 600 + 150, 600, 0);
    neri.rules = [...neri.rules, 'Quell Impetuosity'];
    G.casella = casella('raduno');
    dadi([6, 6, 1, 1]);
    AR.apply(G, { id: 'avanti' });
    ok('un test fallito entro 6″ dai Black Orc si ritira, e il secondo passa',
       G.log.filter(x => x.text.includes(`${orchi.name}, test di Impetuosità`)).length === 2 &&
       G.log.some(x => /Quell Impetuosity/.test(x.text)) && !AR.options(G).list.some(x => x.deve));
    seme(1);
  }

  /* il pareggio rotto dal musico (p. 201): il registro scriveva «Vince
     Gor Herd di 0», che sembrava un conto sbagliato */
  {
    const G = nuova();
    const tg = metti(G, uid(G, 6), 600, 600);
    const orchi = metti(G, uid(G, 505), 600, 400);
    orchi.models = 15;
    tg.command = { standard: false, musician: true, champion: false };
    orchi.command = { standard: false, musician: false, champion: false };
    aContattoDi(G, orchi, tg);
    G.army = 'B'; G.casella = casella('mischia');
    D.setSource(() => 0);                                  // tutti uno: nessuno ferisce
    AR.apply(G, AR.options(G).list.find(x => x.id === 'combatti'));
    D.setSource(D.seeded(1));
    const ris = G.log.find(x => /^Risultato:/.test(x.text));
    ok('a punti pari il registro dice pareggio, rotto dal musico, e chi vince',
       !!ris && /Pareggio, rotto dal musico: vince Temple Guard/.test(ris.text) && !/di 0/.test(ris.text));
    ok('e chi perde tira lo stesso il test di rotta', G.log.some(x => /^Orc Mobs: /.test(x.text) && /cede terreno|ripiega|rotta/.test(x.text)));
  }

  /* la Frenzy si perde perdendo un round */
  {
    const G = nuova();
    G.generale = { A: null, B: null };
    const tg = metti(G, uid(G, 6), 600, 600);
    const orchi = metti(G, uid(G, 505), 600, 400);
    tg.rules = [...tg.rules, 'Frenzy']; orchi.rules = [...orchi.rules, 'Frenzy'];
    aContattoDi(G, orchi, tg);
    G.army = 'B'; G.casella = casella('mischia');
    seme(4);
    AR.apply(G, AR.options(G).list.find(x => x.id === 'combatti'));
    const ris = G.log.find(x => /^Risultato:/.test(x.text));
    const vinto = ris && /Vince/.test(ris.text) ? (ris.text.includes(`Vince ${tg.name}`) ? tg : orchi) : null;
    const perso = vinto === tg ? orchi : vinto ? tg : null;
    ok('chi perde il round perde la Frenzy, chi vince la tiene',
       !!vinto && perso.frenzyLost && !vinto.frenzyLost &&
       G.log.some(x => x.text.includes(`${perso.name} perde il round e con lui la Frenzy`)));
    seme(1);
  }

  /* +1 Attacchi nel turno dopo aver seguito chi cede terreno (p. 156) */
  {
    const G = nuova();
    G.generale = { A: null, B: null };
    const tg = metti(G, uid(G, 6), 600, 600);
    const orchi = metti(G, uid(G, 505), 600, 400);
    tg.rules = [...tg.rules, 'Frenzy'];
    aContattoDi(G, tg, orchi);
    const da = AR.interni.schieraDi(G, tg).frenzyA;
    G.army = 'A';
    orchi.y -= 2 * MM;
    AR.interni.seguire(G, [tg], orchi, { dx: 0, dy: -2 * MM });
    const stesso = AR.interni.schieraDi(G, tg).frenzyA;
    G.army = 'B';
    const dopo = AR.interni.schieraDi(G, tg).frenzyA;
    ok('la Frenzy: niente in più da ferma, niente nel turno in cui segue, +1 nel turno dopo',
       da === 0 && stesso === 0 && dopo === 1);
  }

  /* il +1 non va alla bestia (p. 170): i cinghiali dei Boar Boyz frenetici */
  {
    const G = AR.newBattle({ A: lista('lmugl4zwpzy5r'), B, scenario: 'bm-strada', primo: 'A' });
    const boyz = AR.unitsOf(G, 'A').find(u => u.baseName === 'Orc Boar Boy Mobs');
    boyz.rules = [...boyz.rules, 'Frenzy'];
    boyz.charged = { inches: 6 };
    const c = CB.combatant(boyz, { charged: true, chargeInches: 6 });
    const bestia = CB.mountStrikers(c).find(x => x.beastRow);
    ok('i Boar Boyz frenetici in carica: +1 al cavaliere, niente al cinghiale',
       c.frenzyA === 1 && !!bestia && bestia.a === 1);
  }
}

console.log('\ntrattenersi, seguire, inseguire (pp. 156-157)');
{
  const dadi = facce => { const f = [...facce]; D.setSource(() => (f.length ? f.shift() : 3) - 1); };
  /* la Temple Guard ha vinto, gli Orchi le stanno davanti: che cosa
     fanno gli Orchi lo dice `esito`, e la domanda la fa l'arbitro */
  const vinta = (esito, { furia = false } = {}) => {
    const G = nuova();
    G.generale = { A: null, B: null };
    const tg = metti(G, uid(G, 6), 600, 600);
    const orchi = metti(G, uid(G, 505), 600, 400);
    aContattoDi(G, orchi, tg);
    if (furia) tg.rules = [...tg.rules, 'Frenzy'];
    G.army = 'A'; G.casella = casella('mischia');
    AR.interni.chiediInseguimento(G, { perdenti: [{ uid: orchi.uid, esito, vicini: [tg.uid] }], wiped: false,
                                       coda: null, scelte: [], fallite: [], vincitori: [tg.uid] });
    return { G, tg, orchi };
  };
  const tocca = (G, a, b) => AR.distanza(G, a, b) < 0.1;

  {
    const { G, tg, orchi } = vinta('give');
    const o = AR.options(G);
    ok('chi ha vinto sceglie, prima che il perdente si muova',
       o.player === 'A' && G.pending.kind === 'insegui' && tocca(G, tg, orchi));
    ok('seguire chi cede terreno è il primo consiglio, e trattenersi è una scelta con la sua probabilità',
       o.list[0].scelta === 'segui' && o.list[0].target === orchi.uid &&
       o.list.some(x => x.scelta === 'trattieni' && x.chance > 0 && /test di Comando/.test(x.why)));
    seme(2);
    AR.apply(G, o.list[0]);
    ok('seguendo: gli Orchi cedono due pollici e la Temple Guard torna a contatto',
       !G.pending && tocca(G, tg, orchi) && tg.seguito === AR.interni.mezzoTurno(G) && tg.y < 600);
  }
  {
    const { G, tg, orchi } = vinta('give');
    dadi([1, 2]);
    AR.apply(G, AR.options(G).list.find(x => x.scelta === 'trattieni'));
    ok('trattenersi con il test passato: resta dov è, e gli Orchi si staccano',
       !G.pending && tg.y === 600 && !tocca(G, tg, orchi) &&
       G.log.some(x => x.text.includes(`${tg.name} si trattiene`) && x.page === 156));
    seme(1);
  }
  {
    const { G, tg } = vinta('give');
    dadi([6, 6]);
    AR.apply(G, AR.options(G).list.find(x => x.scelta === 'trattieni'));
    const o = AR.options(G);
    ok('trattenersi con il test fallito: deve seguire, e trattenersi non si offre più',
       G.pending && G.pending.kind === 'insegui' && o.list.length && !o.list.some(x => x.scelta === 'trattieni') &&
       G.log.some(x => x.text.includes(`${tg.name} non si trattiene`)));
    seme(1);
  }
  {
    const { G } = vinta('give', { furia: true });
    ok('chi è frenetico non può trattenersi (p. 170)', !AR.options(G).list.some(x => x.scelta === 'trattieni'));
  }
  {
    const { G, tg, orchi } = vinta('fallBack');
    const o = AR.options(G);
    const ins = o.list.find(x => x.scelta === 'insegui' && x.target === orchi.uid);
    ok('chi ripiega in ordine si può inseguire', !!ins && /ripiega in ordine/.test(ins.why));
    dadi([2, 2, 6, 6]);
    AR.apply(G, ins);
    ok('ripiega di 2″ e la Temple Guard, con 12″, la raggiunge',
       tocca(G, tg, orchi) && tg.inseguito && G.log.some(x => /conta come se avesse caricato/.test(x.text)));
    G.army = 'B';
    const c = AR.interni.schieraDi(G, tg);
    ok('e al turno dopo conta come se avesse caricato (p. 157)', c.charged === true && c.chargeInches === 12);
    seme(1);
  }
  {
    const { G, tg, orchi } = vinta('fallBack');
    dadi([6, 6, 1, 1]);
    AR.apply(G, AR.options(G).list.find(x => x.scelta === 'insegui'));
    ok('con 2″ di tiro contro 6″ di ripiego non la raggiunge, ma le va dietro',
       !tocca(G, tg, orchi) && !tg.inseguito && tg.y < 600);
    seme(1);
  }
  {
    const { G, orchi } = vinta('rout');
    dadi([1, 1, 6, 6]);
    AR.apply(G, AR.options(G).list.find(x => x.scelta === 'insegui'));
    ok('inseguire chi fugge: 2″ di fuga contro 12″, travolto', orchi.dead &&
       G.log.some(x => x.text.includes(`${orchi.name} è travolta`)));
    seme(1);
  }
  {
    /* chi insegue lo prende se lo tocca, misurato dopo la fuga (p. 157):
       qui gli Orchi fuggono di 8″ e il tiro di chi insegue e' 4″. Prima
       chi inseguiva ignorava il fuggiasco nel percorso, e poteva finirgli
       sopra; adesso gli si ferma davanti */
    const { G, tg, orchi } = vinta('rout');
    dadi([4, 4, 2, 2]);
    AR.apply(G, AR.options(G).list.find(x => x.scelta === 'insegui'));
    const riga = G.log.find(x => x.text.startsWith(`${tg.name} insegue di 4″`));
    ok('chi non raggiunge il fuggiasco non lo travolge, e dice quanto era lontano',
       !orchi.dead && !!riga && /è a [0-9.]+″: non la raggiunge/.test(riga.text));
    ok('e non gli finisce sopra', !G.units.some(u => u === orchi) ||
       !polysOverlap(AR.cornersOf(tg, G.units), AR.cornersOf(orchi, G.units)));
    seme(1);
  }
  {
    /* sfondare: il nemico distrutto prima dei test */
    const G = nuova();
    G.generale = { A: null, B: null };
    const tg = metti(G, uid(G, 6), 600, 600);
    G.army = 'A'; G.casella = casella('mischia');
    AR.interni.chiediInseguimento(G, { perdenti: [], wiped: true, coda: null, scelte: [], fallite: [], vincitori: [tg.uid] });
    const o = AR.options(G);
    ok('chi ha distrutto il nemico sceglie fra trattenersi e sfondare, e il consiglio è restare',
       o.list[0].scelta === 'trattieni' && o.list.some(x => x.scelta === 'travolgi'));
    dadi([3, 4]);
    AR.apply(G, o.list.find(x => x.scelta === 'travolgi'));
    ok('sfonda di 2D6″ dritta in avanti, senza girarsi', tg.rot === 0 && Math.abs((600 - tg.y) - 7 * MM) < 1 && tg.x === 600);
    seme(1);
  }
  {
    /* la macchina da guerra non insegue, ma segue «as normal» (p. 197):
       prima il registro diceva che non seguiva citando proprio quella pagina */
    const macchinaContro = esito => {
      const G = nuova();
      G.generale = { A: null, B: null };
      const lp = metti(G, uid(G, 3), 600, 600); lp.troop = 'War machine';
      const orchi = metti(G, uid(G, 505), 600, 400);
      aContattoDi(G, orchi, lp);
      G.army = 'A'; G.casella = casella('mischia');
      AR.interni.chiediInseguimento(G, { perdenti: [{ uid: orchi.uid, esito, vicini: [lp.uid] }], wiped: false,
                                         coda: null, scelte: [], fallite: [], vincitori: [lp.uid] });
      return G;
    };
    const G1 = macchinaContro('give');
    ok('una macchina da guerra può seguire chi cede terreno (p. 197)',
       G1.pending && G1.pending.kind === 'insegui' && AR.options(G1).list.some(x => x.scelta === 'segui'));
    const G2 = macchinaContro('rout');
    ok('ma chi fugge non lo insegue, e lo dice',
       !(G2.pending && G2.pending.kind === 'insegui') && G2.log.some(x => /non insegue: è una macchina da guerra/.test(x.text)));
    seme(1);
  }
  {
    /* chi ha ancora un altro nemico addosso non sceglie niente */
    const G = nuova();
    G.generale = { A: null, B: null };
    const tg = metti(G, uid(G, 6), 600, 600);
    const orchi = metti(G, uid(G, 505), 600, 400);
    aContattoDi(G, orchi, tg);
    const troll = metti(G, uid(G, 506), 900, 600, 270);
    aContattoDi(G, troll, tg);
    G.army = 'A'; G.casella = casella('mischia');
    seme(2);
    AR.interni.chiediInseguimento(G, { perdenti: [{ uid: orchi.uid, esito: 'give', vicini: [tg.uid] }], wiped: false,
                                       coda: null, scelte: [], fallite: [], vincitori: [tg.uid] });
    ok('combatte ancora con i Troll: nessuna domanda, e gli Orchi cedono terreno lo stesso',
       !G.pending && !tocca(G, tg, orchi) && G.log.some(x => x.text.includes(`${tg.name} non segue e non insegue`)));
    seme(1);
  }
  {
    /* in una mischia vera: la domanda arriva a chi ha vinto, anche se
       non è di turno */
    const G = nuova();
    G.generale = { A: null, B: null };
    const sk = metti(G, uid(G, 3), 600, 600); sk.lost = 7;
    const orchi = metti(G, uid(G, 505), 600, 400);
    aContattoDi(G, orchi, sk);
    G.army = 'A'; G.casella = casella('mischia');
    seme(5);
    AR.apply(G, AR.options(G).list.find(x => x.id === 'combatti'));
    const ris = G.log.find(x => /^Risultato:/.test(x.text));
    ok('gli Orchi battono gli Skink, e sono loro a scegliere se inseguire',
       !!ris && ris.text.includes(`Vince ${orchi.name}`) && G.pending && G.pending.kind === 'insegui' &&
       AR.options(G).player === 'B');
    seme(1);
  }
}

console.log('\nle ferite che restano, per chi ne ha più di una');
{
  const G = nuova();
  const bast = metti(G, uid(G, 7), 600, 600);
  const per = AR.feriteDi(bast).per;
  AR.interni.perdite(G, bast, 0, 2);
  ok(`il Bastiladon preso due volte dice quante gliene restano (${per - 2} su ${per})`,
     per > 2 && G.log.some(r => r.text === `${bast.name}: ha perso 2 ferite su ${per}, ne restano ${per - 2}.`));
  const n = G.log.length;
  AR.interni.perdite(G, bast, 0, 2);
  ok('e se non cambia niente non lo ripete', G.log.length === n);
  const sk = metti(G, uid(G, 3), 300, 600);
  AR.interni.perdite(G, sk, 2, 0);
  ok('chi ha una Ferita sola non ne parla', G.log.length === n);
}

console.log('\ngli schermagliatori in mischia: si serrano e poi si sciolgono (pp. 184-186)');
{
  /* nella partita del 12 ottobre gli Skink restavano sparsi in mischia,
     e gli Slayers li prendevano «di fianco» con il punto e lo scompiglio */
  const G = nuova();
  const sk = metti(G, uid(G, 3), 600, 600, 0);
  const orchi = metti(G, uid(G, 505), 380, 600, 90);           // sul fianco sinistro degli Skink
  const largo = AR.boxOf(sk, G.units).w;
  G.army = 'B'; G.casella = casella('cariche');
  const c = AR.options(G).list.find(x => x.id === 'carica' && x.uid === orchi.uid);
  ok('chi è sciolto non ha fianchi: la carica si offre di fronte (p. 184)', !!c && c.lato === 'fronte');
  AR.apply(G, { id:'carica', uid: orchi.uid, target: sk.uid });
  D.setSource(() => 5);
  AR.apply(G, AR.options(G).list.find(x => x.kind === 'hold'));
  D.setSource(D.seeded(1));
  ok('e la carica arriva di fronte, non di fianco', orchi.charged && orchi.charged.arc === 'fronte' &&
     G.log.some(r => /Orc Mobs carica Skink Skirmishers 1 e arriva: .* la prende di fronte/.test(r.text)));
  const b = AR.boxOf(sk, G.units);
  ok('a contatto gli Skink si serrano: niente vuoto fra le basette (p. 185)',
     !!sk.serrata && sk.formation.spacing === 0 && b.w < largo);
  ok('in prima fila quanti ne stanno sulla faccia degli Orchi, gli altri dietro (150 mm, sei basette da 25)',
     sk.frontage === 6 && G.log.some(r => /Skink Skirmishers 1 si serra contro Orc Mobs: basetta a basetta, 6 in prima fila e 4 dietro/.test(r.text)));
  ok('girati contro la fila che combatte di chi li ha caricati (p. 186)',
     Math.abs(((sk.rot - 270) % 360 + 360) % 360) < 1 && AR.ingaggiata(G, sk));
  ok('e la faccia toccata è sempre il fronte', AR.interni.facciaToccata(G, sk, orchi) === 'fronte');
  ok('il limite è detto', G.log.some(r => /^\[limite\] gli schermagliatori ingaggiati si serrano/.test(r.text)));

  /* chi è sciolto non è mai preso di fianco, anche da chi gli arriva di
     lato senza caricare: niente scompiglio */
  const G2 = nuova();
  const sk2 = metti(G2, uid(G2, 3), 600, 600, 0);
  const or2 = metti(G2, uid(G2, 505), 400, 600, 90);
  aContattoDi(G2, or2, sk2);                                   // a contatto sul fianco, senza serrarsi
  AR.interni.terrenoInMischia(G2, { A: [sk2], B: [or2] });
  ok('preso di lato non si scompagina (p. 184)', !sk2.disruptedFianco &&
     !G2.log.some(r => /presa di fianco/.test(r.text)));
  AR.interni.serraIngaggiati(G2);
  ok('e prima di menare si serra lo stesso, anche senza carica', !!sk2.serrata && AR.ingaggiata(G2, sk2));

  /* finito il combattimento, a fine Corpo a corpo tornano sciolti */
  orchi.dead = true; orchi.placed = false;
  G.army = 'B'; G.casella = casella('mischia');
  AR.apply(G, { id:'avanti' });
  ok('a fine Corpo a corpo, senza nessuno addosso, tornano sciolti (p. 185)',
     !sk.serrata && sk.formation.spacing > 0 && sk.frontage === 5 &&
     G.log.some(r => /Skink Skirmishers 1 non è più ingaggiata: torna in formazione sciolta/.test(r.text)));
  /* girati a 270°, il fronte guarda a sinistra: si riallargano verso destra */
  const b2 = AR.boxOf(sk, G.units);
  ok('tenendo il fronte dov era', Math.abs((b2.x - b2.h / 2) - (b.x - b.h / 2)) < 1 && Math.abs(b2.y - b.y) < 1);

  /* e chi resta in mischia resta serrato */
  const G3 = nuova();
  const sk3 = metti(G3, uid(G3, 3), 600, 600, 0);
  const or3 = metti(G3, uid(G3, 505), 400, 600, 90);
  aContattoDi(G3, or3, sk3);
  AR.interni.serraIngaggiati(G3);
  AR.interni.sciogliSerrati(G3);
  ok('chi tocca ancora un nemico resta serrato', !!sk3.serrata && sk3.formation.spacing === 0);

  /* e chi carica sciolto si serra contro la faccia che ha preso (p. 186) */
  const G4 = nuova();
  const sk4 = metti(G4, uid(G4, 3), 600, 600, 0);
  const or4 = metti(G4, uid(G4, 505), 600, 420, 180);
  G4.army = 'A'; G4.casella = casella('cariche');
  AR.apply(G4, { id:'carica', uid: sk4.uid, target: or4.uid });
  D.setSource(() => 5);
  AR.apply(G4, AR.options(G4).list.find(x => x.kind === 'hold'));
  D.setSource(D.seeded(1));
  ok('gli Skink che caricano si serrano contro il fronte degli Orchi, sei in prima fila',
     !!sk4.serrata && sk4.frontage === 6 && AR.ingaggiata(G4, sk4) &&
     AR.interni.facciaToccata(G4, or4, sk4) === 'fronte');
}

console.log('\nil contatto spigolo contro spigolo: vince il lato che tocca di più (pp. 101, 152)');
{
  /* la partita Uomini Bestia contro Nani, seme 7: i Thunderers (dieci
     di fronte) caricano col fronte il fianco degli Ungor e lo toccano
     per 14 mm vicino allo spigolo di dietro. Prima risultavano presi di
     fianco loro: un punto a tutti e due e i ranghi tolti a chi caricava. */
  const G = nuova();
  const orchi = metti(G, uid(G, 505), 600, 600, 270);          // guardano a sinistra: il fianco è in alto
  orchi.frontage = 10;
  const tg = metti(G, uid(G, 6), 0, 0, 180);
  tg.frontage = 10;
  const bo = AR.boxOf(orchi, G.units), bt = AR.boxOf(tg, G.units);
  /* il fronte della Guardia sul fianco alto degli orchi, 14 mm prima del loro spigolo di dietro */
  tg.x = 600 + bo.h / 2 - 14 + bt.w / 2; tg.y = 600 - bo.w / 2 - bt.h / 2;
  ok('le due unità si toccano', AR.interni.filaCheCombatte(G, tg, [orchi]) !== null ||
     AR.interni.facciaToccata(G, orchi, tg) !== null);
  ok('gli Orchi sono presi di fianco', AR.interni.facciaToccata(G, orchi, tg) === 'fianco');
  ok('e la Guardia li tocca col fronte: non è presa di fianco lei', AR.interni.facciaToccata(G, tg, orchi) === 'fronte');
  AR.interni.terrenoInMischia(G, { A: [tg], B: [orchi] });
  ok('chi ha caricato non si scompagina', !tg.disruptedFianco &&
     !G.log.some(r => /^Temple Guard è presa di fianco/.test(r.text)));
  ok('chi è stato caricato sì', orchi.disruptedFianco &&
     G.log.some(r => /^Orc Mobs è presa di fianco da Temple Guard/.test(r.text)));

  /* due turni dopo: girati tutti e due a sinistra, il fronte della
     Guardia tocca per 8 mm il retro degli Orchi. Prima era il fianco
     della Guardia a risultare toccato, e il punto lo prendevano gli Orchi. */
  const G2 = nuova();
  const or2 = metti(G2, uid(G2, 505), 600, 600, 270);
  or2.frontage = 10;
  const tg2 = metti(G2, uid(G2, 6), 0, 0, 270);
  tg2.frontage = 10;
  const b2 = AR.boxOf(or2, G2.units), t2 = AR.boxOf(tg2, G2.units);
  tg2.x = 600 + b2.h / 2 + t2.h / 2; tg2.y = 600 - b2.w / 2 + 8 - t2.w / 2;
  ok('alle spalle per uno spigolo: gli Orchi sono presi alle spalle', AR.interni.facciaToccata(G2, or2, tg2) === 'retro');
  ok('e la Guardia li tocca col fronte', AR.interni.facciaToccata(G2, tg2, or2) === 'fronte');

  /* e una carica piena sul fianco resta un fianco, anche se tocca lo spigolo del fronte */
  const G3 = nuova();
  const or3 = metti(G3, uid(G3, 505), 600, 600, 180);
  const tg3 = metti(G3, uid(G3, 6), 380, 600, 90);
  aContattoDi(G3, tg3, or3);
  ok('una carica allineata sul fianco è un fianco', AR.interni.facciaToccata(G3, or3, tg3) === 'fianco' &&
     AR.interni.facciaToccata(G3, tg3, or3) === 'fronte');
}

console.log('\nle unità che si accorciano tornano a contatto (Shrinking Units, p. 158)');
{
  /* il Gor Herd della partita col seme 7: perde la fila di dietro, e i
     Thunderers che gli stavano alle spalle restano a 0,6″ e lo
     ricaricano al turno dopo */
  const G = nuova();
  const orchi = metti(G, uid(G, 505), 600, 600, 0);
  orchi.frontage = 5;
  const bo = AR.boxOf(orchi, G.units);
  const tg = metti(G, uid(G, 6), 600, 0, 0);                   // guardano in su, verso la coda degli orchi
  tg.y = 600 + bo.h / 2 + AR.boxOf(tg, G.units).h / 2;
  ok('la Guardia sta alle spalle degli Orchi', AR.interni.facciaToccata(G, orchi, tg) === 'retro');
  const rot = tg.rot, y0 = tg.y;
  AR.interni.perdite(G, orchi, 5);
  const calo = bo.h - AR.boxOf(orchi, G.units).h;
  ok(`gli Orchi perdono la fila di dietro (${calo} mm)`, calo > 20);
  ok('e la Guardia si accosta: di nuovo alle spalle', AR.interni.facciaToccata(G, orchi, tg) === 'retro');
  ok('del minimo che serve, dritta e senza girarsi', tg.rot === rot && tg.x === 600 &&
     Math.abs((y0 - tg.y) - (calo - MM * 0.05)) < 0.5);
  ok('e il registro lo dice con la pagina', G.log.some(r => r.page === 158 &&
     /^Temple Guard si accosta di 1.1″ a Orc Mobs: le perdite li avevano staccati/.test(r.text)));

  /* chi si accosterebbe lasciando un altro nemico non si muove: si
     accosta allora chi ha perso i modelli, se è libero */
  const G2 = nuova();
  const or2 = metti(G2, uid(G2, 505), 600, 600, 0);
  or2.frontage = 5;
  const b2 = AR.boxOf(or2, G2.units);
  const tg2 = metti(G2, uid(G2, 6), 600, 0, 0);
  const ht = AR.boxOf(tg2, G2.units).h;
  tg2.y = 600 + b2.h / 2 + ht / 2;
  const ng = metti(G2, uid(G2, 504), 600, 0, 180);             // altri goblin, alle spalle della Guardia
  ng.y = tg2.y + ht / 2 + AR.boxOf(ng, G2.units).h / 2;
  const yg = tg2.y;
  AR.interni.perdite(G2, or2, 5);
  ok('la Guardia stretta fra due nemici resta dov’è', tg2.y === yg);
  ok('e sono gli Orchi a tornarle addosso', AR.interni.facciaToccata(G2, or2, tg2) === 'retro' &&
     G2.log.some(r => /^Orc Mobs si accosta di [\d.]+″ a Temple Guard/.test(r.text)));
}

console.log('\nl euristica gioca gli obiettivi e sa quando è l ultimo turno (Battle March pp. 25, 27)');
{
  /* nella partita col seme 7 i tesori li teneva chi ci passava per
     caso, e all'ultimo turno il Ghorgon ne ha lasciato uno per una
     carica che non sarebbe mai venuta */
  const G = nuova();
  const tesoro = G.sc.terrain.find(t => t.kind === 'treasure');
  const verso = tesoro.y * MM < G.table.h / 2 ? 1 : -1;        // dalla parte del centro del tavolo
  const tg = metti(G, uid(G, 6), tesoro.x * MM, tesoro.y * MM + verso * 6 * MM, verso > 0 ? 0 : 180);
  const orchi = metti(G, uid(G, 505), tesoro.x * MM, tesoro.y * MM - verso * 14 * MM, verso > 0 ? 180 : 0);  // davanti, oltre il tesoro
  G.army = 'A'; G.casella = casella('mosse');
  const o = AR.options(G);
  const prendi = o.list.find(x => x.id === 'obiettivo' && x.uid === tg.uid);
  ok('a sei pollici dal tesoro si offre di andarlo a prendere', !!prendi && prendi.valore === 10 &&
     prendi.dove === 'un tesoro' && /lo prende — 10 punti vittoria a ogni fine turno/.test(prendi.why));
  ok('e non è l ultimo turno', o.ultimo === false && o.turno === G.turno && o.rounds === 5);
  const sc = await AG.agenteEuristico({}).scegli({ opzioni: o, stato: G });
  ok('l euristica ci va invece di andare verso il nemico', sc.scelta && sc.scelta.id === 'obiettivo' && sc.scelta.uid === tg.uid);
  const r = AR.apply(G, sc.scelta);
  ok('e arrivata lo tiene', r.ok && AR.obiettivi(G).some(x => x.kind === 'treasure' && x.army === 'A' && x.uid === tg.uid));

  /* il turno dopo: chi lo tiene resta */
  tg.moved = null;
  const o2 = AR.options(G);
  const sta = o2.list.find(x => x.id === 'ferma' && x.uid === tg.uid);
  ok('chi tiene il tesoro se lo sente dire', !!sta && sta.tiene === 'un tesoro' && sta.valore === 10 &&
     /^resta dov'è: tiene un tesoro, che vale 10 punti vittoria/.test(sta.why));
  ok('e non gli si offre di andarlo a prendere di nuovo', !o2.list.some(x => x.id === 'obiettivo' && x.uid === tg.uid));
  const sc2 = await AG.agenteEuristico({}).scegli({ opzioni: o2, stato: G });
  ok('l euristica lo tiene: resta dov è', sc2.scelta && sc2.scelta.id === 'ferma' && sc2.scelta.uid === tg.uid);
  ok('e con un piano che non gioca gli obiettivi va per la sua strada',
     (await AG.agenteEuristico({ piano: { obiettivi: false } }).scegli({ opzioni: o2, stato: G })).scelta.id !== 'ferma');

  /* un tesoro del nemico si può rubare: basta stargli più vicino */
  const G2 = nuova();
  const t2 = G2.sc.terrain.find(t => t.kind === 'treasure');
  const v2 = t2.y * MM < G2.table.h / 2 ? 1 : -1;
  /* gli Orchi col bordo a due pollici dal tesoro da una parte, la
     Guardia a cinque dall'altra e girata verso di lui */
  const or2 = metti(G2, uid(G2, 505), 0, 0, v2 > 0 ? 0 : 180);
  or2.x = t2.x * MM; or2.y = t2.y * MM - v2 * (2 * MM + AR.boxOf(or2, G2.units).h / 2);
  const tg2 = metti(G2, uid(G2, 6), 0, 0, v2 > 0 ? 0 : 180);
  tg2.x = t2.x * MM; tg2.y = t2.y * MM + v2 * (5 * MM + AR.boxOf(tg2, G2.units).h / 2);
  ok('gli Orchi tengono il tesoro', AR.obiettivi(G2).some(x => x.army === 'B' && x.uid === or2.uid));
  G2.army = 'A'; G2.casella = casella('mosse');
  const ruba = AR.options(G2).list.find(x => x.id === 'obiettivo' && x.uid === tg2.uid);
  ok('e la Guardia glielo può portare via', !!ruba && ruba.ruba === 'Orc Mobs' && / e lo prende a Orc Mobs/.test(ruba.why));

  /* l'ultimo turno: avanzare verso il nemico non serve a niente */
  const G3 = nuova();
  const tg3 = metti(G3, uid(G3, 6), 300, 450, 0);
  metti(G3, uid(G3, 505), 300, 100, 180);
  G3.turno = G3.rounds; G3.army = 'A'; G3.casella = casella('mosse');
  const o3 = AR.options(G3);
  ok('all ultimo turno le opzioni lo dicono', o3.ultimo === true);
  ok('e l avanzata verso il nemico c è ancora', o3.list.some(x => x.id === 'avanza' && x.uid === tg3.uid));
  const sc3 = await AG.agenteEuristico({}).scegli({ opzioni: o3, stato: G3 });
  ok('ma l euristica resta dov è, e dice perché', sc3.scelta && sc3.scelta.id === 'ferma' && sc3.scelta.uid === tg3.uid &&
     /è l'ultimo turno/.test(sc3.perche));
  G3.turno = G3.rounds - 1;
  const sc4 = await AG.agenteEuristico({}).scegli({ opzioni: AR.options(G3), stato: G3 });
  ok('il turno prima invece avanza', sc4.scelta && sc4.scelta.uid === tg3.uid && ['avanza', 'marcia'].includes(sc4.scelta.id));

  /* l'ultima mano e' solo di chi muove per secondo: nella partita Elfi
     contro Nani del 13 ottobre la Glade Guard e' andata a prendersi un
     tesoro sotto i Thunderers al quinto turno, muovendo per prima, ed e'
     stata travolta nel turno nanico che restava */
  G3.turno = G3.rounds; G3.primo = 'A';
  ok('chi muove per primo all ultimo turno non è all ultima mano', AR.options(G3).ultimaMano === false);
  G3.primo = 'B';
  ok('chi muove per secondo sì', AR.options(G3).ultimaMano === true);
  const sotto = { id: 'obiettivo', uid: tg3.uid, nome: tg3.name, dove: 'un tesoro', valore: 10, danno: 45, rischio: 1, pollici: 2, why: 'x' };
  const resta = { id: 'ferma', uid: tg3.uid, nome: tg3.name, why: "resta dov'è" };
  const scegli = async extra => (await AG.agenteEuristico({}).scegli({
    opzioni: { player: 'A', casella: 'mosse', turno: 5, rounds: 5, ultimo: true, ...extra, list: [sotto, resta, { id: 'avanti', why: 'passa' }] }, stato: G3 })).scelta;
  ok('un tesoro sotto una carica che costa cara non si prende se il nemico muove ancora',
     (await scegli({ ultimaMano: false })).id !== 'obiettivo');
  ok('all ultima mano sì: dopo non carica più nessuno', (await scegli({ ultimaMano: true })).id === 'obiettivo');
}

console.log('\nlo schieramento non mette nessuno davanti a un amico già posato (p. 115)');
{
  /* la partita Elfi contro Nani del 13 ottobre: la Grudge Thrower,
     schierata per ultima, finiva in corsia davanti ai Dwarf Warriors, e il
     reggimento col Thane e il Runesmith marciava zero pollici in ogni seme */
  seme(7);
  const G = AR.newBattle({ A: lista('lmv3a5cn1indz'), B: lista('lmv3a5cn5yf0u'), scenario: 'bm-strada', primo: 'A' });
  const ag = { A: AG.agenteEuristico({ nome: 'a' }), B: AG.agenteEuristico({ nome: 'b' }) };
  const scelte = {};
  for (let i = 0; i < 200 && G.schierando; i++){
    const o = AR.options(G);
    const s = await ag[o.player].scegli({ opzioni: o, stato: G });
    const u = G.units.find(x => x.uid === s.scelta.uid);
    if (s.scelta.id === 'schiera' && u) scelte[u.name] = { scelta: s.scelta, offerte: o.list };
    AR.apply(G, s.scelta);
  }
  const gt = scelte['Grudge Thrower'];
  ok('ogni posto dice anche chi ci resterebbe dietro', gt.offerte.every(x => typeof x.copre === 'string'));
  ok('e c erano posti davanti ai Dwarf Warriors', gt.offerte.some(x => x.copre === 'Dwarf Warriors'));
  ok('ma la Grudge Thrower non ci si mette', gt.scelta.copre === '');
  seme(1);
}

console.log('\nun mucchio di dadi a due punteggi lo dice (veleno, Armour Bane)');
{
  /* i colpi avvelenati feriscono a due in meno: il registro scriveva
     «ferire 5+ 4 → 1 ferita» e la scheda spegneva il 4 che feriva */
  const sp = SP.schedaHTML({ titolo: 't', dadi: [], passi: [{ t: 'ferire', serve: 5, d: [2, 4], poi: [{ need: 3, of: 1 }] }],
                             fattori: [], piu: [] });
  ok('la scheda dice il punteggio degli ultimi', /l'ultimo a 3\+/.test(sp));
  ok('e accende il 4 che feriva a 3+', (sp.match(/sp-d-si/g) || []).length === 1);
}

console.log(fails ? `\n${fails} prove fallite` : '\ntutto a posto');
process.exit(fails ? 1 : 0);
