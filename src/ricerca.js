/* Schieramento Old World — chi guarda una mossa avanti, o un turno
 *
 * L'euristica (`agente.js`) decide una unita' alla volta con un elenco
 * di regole in fila: la prima che si applica vince. Non si chiede mai
 * «e poi?». Questo agente se lo chiede, per un passo solo, e con i
 * numeri che l'arbitro sa gia' fare:
 *
 *   LE CARICHE si decidono tutte insieme, come un problema di
 *     assegnazione. Per ogni coppia caricatore-bersaglio il guadagno e'
 *     quanto quella carica aggiunge a quelle gia' decise sullo stesso
 *     bersaglio (`scontroDiGruppo`: le ferite si sommano, ranghi e
 *     stendardo no, il fianco una volta per nemico, p. 153), pesato per
 *     la probabilita' che arrivi. Si prende la coppia che rende di piu',
 *     si ricalcola, e cosi' finche' qualcosa rende: e' l'algoritmo
 *     goloso per le funzioni a rendimenti decrescenti, e da' il secondo
 *     caricatore sul reggimento che il primo non basta a rompere invece
 *     di due cariche mediocri su due bersagli.
 *
 *   IL MOVIMENTO, IL TIRO E LE REAZIONI si provano. Per l'unita' che
 *     l'euristica muoverebbe, ogni mossa che l'arbitro le offre si
 *     applica su una copia della partita (`clona`), si lascia rispondere
 *     l'avversario se deve (una reazione alla carica), e la posizione
 *     che ne esce si misura con `valuta`: punteggio, ferite, mischie in
 *     corso e le cariche del turno che viene. Dove ci sono dadi — un
 *     tiro, un test di marcia, la reazione — si campionano poche volte
 *     su una sorgente a parte, e la media decide. La sorgente vera si
 *     rimette dopo: la partita tira gli stessi dadi con o senza chi ci
 *     pensa sopra.
 *
 *   LA MAGIA, solo con `incanta`: quale incantesimo e su quale bersaglio,
 *     provandoli riusciti e pesandoli per la probabilita' che riescano.
 *     Di suo e' spenta: sceglie bersagli piu' sensati da leggere, ma su
 *     864 partite (`tools/confronta-ia.mjs`) vince il 50%, e fra le due
 *     liste con piu' maghi il 42%.
 *
 *   TUTTO IL RESTO — schieramento, incantesimi, sfide — lo fa
 *     l'euristica.
 *
 * E' un passo solo, non una ricerca ad albero: una partita dura poco
 * meno di un secondo, e cento simulazioni per ogni decisione la
 * porterebbero a minuti. Il passo solo costa qualche decina di
 * valutazioni per turno, e la differenza con l'euristica la misura
 * `node tools/partita.mjs --partite N --specchio --ricerca x`.
 *
 * IL TURNO DOPO, solo con `orizzonte: "suo"`: la copia non si misura
 * appena l'avversario ha risposto, ma si gioca avanti — il resto del
 * nostro turno e tutto il suo, con l'euristica senza estro da tutte e
 * due le parti — finche' la mano torna a noi. Cosi' la mossa si paga
 * con la carica che subisce davvero e con la mischia che ne viene, non
 * con la stima di `valuta`. I dadi delle copie sono PER GESTO
 * (`D.seededPerGesto`): due mosse a confronto tirano gli stessi dadi per
 * la stessa carica e lo stesso colpo, anche se prima ne hanno pescati
 * un numero diverso; con un flusso solo il rumore di un turno intero
 * copriva la differenza fra le mosse (52%, +7 punti su 432 partite,
 * contro +58 con i dadi per gesto sugli stessi semi).
 * Misurato contro chi guarda un passo solo, `tools/confronta-ia.mjs`
 * su otto semi mai usati (3001-3008), 1728 partite: 52% (50-54%),
 * +23 punti (2…45). Costa: una partita passa da 5 a circa 60 secondi
 * per chi ci pensa, trecentoquaranta copie giocate a partita, da 170 ms
 * l'una. Di suo e' spento.
 *
 * Il «perche'» resta quello di un giocatore: la mossa scelta porta i
 * numeri che l'hanno fatta scegliere.
 */

