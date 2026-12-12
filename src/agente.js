/* Schieramento Old World — chi gioca, quando a giocare non c'è nessuno
 *
 * L'arbitro (`arbitro.js`) elenca le mosse legali e applica quella che
 * gli si passa. Questo file contiene chi la sceglie:
 *
 *   `agenteEuristico`  poche righe di buon senso da tavolo. Serve a
 *     provare l'arbitro senza rete, a far girare mille partite in
 *     qualche secondo, e a fare da rete di sicurezza quando il modello
 *     di linguaggio non risponde o risponde male.
 *
 *   `agenteGemini`  un modello di linguaggio che legge la fotografia
 *     del tavolo, l'elenco delle mosse e sceglie. Non gli si chiede di
 *     sapere le regole: gliele si mette davanti gia' applicate — quanto
 *     dista, che probabilita' ha, cosa dice la pagina — e gli si chiede
 *     una cosa sola, quale mossa e perche'.
 *
 * Il «perché» non e' un ornamento. Una partita fra due macchine che
 * dicono solo «unità 3 carica unità 7» non insegna niente a chi legge;
 * una che dice «carico con i Saurus perché arrivo di fianco e i ranghi
 * non contano più» e' una lezione. Per questo ogni agente torna sempre
 * una scelta E una riga di spiegazione, e l'euristica la scrive come la
 * scriverebbe un giocatore.
 *
 * Niente DOM, niente archivio. La rete la tocca solo `agenteGemini`, e
 * solo se gli si da' una chiave.
 */

/* ============================================================
   1 · IL BUON SENSO DA TAVOLO
   Sei regole, nell'ordine in cui un giocatore le applica. Nessuna e'
   furba: servono a giocare una partita sensata, non a vincerla.
   ============================================================ */
/* L'ESTRO. Senza, l'euristica e' una funzione: stessa situazione,
   stessa mossa, e cento partite differiscono solo per i dadi — lo
   schieramento e' sempre quello, e le cariche partono sempre alla
   stessa soglia. Con `estro` (un generatore n => intero in [0, n), come
   `D.seeded`) ogni partita ha il suo PIANO: dove comincia a schierare,
   da che probabilita' carica, quando marcia, se tiene i capi dentro i
   reggimenti, quanto si concede di scegliere la seconda mossa migliore
   invece della prima. Il generatore e' suo e non quello dei dadi: lo
   stesso seme rigioca lo stesso piano, e il piano non sposta i dadi.

   Il piano sta su `agente.piano`, perche' chi gioca cento partite
   possa chiedersi quali piani vincono. */
export const COLONNE = ["sinistra", "centro-sinistra", "centro", "centro-destra", "destra"];
export const PIANO_FISSO = Object.freeze({ carica: 0.2, marcia: 14, sfida: 0.2, tieniTiro: true,
                                           unisci: true, scarto: 0, colonne: null,
                                           schieraPrimo: true, muoviPrimo: true,
                                           distanze: true, rischio: 0.35, danno: 15, esito: 0,
                                           obiettivi: true });

export function pianoDa(estro){
  if (!estro) return { ...PIANO_FISSO };
  const u = () => estro(1000000) / 1000000;
  const colonne = [0, 1, 2, 3, 4];
  for (let i = colonne.length - 1; i > 0; i--){
    const j = estro(i + 1);
    [colonne[i], colonne[j]] = [colonne[j], colonne[i]];
  }
  return {
    carica: Math.round((0.1 + 0.2 * u()) * 100) / 100,    // da che probabilita' si carica
    marcia: Math.round(8 + 12 * u()),                        // oltre quanti pollici si marcia
    sfida: Math.round((-0.2 + 0.8 * u()) * 100) / 100,       // quanto deve convenire un duello
    tieniTiro: u() < 0.8,                                    // chi ha il nemico a tiro resta fermo
    unisci: u() < 0.85,                                      // i capi dentro i reggimenti
    scarto: estro(3),                                        // fra quante mosse migliori si sceglie
    colonne,                                                 // l'ordine delle colonne allo schieramento
    /* in fondo, perche' i piani di prima restino quelli: chi vince il
       tiro schiera per primo? e muove per primo? */
    schieraPrimo: u() < 0.5,
    muoviPrimo: u() < 0.85,
    /* il gioco delle distanze: se lo si gioca, da che rischio di essere
       caricati, e da quanti punti persi in quella carica */
    distanze: u() < 0.8,
    rischio: Math.round((0.2 + 0.4 * u()) * 100) / 100,
    danno: Math.round(5 + 30 * u()),
    esito: Math.round(-20 + 40 * u()),                       // da quanti punti attesi si carica
    /* ancora piu' in fondo: si gioca per gli obiettivi? */
    obiettivi: u() < 0.8,
  };
}

/* `piano` sopra il piano: chi vuole una scelta precisa — una prova, un
   esperimento che cambia una cosa sola — la scrive qui, e il resto
   resta quello dell'estro (o quello fisso) */
export function agenteEuristico({ nome = "euristica", estro = null, piano: sopra = null } = {}){
  let colonna = 0;
  const piano = { ...pianoDa(estro), ...(sopra || {}) };
  /* fra le prime `scarto + 1` mosse, gia' in ordine dall'arbitro, una a
     caso: la migliore resta la piu' probabile */
  const fra = l => {
    if (!estro || !piano.scarto || l.length < 2) return l[0];
    const k = Math.min(l.length, piano.scarto + 1);
    return estro(2) ? l[0] : l[estro(k)];
  };
  return {
    nome, piano,
    async scegli({ opzioni }){
      const l = opzioni.list;
      const primo = id => l.find(x => x.id === id);

      /* CHI COMINCIA: chi ha vinto il tiro sceglie. Muovere per primo
         conviene quasi sempre — si tira e si carica prima che l'altro
         si avvicini; schierare per primo da' il +1 del Core (p. 289) e
         toglie di vedere cosa mette l'altro, e l'euristica tanto non
         guarda: lo decide il piano. */
      if (primo("primo")){
        const p = l.filter(x => x.id === "primo");
        const vuole = p[0].cosa === "schiera" ? piano.schieraPrimo : piano.muoviPrimo;
        const io = p.find(x => (x.chi === opzioni.player) === vuole) || p[0];
        return { scelta: io, perche: io.why };
      }

      /* I CAPI stanno dentro un reggimento: da soli muoiono al primo
         turno, e dentro danno il loro Comando a tutti (p. 97). Il
         reggimento piu' grosso, che l'arbitro mette in cima. */
      /* Quando e' la lista a dire dove sta il capo (la scheda di
         preparazione), si fa come dice: e' una scelta di chi l'ha
         scritta, non del piano. */
      if (primo("unisci") && (piano.unisci || primo("unisci").lista)){
        const u = primo("unisci");
        return { scelta: u, perche: `${u.nome} si schiera dentro ${u.contro}: ${u.why}` };
      }

      /* SCHIERAMENTO: si sparpaglia invece di ammucchiarsi in un
         angolo, che e' il modo piu' rapido di perdere una partita. */
      if (primo("schiera")){
        const posti = l.filter(x => x.id === "schiera");
        /* Un posto con un pezzo impassabile davanti non e' un posto:
           chi ci si mette ci resta. L'arbitro lo marca (`murato`), e
           qui si preferisce qualunque altra colonna — se sono murate
           tutte si schiera lo stesso, che restare fuori dal tavolo e'
           peggio. */
        /* E un posto si guarda anche per quello che c'e' sotto e davanti:
           niente terreno che rallenta sotto i piedi, niente amici davanti
           nella stessa corsia (al primo passo ci si finisce addosso, e chi
           tira non vede oltre) e niente amici gia' posati dietro, che per
           lo stesso motivo resterebbero murati — la Grudge Thrower davanti
           ai Dwarf Warriors del 13 ottobre —, niente colonna di marcia; chi tira sta
           volentieri sulla collina, e chi va a menare in prima fila. Fra i
           posti migliori si sparpaglia come prima. Prima si sceglieva per
           indice fra tutti, e il carro dei cinghiali della partita del 10
           ottobre e' partito in seconda fila dietro i goblin. */
        /* `riservato`: l'ultimo posto pulito in prima fila, che serve
           all'eroe ancora da posare. Costa piu' anche del muro: sulla
           «Barriera del Carnosauro» i Salamander Packs, fra un posto dietro
           le rocce e il varco dell'Oldblood, prendevano il varco, e il
           Carnosauro partiva dietro di loro. Meglio un reggimento murato
           che il mostro murato da un reggimento. */
        const costo = x => (x.murato ? 100 : 0) + (x.colonna ? 50 : 0) + (x.riservato ? 120 : 0) + (x.dietro ? 30 : 0) + (x.copre ? 30 : 0) +
          (x.lento && !x.sciolto ? 20 : 0) + (x.fila || 0) * (x.tiro || x.macchina ? 1 : 3) -
          (x.collina && (x.tiro || x.macchina) ? 8 : 0);
        const minimo = Math.min(...posti.map(costo));
        const usa = posti.filter(x => costo(x) <= minimo + 0.5);
        const scelto = piano.colonne ? perColonna(usa, piano.colonne, colonna++) : usa[colonna++ % usa.length];
        const scartati = [posti.some(x => x.murato) && !scelto.murato ? "i posti col terreno impassabile davanti" : "",
                          posti.some(x => x.dietro) && !scelto.dietro ? "quelli dietro un amico" : "",
                          posti.some(x => x.copre) && !scelto.copre ? "quelli davanti a un amico" : "",
                          posti.some(x => x.lento) && !scelto.lento ? "quelli dentro un terreno che rallenta" : "",
                          posti.some(x => x.colonna) && !scelto.colonna ? "la colonna di marcia" : ""].filter(Boolean);
        return { scelta: scelto, perche: `la metto ${scelto.dove}: uno schieramento largo non si fa prendere di fianco` +
          (scartati.length ? `, e lascio stare ${scartati.join(", ")}` : "") };
      }

      /* INCANTESIMI, PRIMA DI SCHIERARE: il dominio con piu'
         incantesimi che l'app sa giocare, e lo scambio con la firma
         solo se si lascia uno che resterebbe sul libro.

         I numeri si leggono dai campi dell'opzione (`giocabili`,
         `lasciaMuto`, `prendeMuto`), non dalla frase: prima li si
         pescava con un'espressione regolare dentro `why`, e bastava
         ritoccare la frase per cambiare la strategia senza che nessuna
         prova se ne accorgesse. */
      if (primo("dominio")){
        const d = l.filter(x => x.id === "dominio").sort((a, b) => (b.giocabili || 0) - (a.giocabili || 0))[0];
        return { scelta: d, perche: `${d.nome} studia ${d.contro}: ${d.why}` };
      }
      if (primo("tieni")){
        const s = l.find(x => x.id === "scambia" && x.lasciaMuto && !x.prendeMuto);
        return s
          ? { scelta: s, perche: `${s.nome} ${s.why}: meglio un incantesimo che si gioca` }
          : { scelta: primo("tieni"), perche: `${primo("tieni").nome} tiene quello che è uscito` };
      }

      /* DISSOLVERE: si prova sempre, perche' al tavolo si fa cosi' — la
         sorte non costa niente e un mago rischia il surclassamento una
         volta su trentasei. Con chi ce l'ha piu' alta; a parita', il
         mago, che la sorte e' meglio tenerla per dopo. */
      if (primo("dissolvi")){
        const d = l.filter(x => x.id === "dissolvi" && x.chance > 0)
          .sort((a, b) => (b.chance - a.chance) || ((a.fato ? 1 : 0) - (b.fato ? 1 : 0)))[0];
        if (d) return { scelta: d, perche: `provo a dissolvere ${d.contro} con ${d.nome}: ${d.why}` };
        return { scelta: primo("lascia"), perche: "nessun dissolvimento ha una possibilità" };
      }

      /* LANCIARE: l'incantesimo che fa piu' male, se riesce almeno una
         volta su due. Un assalto di chi non e' di turno si lancia con la
         stessa regola, e altrimenti si combatte. */
      const lanci = l.filter(x => x.id === "lancia" && x.chance >= 0.5);
      if (lanci.length){
        const x = lanci[0];
        return { scelta: x, perche: `${x.nome} lancia: ${x.why}` };
      }
      if (primo("lascia"))
        return { scelta: primo("lascia"), perche: primo("lascia").why };

      /* RADUNO: sempre. Non provarci non ha mai senso — e il Rallying
         Cry prima, perche' se fallisce il raduno di sempre resta. */
      if (primo("grido")){
        const r = primo("grido");
        return { scelta: r, perche: `${r.nome} grida a ${r.contro}: ${r.why}` };
      }
      if (primo("raduna")){
        const r = primo("raduna");
        return { scelta: r, perche: `provo a fermare ${r.nome}: ${r.why}` };
      }

      /* CARICHE: quella con la probabilità più alta, se arriva almeno una
         volta su cinque. La soglia era il cinquanta per cento, perché una
         carica fallita lascia l'unità scoperta; ma chi aspetta la carica
         sicura spesso la subisce. Misurato il 2026-12-12 su 1728 partite:
         dal venti per cento si vince il 52% (50–53%) contro chi parte fra
         il 35 e il 75, +26 punti; e solo dal 95 per cento si perde.
         Scegliere la carica che rende di più invece della più probabile è
         stato provato, e non cambia niente. */
      /* ...e che, se arriva, renda: l'arbitro scrive `esito`, i punti
         che la carica guadagna al primo round. Prima si caricava con la
         probabilita' piu' alta e basta, e uno schermo di Skink partiva al
         cento per cento contro venti Black Orc per perderci. */
      const cariche = l.filter(x => x.id === "carica" && (x.esito == null || x.esito >= piano.esito));
      if (cariche.length){
        const best = cariche[0];
        if (best.chance >= piano.carica)
          return { scelta: best, perche: `carico ${best.contro} con ${best.nome}: ${best.why}` };
      }
      /* Chi DEVE caricare (Frenzy, Impetuosita' fallita) non sceglie se,
         solo su chi: la carica che rende di piu' fra quelle che arrivano
         almeno una volta su due, se no la piu' probabile. Passando, la
         sceglierebbe l'arbitro guardando solo la probabilita'. */
      const dovute = l.filter(x => x.id === "carica" && x.deve);
      if (dovute.length){
        const arrivano = dovute.filter(x => x.chance >= 0.5).sort((a, b) => (b.esito || 0) - (a.esito || 0));
        const s = arrivano[0] || dovute[0];
        return { scelta: s, perche: `${s.nome} deve caricare: scelgo ${s.contro} — ${s.why}` };
      }

      /* REAZIONE: si tiene, e si spara se si può. Fuggire davanti a una
         carica salva l'unità e regala il campo: lo si fa solo con chi
         non sa combattere. */
      if (primo("reazione")){
        const spara = l.find(x => x.kind === "stand");
        const tieni = l.find(x => x.kind === "hold") || l[0];
        /* il contrattacco toglie a chi carica il vantaggio della carica:
           conviene sempre a chi lo ha */
        const contro = l.find(x => x.kind === "contro");
        const s = contro || spara || tieni;
        return { scelta: s, perche: s.kind === "contro"
          ? "contrattacco: anche noi contiamo come aver caricato"
          : s.kind === "stand"
          ? "tengo e sparo: una raffica prima del contatto è gratis"
          : "tengo la posizione: fuggire regala il campo" };
      }

      /* IL MOVIMENTO CHE SI TIRA viene prima di tutto: non è una scelta
         se muoversi, solo dove (p. 176). L'arbitro mette in cima la
         carica più corta, se il tiro basta a farne una. */
      const vaga = l.find(x => x.id === "vaga");
      if (vaga) return { scelta: vaga, perche: `${vaga.nome} deve muoversi di quanto ha tirato: ${vaga.why}` };

      /* MANOVRE: chi ha il nemico sul fianco o alle spalle, o non riesce
         a girarsi verso di lui ruotando, si riforma a guardarlo. Costa
         tutto il movimento ma tiene i ranghi; il giro di 90° costerebbe
         meno e farebbe del reggimento una colonna (p. 124). */
      const rif = l.find(x => x.id === "riforma");
      if (rif) return { scelta: rif, perche: `${rif.nome} ${rif.why}` };

      /* «Cattiva» e' la mossa che finisce dove il nemico carica facile
         e la carica costa punti: il gioco delle distanze, qui sotto. */
      const cattiva = x => x && x.danno != null && x.danno >= piano.danno && x.rischio > piano.rischio;

      /* GLI OBIETTIVI (Battle March pp. 25, 27). Prima l'euristica non li
         vedeva: andava sempre verso il nemico, e un tesoro lo teneva chi
         ci passava sopra per caso. Chi ne tiene uno resta dov'e' — le
         cariche le ha gia' dichiarate nella loro fase, e muoversi vuol
         dire lasciare dieci punti a ogni fine turno. Chi ne puo' prendere
         uno in questo turno ci va: nell'ultima mano della partita sempre,
         prima solo se dove arriva non lo caricano a caro prezzo. Prima
         bastava l'ultimo turno, anche a chi muove per primo: nella partita
         Elfi contro Nani del 13 ottobre la Glade Guard e' andata a 2″ dai
         Thunderers per dieci punti, «la caricano il 100%», ed e' stata
         travolta nel turno nanico che ancora restava. Fra piu' obiettivi,
         prima quello da togliere al nemico, poi quello che vale di piu',
         poi il piu' vicino. Vengono dopo la riforma: chi ha il nemico sul
         fianco si gira prima, e girandosi sul centro non lascia il tesoro. */
      if (piano.obiettivi){
        const tiene = l.find(x => x.id === "ferma" && x.tiene);
        if (tiene) return { scelta: tiene, perche: `${tiene.nome} ${tiene.why}` };
        const prendi = l.filter(x => x.id === "obiettivo" && (opzioni.ultimaMano || !(piano.distanze && cattiva(x))))
          .sort((a, b) => (b.ruba ? 1 : 0) - (a.ruba ? 1 : 0) || (b.valore || 0) - (a.valore || 0) ||
                          (a.pollici || 0) - (b.pollici || 0))[0];
        if (prendi) return { scelta: prendi, perche: `${prendi.nome} va a prendere ${prendi.dove}: ${prendi.why}` };
      }

      /* L'ULTIMO TURNO. Avanzare verso il nemico serve a caricarlo il
         turno dopo, e dopo l'ultimo turno non c'e' niente: chi non tira
         e non lancia resta dov'e', e non si mette sotto le cariche
         dell'avversario, che magari muove ancora. Chi ha un'arma o un
         mago puo' ancora avanzare per arrivare a tiro. */
      if (opzioni.ultimo){
        const vano = l.find(x => (x.id === "avanza" || x.id === "marcia" || x.id === "aggira" || x.id === "accosta") &&
                                 !l.some(y => y.id === "avanza" && y.uid === x.uid && y.spara));
        const sta = vano && l.find(x => x.id === "ferma" && x.uid === vano.uid);
        if (sta) return { scelta: sta, perche: `${sta.nome} resta dov'è: è l'ultimo turno, e avanzare verso il nemico ` +
                                               "servirebbe solo a una carica che non ci sarà" };
      }

      /* MOSSE: si va addosso al nemico. Chi ha un'arma da tiro e ce
         l'ha già a tiro resta fermo, perché chi muove tira peggio. */
      /* Chi ha gia' il nemico a tiro e un'arma che «o si muove o tira»
         resta fermo: il commento qui sopra lo prometteva da sempre e il
         codice non lo faceva — il Warp Lightning Cannon avanzava di
         cinque pollici a ogni turno e non ha mai sparato in nessuna
         partita. Il conto lo fa l'arbitro, che le armi le ha in mano. */
      /* il piano puo' dire di muoversi lo stesso, ma non quando muoversi
         vuol dire non tirare affatto (`obbligato`, l'arma «o si muove o
         tira»): li' non c'e' niente da barattare */
      const tieniIlTiro = l.find(x => x.id === "ferma" && x.tieniIlTiro);
      if (tieniIlTiro && (piano.tieniTiro || tieniIlTiro.obbligato))
        return { scelta: tieniIlTiro, perche: `${tieniIlTiro.nome} ${tieniIlTiro.why}` };

      /* CHI HA UN MURO DAVANTI LO AGGIRA, prima di qualunque avanzata.
         L'arbitro offre «aggira» solo a chi ha la strada chiusa da un
         pezzo impassabile, e quella e' la sola mossa che lo sblocca:
         andargli addosso un'altra volta vuol dire fare zero pollici e
         riprovare il turno dopo, che e' come un reggimento di Black
         Orc ha passato una partita intera dietro un monolite. Fra i
         due lati si prende quello che porta piu' lontano. */
      const aggira = l.filter(x => x.id === "aggira");
      if (aggira.length){
        const a = aggira.slice().sort((x, y) => (y.pollici || 0) - (x.pollici || 0))[0];
        return { scelta: a, perche: `${a.nome} ${a.why}` };
      }

      const avanza = l.filter(x => x.id === "avanza");
      if (avanza.length){
        const a = fra(avanza);
        const m = l.find(x => x.id === "marcia" && x.uid === a.uid);
        /* IL GIOCO DELLE DISTANZE. Prima si andava addosso al nemico di
           tutto il Movimento, sempre: chi aveva il Movimento piu' alto
           si fermava a portata di carica come tutti. Adesso, se dove
           arriva la mossa il nemico la carica e la carica costa punti
           (`danno`, dall'arbitro), si cerca fra fermarsi prima
           («accosta») e restare dov'e' il posto che toglie di piu' al
           nemico e lascia di piu' a noi: portata meno rischio. Chi dalla
           carica nemica non perde niente — un'incudine, un mostro contro
           dei goblin — va avanti come prima: farsi caricare li' e' un
           affare. `cattiva` sta piu' su, con gli obiettivi. */
        if (piano.distanze && cattiva(a)){
          const alt = l.filter(x => x.uid === a.uid && (x.id === "accosta" || x.id === "ferma") && x.rischio != null &&
                                    x.danno < a.danno)
            .sort((p, q) => ((q.portata || 0) - q.rischio) - ((p.portata || 0) - p.rischio))[0];
          if (alt) return { scelta: alt, perche: `${alt.nome} non si mette dove la caricano: ${alt.why}` };
        }
        if (m && (a.dist || 0) > piano.marcia && !(piano.distanze && cattiva(m) && m.danno > (a.danno || 0)))
          return { scelta: m, perche: `${m.nome} è lontana: marcia, che è il doppio del Movimento` };
        return { scelta: a, perche: `${a.nome} avanza su ${a.contro}: ${a.why}` };
      }

      /* TIRO: il bersaglio su cui ci si aspetta di far male di più.
         Le macchine da guerra hanno un gesto loro — «bombarda» per la
         sagoma, «fulmina» per la linea, «cannoneggia» e «grappola» per il
         cannone — e
         questo filtro cercava solo
         «tira»: la macchina restava ferma tutta la partita con la sua
         opzione in elenco e nessuno che la prendesse. Tutte
         portano `attesa`, e l'arbitro le ha già messe in ordine. */
      const tiri = l.filter(x => x.id === "tira" || x.id === "bombarda" || x.id === "fulmina" || x.id === "cannoneggia" || x.id === "grappola" || x.id === "fiamma");
      if (tiri.length){
        const t = fra(tiri);
        return { scelta: t, perche: `${t.nome} tira su ${t.contro}: ${t.why}` };
      }

      /* SFIDE: qui c'è da decidere, e i numeri li ha già fatti
         l'arbitro. `vantaggio` è quanto del rivale mi aspetto di
         portare via in un round meno quanto lui porta via a me,
         misurati tutti e due sulle ferite che restano: sopra zero il
         duello conviene, sotto zero si sta regalando un personaggio. */
      if (primo("ritira")){
        /* lo sceglie chi ha lanciato la sfida, e toglie di mezzo il
           Comando più alto: è quello che tiene in piedi il reggimento */
        const r = l.filter(x => x.id === "ritira").sort((a, b) => (b.ld || 0) - (a.ld || 0))[0]
                || primo("nessuna");
        return { scelta: r, perche: r.id === "ritira"
          ? `faccio ritirare ${r.nome}: senza di lui il reggimento perde il Comando ${r.ld}`
          : "non c'è nessuno da far ritirare" };
      }
      if (primo("accetta")){
        const a = l.filter(x => x.id === "accetta").sort((x, y) => y.vantaggio - x.vantaggio)[0];
        const rif = primo("rifiuta");
        /* rifiutare costa il personaggio per tutto il combattimento: lo
           si fa solo quando raccoglierla vuol dire morire */
        if (rif && a.vantaggio < -0.5)
          return { scelta: rif, perche: `nessuno la raccoglie: ${a.why}, e un personaggio ritirato è meglio di un personaggio morto` };
        return { scelta: a, perche: `${a.nome} raccoglie la sfida: ${a.why}` };
      }
      if (primo("sfida")){
        const s = l.filter(x => x.id === "sfida").sort((x, y) => y.vantaggio - x.vantaggio)[0];
        if (s.vantaggio > piano.sfida)
          return { scelta: s, perche: `${s.nome} lancia la sfida: ${s.why}` };
        return { scelta: primo("nessuna"), perche: "nessuna sfida: il duello non conviene a nessuno dei miei" };
      }

      /* ABOMINABLE ATTACKS: le opzioni portano le ferite attese, già in
         ordine, e la valanga conta anche gli amici sotto la sagoma */
      if (primo("abominio")){
        const a = l.filter(x => x.id === "abominio")[0];
        return { scelta: a, perche: `${a.nome}: ${a.why}` };
      }

      /* TRATTENERSI, SEGUIRE, INSEGUIRE (p. 156): l'arbitro le mette in
         ordine di consiglio — travolgere chi fugge, restare addosso a chi
         cede, riprendere chi ripiega se conviene, poi fermarsi */
      if (primo("insegui")){
        const a = primo("insegui");
        return { scelta: a, perche: `${a.nome}: ${a.why}` };
      }

      /* LA CARICA SU CHI È FUGGITO (p. 129): travolgerlo o ridirigere su
         un altro. L'arbitro mette prima la scelta che consiglia: si
         ridirige quando la carica nuova, con il test di Comando davanti,
         arriva più spesso di quanto si prenda il fuggiasco */
      if (primo("ridirigi")){
        const a = primo("ridirigi");
        return { scelta: a, perche: `${a.nome}: ${a.why}` };
      }

      /* MISCHIA: si risolve. Non c'è niente da decidere. */
      if (primo("combatti")){
        const c = primo("combatti");
        return { scelta: c, perche: `si risolve il combattimento: ${c.why}` };
      }

      return { scelta: primo("avanti") || l[0], perche: "non c'è altro da fare in questa casella" };
    },
  };
}