import * as D from './dice.js';
import { agenteEuristico } from './agente.js';

const MOSSE = new Set(["avanza", "accosta", "marcia", "ferma", "aggira", "riforma", "gira", "indietro", "lato", "riordina"]);
const TIRI = new Set(["tira", "bombarda", "fulmina", "cannoneggia", "grappola", "fiamma"]);

export function agenteRicerca({ AR, base = null, nome = "ricerca", campioni = 3, soglia = 5, seme = 1,
                               avversario = null, pesi = AR.PESI, incanta = false,
                               orizzonte = 0 } = {}){
  const euristica = base || agenteEuristico({ nome: nome + " (euristica)" });
  /* chi risponde nelle copie: l'euristica, senza estro, per tutte e due
     le parti — il modello di un avversario ragionevole, non di uno bravo */
  const lui = avversario || agenteEuristico({ nome: "avversario immaginato" });
  let passo = 0;
  /* chi gioca nelle copie oltre la risposta: tutti e due senza estro,
     e non l'euristica vera, che dall'estro pescherebbe e cambierebbe
     le sue scelte della partita vera */
  const noiDopo = agenteEuristico({ nome: "noi immaginati" }), luiDopo = agenteEuristico({ nome: "lui immaginato" });

  /* il turno dopo: si gioca finche' la mano, passata all'avversario,
     torna a noi senza domande in sospeso. Il tetto ai passi e' una
     cintura: una partita intera ne fa qualche centinaio */
  async function giocaAvanti(T, me){
    let suo = T.army !== me;
    for (let i = 0; i < 3000 && !T.finita; i++){
      if (T.army !== me) suo = true;
      else if (suo && !T.pending) break;
      const o = AR.options(T);
      if (!o.list.length) break;
      const s = await (o.player === me ? noiDopo : luiDopo).scegli({ opzioni: o, stato: T });
      const m = s && s.scelta;
      if (!AR.apply(T, m).ok && m && m.id !== "avanti") AR.apply(T, { id: "avanti" });
      AR.controllaFine(T);
    }
  }

  /* una copia, la mossa, le risposte dell'avversario fino a quando la
     mano torna a noi (o la domanda in sospeso si chiude) */
  async function prova(S, mossa, me, k){
    const T = AR.clona(S);
    const r = AR.apply(T, mossa);
    if (!r.ok) return null;
    /* senza una domanda in sospeso non c'e' niente da aspettare: l'elenco
       delle mosse, che e' la meta' del tempo di una prova, non si fa */
    for (let i = 0; i < 12 && !T.finita && T.pending; i++){
      const o = AR.options(T);
      if (o.player === me) break;
      const s = await lui.scegli({ opzioni: o, stato: T });
      if (!s || !s.scelta || !AR.apply(T, s.scelta).ok) break;
    }
    if (orizzonte === "suo") await giocaAvanti(T, me);
    return AR.valuta(T, me, pesi);
  }

  /* la media su qualche dado finto; la sorgente vera si rimette sempre */
  async function media(S, mossa, me){
    const vera = D.getSource();
    const valori = [];
    try {
      for (let k = 0; k < campioni; k++){
        const sk = ((seme * 7919) ^ (passo * 104729) ^ (k * 1299709)) >>> 0 || 1;
        D.setSource(orizzonte ? D.seededPerGesto(sk) : D.seeded(sk));
        const v = await prova(S, mossa, me, k);
        if (v != null) valori.push(v);
      }
    } finally { D.setSource(vera); }
    return valori.length ? valori.reduce((s, v) => s + v, 0) / valori.length : null;
  }

  /* ---- la magia ----
     Che incantesimo, e su chi. Con i dadi veri tre lanci su cinque
     fallirebbero e la prova non direbbe niente: qui il lancio si fa
     riuscire (un 5 e un 6, che non sono ne' un fiasco ne' una
     perfezione), nessuno lo dissolve, e quello che rende in piu' della
     posizione di adesso si pesa per la probabilita' vera che l'opzione
     porta scritta. Chi dissolve dall'altra parte e' lo stesso per tutti
     gli incantesimi del turno, e nella scelta non conta. */
  function provaLancio(S, x, me, k){
    const T = AR.clona(S), r = D.seeded(((seme * 7919) ^ (passo * 104729) ^ (k * 1299709)) >>> 0 || 1);
    const primi = [4, 5];
    D.setSource(n => primi.length ? primi.shift() : r(n));
    if (!AR.apply(T, x).ok) return null;
    if (T.pending && T.pending.kind === "dissolvi") AR.apply(T, { id: "lascia" });
    return AR.valuta(T, me, pesi);
  }
  function scegliLancio(S, lista, me, suggerito, rSugg){
    const vera = D.getSource(), ora = AR.valuta(S, me, pesi), valutati = [];
    try {
      for (const x of lista){
        /* i colpi hanno i loro dadi, e si campionano; una benedizione o
           una maledizione fa sempre la stessa cosa */
        const volte = x.attesa > 0 ? campioni : 1, v = [];
        for (let k = 0; k < volte; k++){
          const y = provaLancio(S, x, me, k);
          if (y != null) v.push(y);
        }
        if (v.length) valutati.push({ x, v: x.chance * (v.reduce((a, b) => a + b, 0) / v.length - ora) });
      }
    } finally { D.setSource(vera); }
    valutati.sort((a, b) => b.v - a.v);
    const top = valutati[0], sugg = valutati.find(y => y.x === suggerito);
    /* se nessuno sposta niente si lancia quello dell'euristica: un
       incantesimo tentato non costa, e il fiasco e' uno su trentasei */
    if (!top || top.v < 1 || (sugg && top.v - sugg.v < 1)) return rSugg;
    return { scelta: top.x, perche: `${top.x.nome} lancia${top.x.contro ? " su " + top.x.contro : ""}: guardando un passo avanti rende ${Math.round(top.v)} punti` +
      (sugg ? `, contro ${Math.round(sugg.v)} di ${suggerito.contro || "quello di prima"}` : "") + ` — ${top.x.why}` };
  }

  /* ---- le cariche: l'assegnazione golosa ---- */
  function assegna(S, cariche){
    const gruppi = new Map(), prese = new Set(), piano = [];
    for (;;){
      let meglio = null;
      for (const c of cariche){
        if (prese.has(c.uid)) continue;
        const u = S.units.find(x => x.uid === c.uid), t = S.units.find(x => x.uid === c.target);
        if (!u || !t) continue;
        const G = gruppi.get(c.target) || [];
        const prima = G.length ? AR.scontroDiGruppo(S, G, t).valore : 0;
        /* come una carica che arriva: urto, Furious Charge, Choppas, e
           niente Press of Battle (`scontroAtteso`, «carica») */
        const dopo = AR.scontroDiGruppo(S, [...G, { u, lato: c.lato, carica: { inches: c.dist } }], t).valore;
        const guadagno = c.chance * (dopo - prima);
        if (!meglio || guadagno > meglio.guadagno) meglio = { c, u, guadagno, prima, dopo };
      }
      if (!meglio || meglio.guadagno < soglia) break;
      prese.add(meglio.c.uid);
      gruppi.set(meglio.c.target, [...(gruppi.get(meglio.c.target) || []), { u: meglio.u, lato: meglio.c.lato, carica: { inches: meglio.c.dist } }]);
      piano.push(meglio);
    }
    return piano;
  }

  return {
    nome, piano: euristica.piano,
    async scegli(ctx){
      const { opzioni: o, stato: S } = ctx;
      passo++;
      const l = o.list;
      if (!S || l.length < 2 || S.schierando || S.preparando) return euristica.scegli(ctx);
      const me = o.player;

      /* LE CARICHE */
      if (o.casella === "cariche" && !S.pending){
        const cariche = l.filter(x => x.id === "carica");
        if (!cariche.length) return euristica.scegli(ctx);
        const piano = assegna(S, cariche);
        /* chi deve caricare e non sta nel piano: lo sceglie l'euristica,
           che sa quale fra le sue rende di piu' */
        if (!piano.length && cariche.some(x => x.deve)) return euristica.scegli(ctx);
        if (!piano.length){
          const basta = l.find(x => x.id === "avanti");
          return { scelta: basta, perche: "nessuna carica rende abbastanza: " +
            cariche.slice(0, 2).map(c => `${c.nome} su ${c.contro} ${c.chance > 0 ? "arriva il " + Math.round(c.chance * 100) + "%" : ""} e renderebbe ${c.esito}`).join("; ") };
        }
        const p = piano[0];
        const insieme = piano.filter(x => x.c.target === p.c.target).length > 1;
        return { scelta: p.c, perche: `carico ${p.c.contro} con ${p.c.nome}: arriva il ${Math.round(p.c.chance * 100)}% e ` +
          (p.prima ? `aggiunge ${Math.round(p.dopo - p.prima)} punti a chi ci va già` : `vale ${Math.round(p.dopo)} punti al primo round`) +
          (insieme ? ", e non da sola: ci arriva in due" : "") + ` (${p.c.why})` };
      }

      /* LE REAZIONI */
      if (S.pending && S.pending.kind === "reazione"){
        return scegliProvando(S, l, me, ctx, "reagisce");
      }
      if (S.pending) return euristica.scegli(ctx);

      /* LA MAGIA: gli incantesimi del mago che l'euristica farebbe
         lanciare, su tutti i bersagli. Gli assalti no: si lanciano a
         mischia aperta, e li' decide il duello dei dadi */
      if (incanta && l.some(x => x.id === "lancia") && (o.casella === "congiura" || o.casella === "tiro")){
        const r = await euristica.scegli(ctx), x = r && r.scelta;
        if (x && x.id === "lancia"){
          const suoi = l.filter(y => y.id === "lancia" && y.uid === x.uid && y.chance >= 0.25);
          return suoi.length < 2 ? r : scegliLancio(S, suoi, me, x, r);
        }
      }

      /* IL MOVIMENTO E IL TIRO: le mosse dell'unita' che l'euristica
         muoverebbe, tutte, provate */
      if (o.casella === "mosse" || o.casella === "tiro"){
        const r = await euristica.scegli(ctx);
        const x = r && r.scelta;
        if (!x || x.id === "avanti" || x.uid == null) return r;
        /* chi resta fermo per non perdere il tiro di un'arma «o si muove o
           tira» non si rimette in discussione: `valuta` non sa del tiro
           che verra', e una posizione un poco migliore gli costerebbe il
           turno intero (la Grudge Thrower che avanzava e non sparava) */
        if (x.id === "ferma" && x.obbligato) return r;
        const tipo = o.casella === "mosse" ? MOSSE : TIRI;
        if (!tipo.has(x.id)) return r;
        const sue = l.filter(y => y.uid === x.uid && tipo.has(y.id));
        if (sue.length < 2) return r;
        return scegliProvando(S, sue, me, ctx, "", x, r);
      }
      return euristica.scegli(ctx);
    },
  };

  async function scegliProvando(S, lista, me, ctx, verbo, suggerita = null, rSugg = null){
    const valutate = [];
    for (const m of lista){
      const v = await media(S, m, me);
      if (v != null) valutate.push({ m, v });
    }
    if (!valutate.length) return rSugg || euristica.scegli(ctx);
    valutate.sort((a, b) => b.v - a.v);
    const top = valutate[0];
    /* a parita' (meno di un punto) si tiene quella dell'euristica: la
       ricerca cambia idea solo quando i numeri lo dicono */
    const sugg = suggerita && valutate.find(x => x.m === suggerita);
    if (sugg && top.v - sugg.v < 1) return { ...rSugg, perche: rSugg.perche + ` [guardando avanti: ${Math.round(sugg.v)}, la migliore]` };
    const altre = valutate.slice(1, 3).map(x => `${x.m.id}${x.m.contro ? " " + x.m.contro : ""} ${Math.round(x.v)}`).join(", ");
    return { scelta: top.m, perche: `${top.m.nome || ""} ${verbo || top.m.id}${top.m.contro ? " (" + top.m.contro + ")" : ""}: ` +
      `guardando un passo avanti vale ${Math.round(top.v)}` + (altre ? `, contro ${altre}` : "") + ` — ${top.m.why || ""}` };
  }
}