/* Lo schieramento col piano: la k-esima unita' va nella k-esima colonna
   dell'ordine del piano, e se li' non c'e' posto nella prossima. Dentro
   la colonna, la fila piu' avanti — l'arbitro le mette in quell'ordine. */
function perColonna(posti, ordine, k){
  const col = p => COLONNE.indexOf(String(p.dove || "").split(",")[0]);
  for (let i = 0; i < ordine.length; i++){
    const c = ordine[(k + i) % ordine.length];
    const qui = posti.find(p => col(p) === c);
    if (qui) return qui;
  }
  return posti[k % posti.length];
}

/* ============================================================
   2 · IL MODELLO DI LINGUAGGIO
   Gli si manda la fotografia del tavolo, le ultime righe di registro e
   l'elenco numerato delle mosse legali; torna un numero e una frase.

   Tre scelte, e vale la pena dirle:

   NON GLI SI CHIEDE DI SAPERE LE REGOLE. Le probabilità, le distanze e
   le pagine sono già dentro l'elenco: il modello sceglie fra mosse che
   l'arbitro ha già dichiarato legali, e non può inventarne una.

   NON GLI SI CHIEDE DI TIRARE I DADI. I dadi li tira l'arbitro, con la
   sorgente di `dice.js`: una partita si può rigiocare dallo stesso
   seme, e la mossa scelta resta una scelta e non un caso.

   SE SBAGLIA, SI DICE. Una risposta fuori elenco non viene aggiustata
   di nascosto: si scrive nel registro che il modello ha risposto male e
   si gioca la mossa dell'euristica, così chi legge la partita sa quale
   riga non l'ha scelta lui.
   ============================================================ */
export const PROMPT = `Sei un giocatore di Warhammer: The Old World. Comandi un esercito in una partita vera.
Ti arriva la situazione del tavolo e l'elenco NUMERATO delle mosse che le regole ti permettono adesso.
Scegli UNA mossa e spiega in una frase perché, come la spiegheresti a chi sta imparando.

Rispondi SOLO con un oggetto JSON su una riga:
{"scelta": <numero>, "perche": "<una frase, in italiano, che dice il perché tattico>"}

Come si ragiona in questo gioco:
- si vince facendo più punti vittoria, e i punti vengono dalle unità nemiche distrutte o in fuga;
- fuggire non salva i punti: chi esce dal tavolo fuggendo conta come distrutto e regala all'avversario tutti i suoi
  punti, e chi è ancora in fuga a fine partita ne regala metà — la reazione «fuggi» dice quanto è vicino il bordo;
- una carica presa di fianco o di retro vale punti nel risultato del combattimento e toglie i ranghi al nemico;
- i ranghi contano: un reggimento largo e profondo vince i combattimenti anche senza uccidere;
- chi perde un combattimento tira un test di rotta, e chi rompe viene inseguito e travolto;
- se il bersaglio della tua carica fugge, puoi provare a travolgerlo o ridirigere la carica su un altro nemico
  con un test di Comando; chi ha caricato in questo turno, anche senza arrivare, non tira;
- le unità da tiro non vanno mandate in mischia, e chi spara dopo aver mosso colpisce peggio;
- un'unità sola contro due nemici perde: si arriva in due sullo stesso bersaglio quando si può;
- la mossa «passa» chiude la fase: le unità che non hanno ancora agito in questa fase restano come sono;
- un tiro con una probabilità bassa di colpire vale poco: meglio avvicinarsi o cambiare bersaglio;
- il terreno è sul tavolo e la fotografia lo elenca: un pezzo IMPASSABILE non si attraversa mai, e chi gli si
  ferma dietro non passa più — per andare oltre bisogna aggirarlo, e la mossa «aggira» è quella che lo fa;
  il bosco e la palude tolgono un pollice al Movimento e fanno perdere i ranghi a chi ci combatte dentro;
  chi sta dietro un muretto o dentro le rovine si fa colpire peggio, e la collina dà una fila in più;
- guarda sempre il terreno PRIMA di schierare: un reggimento messo dietro un pezzo impassabile ci resta tutta
  la partita, e un tiratore messo dietro un bosco non vedrà mai niente;
- girarsi costa: la ruota si paga con il movimento, e una manovra sola per turno. Il giro di 90° costa poco ma
  fa di un reggimento largo una colonna senza bonus di ranghi; la riforma lo gira intero e costa tutto il movimento;
  un passo indietro o di lato si fa a metà del Movimento;
- dove ti fermi conta quanto dove vai: le mosse dicono «da lì X la carica il N%» e «lei carica Y il M%». Fermarsi un
  pollice fuori dalla carica nemica e dentro la propria è il cuore del movimento; la mossa «accosta» avanza di meno e
  si ferma dove il rischio scende. Farsi caricare va bene solo a chi da quella carica non perde niente;
- la magia: ogni incantesimo si tenta una volta per turno, e l'avversario prova a dissolverlo subito;
  quando dissolvi tu, la sorte si usa una volta sola per turno, e un mago che fa doppio 1 rischia la tabella del fiasco;
- gli obiettivi (tesori e landmark) danno punti vittoria a ogni fine turno a chi li tiene: la mossa «obiettivo» va a
  prenderne uno, e il «ferma» di chi ne tiene uno lo dice. Lasciarlo vuol dire regalare quei punti a ogni turno;
- la situazione dice il turno e quanti ce ne sono: all'ultimo turno una mossa che prepara la carica del turno dopo
  non vale niente. Ma se all'ultimo turno muovi per primo il nemico muove ancora dopo di te: un tesoro preso
  dove ti carica facile vale dieci punti e può costarti l'unità intera.`;

export function agenteGemini({ apiKey, model = "gemini-3.6-flash", fetchFn = null,
                               nome = "Gemini", riserva = null, onError = null,
                               attesa = 0, ritenta = 3, dormi = null } = {}){
  const rete = fetchFn || (typeof fetch === "function" ? fetch : null);
  const fallback = riserva || agenteEuristico({ nome: nome + " (riserva)" });
  /* Una partita sono un centinaio di domande, e le fa tutte di fila:
     le quote gratuite contano le richieste al minuto, e senza un passo
     fra una e l'altra la partita muore di «429, troppe richieste» a
     meta' del terzo turno. L'attesa e' quel passo; il ritentare e'
     quello che si fa quando il 429 arriva lo stesso. */
  const pausa = dormi || (ms => new Promise(r => setTimeout(r, ms)));
  let ultima = 0;
  return {
    nome, model,
    async scegli(ctx){
      const { opzioni, fotografia, registro } = ctx;
      const l = opzioni.list;
      if (l.length === 1) return { scelta: l[0], perche: "è l'unica mossa possibile" };
      if (!rete || !apiKey){
        const r = await fallback.scegli(ctx);
        return { ...r, perche: r.perche + " [nessuna chiave: gioca l'euristica]" };
      }
      const elenco = l.map((x, i) => `${i + 1}. ${descrivi(x)}`).join("\n");
      const testo = [
        PROMPT, "",
        "=== IL TAVOLO ===", fotografia, "",
        "=== ULTIME COSE SUCCESSE ===", registro || "(niente)", "",
        `=== ADESSO: ${opzioni.fase}${opzioni.what ? " — " + opzioni.what : ""} ===`,
        elenco,
      ].join("\n");
      try {
        if (attesa > 0){
          const passato = Date.now() - ultima;
          if (passato < attesa) await pausa(attesa - passato);
        }
        const scelto = await conRitenta(() => chiedi(rete, apiKey, model, testo), ritenta, pausa);
        ultima = Date.now();
        const n = Math.round(+scelto.scelta);
        if (!(n >= 1 && n <= l.length)) throw new Error(`ha risposto ${scelto.scelta}, fuori dall'elenco di ${l.length}`);
        return { scelta: l[n - 1], perche: String(scelto.perche || "").trim() || "(non ha detto perché)" };
      } catch (e){
        if (onError) onError(e);
        const r = await fallback.scegli(ctx);
        return { ...r, perche: r.perche + ` [il modello non ha scelto: ${e.message}; gioca l'euristica]`,
                 errore: e.message };
      }
    },
  };
}

/* la mossa come la legge chi deve sceglierla: cosa fa, contro chi, e
   quello che l'arbitro ha già calcolato */
export function descrivi(x){
  /* «avanti» per l'arbitro vuol dire «ho finito questa casella»; a un
     modello che legge l'italiano sembra «avanza», e sceglierlo al posto
     di una marcia lasciava ferme tutte le unita' non ancora mosse */
  if (x.id === "avanti") return `passa — ${x.why || "nessun'altra mossa in questa fase"}`;
  const chi = x.nome ? ` (${x.nome})` : "";
  const contro = x.contro ? ` contro ${x.contro}` : "";
  const dove = x.dove ? ` ${x.dove}` : "";
  const page = x.page ? ` [p. ${x.page}]` : "";
  return `${x.id}${chi}${contro}${dove} — ${x.why || ""}${page}`;
}

/* «Troppe richieste» e «il servizio e' occupato» non sono errori di chi
   gioca: sono il traffico. Si aspetta e si richiede, con l'attesa che
   raddoppia, e solo dopo si passa la mano all'euristica. */
async function conRitenta(fn, quante, pausa){
  let ultimo = null;
  for (let i = 0; i <= Math.max(0, quante); i++){
    try { return await fn(); }
    catch (e){
      ultimo = e;
      if (!/HTTP (429|500|502|503|504)/.test(e.message)) throw e;
      if (i < quante) await pausa(1500 * Math.pow(2, i));
    }
  }
  throw ultimo;
}

async function chiedi(rete, apiKey, model, testo){
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await rete(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: testo }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 4096, responseMimeType: "application/json" },
    }),
  });
  if (!res.ok){
    const t = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} ${t.slice(0, 200)}`);
  }
  const data = await res.json();
  const parti = ((data.candidates || [])[0] || {}).content;
  const txt = ((parti && parti.parts) || []).map(p => p.text || "").join("").trim();
  if (!txt) throw new Error("risposta vuota");
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("nessun JSON nella risposta: " + txt.slice(0, 120));
  return JSON.parse(m[0]);
}

/* ============================================================
   3 · LA PARTITA
   Il giro: si chiede all'arbitro cosa si può fare, si chiede a chi
   gioca cosa vuole fare, si applica. Chi guarda riceve ogni passo, e
   può stamparlo, salvarlo o disegnarlo.
   ============================================================ */
export async function giocaPartita(AR, S, { A, B, onPasso = null, maxPassi = 6000 } = {}){
  let passi = 0;
  while (!S.finita && passi < maxPassi){
    const o = AR.options(S);
    if (!o.list.length) break;
    const chi = o.player === "A" ? A : B;
    const ctx = {
      opzioni: o,
      fotografia: AR.fotografia(S, { per: o.player }),
      registro: AR.ultimeRighe(S, 10),
      stato: S,
    };
    const scelta = await chi.scegli(ctx);
    const mossa = scelta && scelta.scelta;
    const r = AR.apply(S, mossa);
    passi++;
    if (onPasso) onPasso({ passo: passi, player: o.player, agente: chi.nome, opzioni: o,
                           mossa, perche: scelta ? scelta.perche : "", esito: r, stato: S });
    if (!r.ok && mossa && mossa.id !== "avanti"){
      /* una mossa rifiutata non blocca la partita: si passa avanti e
         si scrive perché, che è quello che farebbe un arbitro vero */
      AR.apply(S, { id: "avanti" });
    }
    AR.controllaFine(S);
  }
  if (!S.finita) AR.fine(S, "la partita si è fermata: troppi passi");
  return S.esito;
}
