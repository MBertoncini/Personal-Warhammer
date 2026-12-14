# Prompt per la prossima sessione

Da incollare all'inizio di una sessione nuova, dopo `cd` nella cartella del
progetto. È scritto per essere letto da chi non c'era: dice dove sta il
lavoro, cosa è già fatto, e cosa fare in che ordine.

---

Stai lavorando su **Schieramento Old World**, un'app statica (HTML + moduli
ES, nessun framework) che è insieme catalogo della collezione, gestore di
liste New Recruit e simulatore di tavolo per *Warhammer: The Old World*.

**Leggi prima queste tre cose, in quest'ordine**, perché contengono le
regole di casa del progetto e la storia di tutte le decisioni prese:

1. `README.md` — cosa fa l'app, com'è strutturata, e la sezione **Limiti
   noti**, che è il contratto di onestà del progetto;
2. `PIANO-REGOLE.md` — il piano di come il manuale entra nell'app, tappa
   per tappa, con le sezioni barrate quando sono fatte. La §13 è lo stato
   di adesso;
3. i commenti in cima ai moduli che tocchi. In questo repo i commenti
   spiegano **perché**, non cosa: se ne trovi uno che dice «prima qui
   c'era X e sbagliava», quella è la memoria del progetto.

## Le regole di casa, in breve

- **Nessun numero inventato.** Ogni numero di regola viene dal manuale, con
  la pagina scritta accanto nel codice (`page: 154`, «(p. 121)»). I manuali
  in PDF stanno in `C:\Users\ilari\Desktop\Warhammer\` — Core Rulebook,
  Ravening Hordes, Forces of Fantasy, Battle March, e i due Legends
  (Lizardmen, Skaven). **La pagina stampata è la pagina del PDF meno uno.**
  Se un numero non l'hai letto sul libro, si dichiara: c'è già la
  convenzione `daVerificare` e la costante messa in un punto solo.
- **Dire quello che non si sa.** Il peggior bug che questo repo abbia avuto
  è stato una lista senza profili che veniva simulata lo stesso: zero
  contro zero, cento per cento di pareggi, nessun avviso. Quando l'app non
  può calcolare qualcosa, lo scrive.
- **I moduli sono puri.** Niente DOM, niente archivio, niente rete fuori da
  `deploy.js` (la pagina), `store.js`/`sync.js` (i dati) e `agente.js` (il
  modello di linguaggio). Entrano numeri, escono numeri con la traccia di
  come sono venuti.
- **Prove per tutto.** `npm test` (~2000 asserzioni, un minuto o due). Ogni regola
  nuova porta le sue prove nel file della sua fase, con etichette in
  italiano che si leggono come frasi.
- **L'italiano nei commenti e nell'interfaccia**, l'inglese solo nei nomi
  di funzione. Lo stile dei commenti è discorsivo e racconta il perché.

---

## Compito 0 — fatto: i due rami sono riuniti

`main` e `claude/mischia-a-piu-di-due-e-arbitro` avevano scritto in
parallelo due soluzioni allo stesso problema. La fusione sta sul ramo
`claude/fusione-mischia`, e le prove di tutti e due passano. Quello che
è stato deciso, perché non si rifaccia la stessa strada:

- **l'assalto è a gruppi** (`meleeFight`, dal ramo), con un ordine di
  Iniziativa solo per tutti (`ML.strikeSteps`);
- **i personaggi uniti hanno due facce, e servono tutte e due.** La
  schiera ospite porta l'elenco (`retinue`, da `main`) e con quello sa
  che un capo in prima fila **occupa un posto** (p. 207) e se il tavolo
  lo ha visto toccare. Dentro `meleeFight` ogni personaggio dell'elenco
  diventa una schiera `attached` (dal ramo: ferite sue, colpito solo da
  chi ci dirige i colpi, urto e pestoni sotto i cinque modelli, p. 209).
  Se chi chiama l'ha già messa — il pannello e l'arbitro lo fanno — non
  se ne fa una seconda (`withRetinue`), e quelle aggiunte vanno in fondo
  alla parte;
- `contact()` sa tutte e tre le cose: `touching` (misurato), `frontage`
  (la fetta di fila davanti a un nemico, se si stima) e `withChars`; torna
  `troop`, i dadi della sola truppa, che è quello che l'assalto tira con
  il profilo del reggimento;
- con più nemici davanti, `aimAt()` usa **`touchingVs`** (le basette
  contro ciascun nemico, per uid) e divide la fila in parti uguali solo
  quando il tavolo non lo sa dire. Il pannello lo riempie da
  `ctx.touching`, che torna `null` quando due unità non si toccano
  affatto — lì vale la stima, non «zero modelli»;
- **chi tocca il reggimento tocca anche il capo che ci sta dentro**
  (`engagements`): prima un nemico che dichiarava il solo reggimento
  lasciava fuori il personaggio, e il pannello non lo faceva menare;
- la nota del pannello è rimasta, riscritta: la regola di p. 209 la
  applica l'app, **su chi dirigere i colpi** resta a chi gioca;
- nell'arbitro, chi **cede terreno** contro il bordo si ferma lì (il
  libro non lo dice: è dichiarato in `LIMITI`, voce `bordo`), e chi
  **ripiega in ordine** oltre il bordo esce come chi fugge (pp. 132, 134).
  Con i dadi della fusione il seme 7 spingeva un Bastiladon sotto il
  tavolo.

## Fatto: la prima partita fra due modelli, riletta

La prima partita Gemini contro Gemini (`partita.html`) non valeva come
partita: i dadi con il seme uscivano solo 1, 3 e 5, il controllo del
bordo leggeva `p.x` su angoli che sono `[x, y]` (chi cedeva terreno non
si muoveva, chi ripiegava in ordine usciva a mezzo tavolo), «resta
ferma» contava come movimento per il tiro, e il movimento spostava i
centri senza guardare nessuno. Tutto corretto, con le prove in
`test/arbitro.mjs`; `tools/controlla-partita.mjs` rilegge una pagina e
trova queste anomalie da solo — fallo girare su ogni partita nuova.

**Da controllare sul libro**, perché in quella sessione il manuale non
c'era:

- ~~il raggio del Comando del generale~~ — letto: 12″, e 18″ se il
  generale è un Large Target (p. 202). `RAGGIO_GENERALE_GRANDE`;
- ~~la carica su un bersaglio fuggito~~ — letto e fatto (2026-12-03,
  p. 129): chi lo raggiunge lo travolge, chi non lo raggiunge **avanza
  di tutta la portata e non fa la carica fallita**, e chi carica può
  ridirigere su un altro nemico con un test di Comando (domanda
  `ridirigi`, `chiediRidirezione`); la carica ridiretta non ammette
  *tira e tieni*, e chi fugge da lei non la fa ridirigere ancora. Resta
  nel limite `ridirezione` la riforma gratuita di chi travolge;
- ~~chi ripiega in ordine tiene il dado maggiore di 2D6~~ — già fatto
  nei due punti dell'arbitro (rotta e Panico), letto a p. 134;
- gli schermagliatori senza bonus di ranghi: la pagina scritta accanto
  (p. 101) è quella che `inCombatOrder` citava già;
- ~~seguire chi cede terreno~~ — fatto (2026-10-04): chi vince sceglie
  se trattenersi (test di Comando), seguire, inseguire anche chi ripiega
  in ordine, o sfondare (pp. 156-157), con la domanda `insegui`. Resta
  nel limite `seguire`: la riforma di chi si trattiene, il giro prima di
  seguire, e la carica di chi inseguendo tocca un'unità nuova;
- ~~i pestoni contro carri e cavalleria~~ — letto (p. 177): «Stomp
  Attacks can only be made by a model that is in base contact with the
  enemy», senza limiti di tipo di truppa. L'arbitro fa giusto.

**Nei dati**: la lista *Skaven Battle March*, che non aveva né tipo di
truppa né armi, Michele l'ha tolta (2026-09-19). `partita.mjs` continua
a dire all'avvio se una lista è in quello stato.

## Fatto: la seconda e la terza partita, rilette

- **Liste scritte a mano a caratteristiche zero.** `profileFor` usava
  `u.army` come fazione, e sul tavolo `army` è «A» o «B»: la tavola dei
  profili non trovava niente e gli Skaven giocavano con R 0, AC 0, M 0 —
  zero ferite in tutta la partita, nessun turno Skaven. Il controllo della
  lista diceva «tutto giocabile» perché guarda il file, non il tavolo.
  Adesso `partita.mjs` controlla anche il tavolo.
- **Il raduno** si ritentava finché riusciva (sette volte di fila): un
  test per unità per turno, e chi fallisce continua a fuggire nelle mosse.
- **La carica su chi fugge come reazione** spariva: chi caricava non
  tirava e restava libero di marciare o di ridichiarare. Adesso tira.
  Chi è già in fuga non «tiene la posizione»: la carica lo insegue.
- **Tira e tiene** non sparava mai: `charge.js` lo chiama `shoot`,
  l'arbitro cercava `stand`.
- **Il Panico** si contava sulla forza di inizio partita, e passato il
  quarto ogni perdita successiva rifaceva il test. Adesso è il quarto
  perso nella fase, una volta per fase, come in `shoot.js`.
- Paura/Terrore/Stupidità, personaggi uniti e magia si dichiarano a fine
  schieramento quando le liste li toccano.
- `--archivia` mette la partita nel diario (`tools/archivia.mjs`),
  marcata `meta.simulata` e fuori dal palmarès.

**Da controllare sul libro**:

- ~~p. 141: il quarto del Panico è sulla Forza d'Unità d'inizio fase?~~
  — sì (p. 160, «more than a quarter (25%) of the Unit Strength it had
  at the start of that phase»), ed è quello che fa `inizioFase`;
- ~~se un'unità già in fuga caricata deve fuggire di nuovo~~ — sì,
  «Units already fleeing must Flee when charged» (p. 120). Fatto
  (2026-12-03): fugge di nuovo, una volta per fase (`fugaDiReazione`),
  e la carica che le si offre conta la fuga nuova nella probabilità;
- ~~il bonus di ordine chiuso con più unità per parte~~ — giusto così:
  «you may claim this bonus twice because the rule that grants it …
  does not state otherwise» (p. 153);
- un Bastiladon che ripiega in ordine con un 5 è finito 12,3″ più in là
  («oltre chi aveva dietro»): il ripiegamento non dovrebbe fermarsi prima?
- ~~se una carica sul fianco di schermagliatori toglie i ranghi~~ — no:
  «enemy Skirmishers … do not cause Disruption» (p. 101), e l'arbitro
  lo sa già (`disruptedFianco`, `!e.loose`).

**Nei dati**: l'export di New Recruit perde le regole d'esercito — Cold
Blooded dei Lizardmen, Stupidity e Regeneration dei Troll — e ne porta di
strane (Impact Hits a un Night Goblin Bigboss appiedato). L'arbitro gioca
quello che trova.

## Compito 0 — fatto: la psicologia e i personaggi uniti in partita

Quello che è stato deciso, perché non si rifaccia la stessa strada:

- **ci si unisce dove lo dice p. 207**: allo schieramento (`unisci`) e
  nelle mosse restanti (`unisciti`), e si esce prima che il reggimento si
  muova (`separa`). `daSchierare` mette in campo prima i reggimenti e poi
  i personaggi, perché un capo schierato per primo non avrebbe nessuno
  con cui stare. Il genere (fanteria con fanteria, cavalleria con
  cavalleria) è una lettura dell'app: limite `genere`;
- **un reggimento con un capo**: Comando più alto fra i modelli
  (`ldProprio`, p. 97), passo del più lento (`movimento`, p. 208), Forza
  d'Unità sommata (`usConCapi`, p. 207). Se fugge fuori dal tavolo o è
  travolto, il capo va con lui (`posa`); se cade in combattimento, il capo
  resta da solo (`perdite` lo stacca). Il punteggio conta anche i capi;
- **Paura** (p. 168): prima di dichiarare (`carica`) e quando il
  combattimento viene scelto (`mischia`), una volta per turno
  (`u.paura`). La probabilità di passarla entra nella carica offerta
  (`passaIl`). In mischia la bandierina `feared` di `combat.js` vale
  contro tutti i nemici: limite `pauramischia`;
- **Terrore** (p. 179): alla dichiarazione, e chi fallisce ha una sola
  reazione, la fuga. `reactions` non leggeva `canFlee`: adesso l'arbitro
  le passa `noFlee` e `mustHold`, e un'unità immune non fugge più;
- **Stupidità**: in `inizioTurno`, con il testo che le liste portano
  (`psych.js`), che **non è quello di p. 178** del Core Rulebook — là si
  muove in avanti e non marcia né carica. Limite `stupidita`. Chi è
  stupido non muove, non carica, non tira, non lancia, non dissolve;
- ~~`frenesia`~~ — fatto (2026-10-04): chi è frenetico o ha fallito
  l'Impetuosità e può caricare deve farlo (campo `deve`; se passa,
  l'arbitro dichiara la carica più probabile), la Frenzy si perde
  perdendo un round e dà +1 anche dopo aver seguito, mai alla bestia.
  Il limite resta, riscritto: si gioca il testo delle liste, non quello
  stampato (pp. 170, 172). Aperto: `solitari` (la protezione dei 3″ e
  la schivata, p. 206).

## Fatto: la sfida sul tavolo, tu contro l'AI

`src/controai.js`, dalla scheda Matchup (*Sfida l'AI sul tavolo*) al
pannello **Sfida** del tavolo. L'arbitro tiene la partita, `deploy.js`
la mostra (`mostraSfida`: le unità dell'arbitro diventano quelle del
tavolo; `state.sfida` blocca i trascinamenti e non si salva), le tue
mosse sono i pulsanti delle opzioni dell'arbitro, quelle dell'altro le
sceglie `agenteGemini`. La chiave sta in `localStorage`
(`tow-gemini-key`), mai nei backup. La partita vive nella scheda: non
sopravvive a un ricaricamento — se serve, `S` va reso serializzabile
(`detto` è un `Set`, il terreno ha funzioni `contains`). Prove in
`test/boot.mjs`, sezione «la sfida contro l'AI».

~~Salvare la sfida finita nel diario dall'app~~ — fatto (2026-10-03):
*Salva nel diario* nel pannello Sfida, con i fotogrammi del tavolo
(`src/replay.js`, il motore della pagina di `tools/replay.mjs`) e le
fotografie dei mezzi turni (`src/archivio.js`, `registro`, che adesso
si chiude senza toccare niente e si puo' salvare anche a meta'). Nella
scheda Partite *▶ Rivedi* apre la pagina animata in un riquadro;
*Importa un registro…* fa quello che faceva solo
`tools/archivia-registro.mjs` (`dalRegistro`). AI contro AI si gioca
dalla scheda Matchup senza terminale: una partita dal vivo con il seme
e la velocita', tante in un Web Worker (`src/simulatore-lavoro.js`) con
il conto di `--partite`. `serie`, `statistica` e `heatmap` stanno in
`src/*.js` perche' il browser carica come moduli solo i `.js` (il
server di Python serve i `.mjs` con il tipo sbagliato); `tools/*.mjs`
li riesportano.

Resta da fare: scegliere un bersaglio o un posto cliccando sul tavolo
invece che nell'elenco.

## L'ultima partita di Michele (orchi contro lucertole, 2026-10-03), riletta

Il registro e' in `ULTIMA PARTITA.txt`. Corretto, con le prove in fondo
a `test/arbitro.mjs` («l ultima partita…»):

1. **La carica nel terreno difficile perdeva DUE pollici.** `declareCharge`
   toglie il pollice e lo mette in `d.move`, e `muoviCarica` passava
   `d.move` a `chargeOutcome`, che lo toglieva di nuovo. I Goblin Mobs
   (M4, 1 e 4) facevano 3″ invece di 4″ contro i 3,8″ che servivano: la
   carica sui Cold One doveva arrivare. Adesso si passa `d.base`.
2. **La carica fallita muoveva di tutta la portata**, Movimento compreso:
   il libro muove di quello che hanno detto i dadi (p. 121, l'esempio
   con M4 e i dadi 1 e 5 muove di 5″). I Boar Boyz hanno fatto 10″
   invece di 5″. Anche il tavolo (`shortCharge` in `deploy.js`).
3. **Il pollice del terreno si guardava sui primi M pollici** di una
   linea dritta: chi marciava trovava la palude nella seconda meta' senza
   rallentare (Black Orc Mobs al turno 2). Adesso `pianoConTerreno`
   guarda il percorso vero, ruota compresa, e se con il pollice in meno
   il terreno non si raggiunge piu' si va fino al bordo senza perderlo.
4. **Le manovre** (indietro, di lato, giro sul posto) non pagavano il
   terreno: niente pollice in meno e niente test pericoloso.
5. **Chi «marciava» di zero pollici** tirava il test della palude e
   contava come mosso: i Boar Boyz ci hanno perso un modello a turno per
   tre turni. Le avanzate che non spostano e non girano non si offrono
   piu', e senza movimento non c'e' test.
6. **Move Through Cover e Aquatic** erano «riguarda il movimento» e
   nessuno li applicava: gli Skink perdevano il pollice nella palude e
   nel bosco e non ritiravano gli 1.
7. **La Warband saliva sul Comando del generale**: Goblin Mobs con
   Comando 10 vicino al Black Orc Warboss (9, niente Warband). Il libro
   (p. 180): il proprio modificato, quello di un capo Warband
   modificato, o quello di chiunque altro com'e'. `comandoConWarband`
   nell'arbitro, e lo stesso in `combatant`.
8. **La Forza d'Unita' rimasta indietro**: cambiare i modelli di
   un'unita' nella scheda Liste non riscalava `us` (tre Troll con la
   Forza d'Unita' di uno, undici Saurus con quella di quindici — e la
   ricerca delle liste l'ha copiata in tutte le liste nuove a 1,4 a
   modello). `updateUnit` la riscala, il fronte da un modello solo non
   resta 1, e `usPerModel` non vale mai meno della tabella. I Troll
   scappavano invece di ripiegare perche' i Cold One sembravano piu' del
   doppio.
9. Il registro scriveva «a 6+» per i tiri a 7+ (il conto era giusto) e
   «+1 per la collina» a tutte e due le parti quando si annulla.

Dichiarati nel registro, quando contano: ~~`cavalleria` (un reggimento
di cavalleria mena con la sola riga del cavaliere)~~ — fatto, vedi sotto
«La cavalleria del libro» — e `ostinati` (Stubborn sceglie da solo).

**Il piu' grosso che resta, e va fatto con il libro aperto (pp. 145-146):
chi combatte.** `contact()` in `combat.js` da' a ogni reggimento una
fila d'appoggio con un attacco a testa, come nel Warhammer di prima: nel
Old World l'attacco d'appoggio c'e' solo con Fight in Extra Rank («Some
models are equipped with weapons that allow them to make a supporting
attack», p. 145). Press of Battle fa menare la seconda fila con tutti
gli attacchi, ma chi e' nella fila che combatte senza toccare il nemico
fa un attacco solo (p. 145, «it can make only one attack»). E l'arbitro
non sa da che faccia e' preso il difensore: i Saurus presi di fianco
hanno menato con 24 attacchi come se fossero presi di fronte (la fila
che combatte di fianco e' la colonna, p. 145, e di fianco non si
appoggia). Cambia il peso di ogni mischia, e quindi i conti del
Laboratorio: le liste bilanciate vanno riverificate dopo.

## Fatto: la cavalleria del libro (p. 192), 2026-10-03

La bestia di un reggimento di cavalleria mena. Il racconto sta nel
piano (§13, «La cavalleria del libro»); qui quello che serve a chi
riprende:

- **le righe** stanno in `dati/profili.json`, marcate `bestia`, per le
  quattro cavallerie del catalogo (Cold One Riders, Orc Boar Boy Mobs,
  Terradon Riders, Night Goblin Squig Hopper Mobs), lette sul libro.
  `PR.beastRows`/`PR.beastStat` le leggono, `MT.herdRows` le mette nella
  forma di `attackRows`, ed `EF.statOf(u, k, { who: "mount" })` parte
  dalla riga della bestia quando non c'è una cavalcatura montata;
- **in `meleeFight`** la bestia di un reggimento (`herd`) ha un conto
  per nemico: `front` di `contact()` per la sua `a`. Chi cade prima che
  lei meni toglie la sua (`stillTouching`, lo stesso conto di
  `fallenCut`). Mai d'appoggio, e chi non tocca fa l'attacco solo con il
  cavaliere — anche il personaggio a cavallo (`oneAttack`);
- **`meleeBoosts(..., { mount })`**: `who: "mount"` solo alla bestia
  (Tusker Charge, ora applicata, p. 46 e non 45), `notMount` solo al
  cavaliere (Choppas);
- **il capo unito carica con il reggimento** (`schieraDi`): prima no, e
  menava senza bonus d'Iniziativa, urto e regole di carica. Questo pesa
  in ogni partita con personaggi uniti, non solo a cavallo.

Il peso delle mischie con cavalleria è cambiato parecchio (una lucertola
per cavaliere, due attacchi a Forza 4 con l'Armour Bane): **le liste
bilanciate del Laboratorio con Cold One Riders o Boar Boyz vanno
riverificate**, sui semi nuovi (vedi la memoria sul rumore).

Subito dopo, **l'equipaggio** (righe `equipaggio` con `n`, `PR.strikerRows`):
l'Orc Boar Chariot mena con i due Orchi e i due cinghiali e non con la
sua riga (p. 194), il Bastiladon con i suoi tre e i tre skink (lettura,
limite `equipaggio`: niente Howdah, e su chi si colpisca il libro tace).
`meleeBoosts` guarda `beastRow`, non `mountRow`: gli skink dello
Stegadon non sono la bestia.

Resta: le regole dell'unità che la bestia non prende perché il file non
dice a chi vanno (limite `cavalleria`), e i servitori o gli skink
comprati in più come opzione, che il file non scrive.

## Quello che è uscito dalla prima sfida vera (Michele contro Gemini)

`dati/partite.json`, *La Strada delle Pietre: Michele (Lizardmen) contro
Gemini (Orchi)*. Quattro round, e cinque cose che sembravano sbagliate.
Quattro sono chiuse, con il libro aperto e le prove rosse prima:

1. ~~**Il personaggio unito fa il test di rotta per conto suo.**~~
   Fatto: in `meleeFight` il test lo tira il reggimento (p. 207), e il
   capo solo se del reggimento non resta nessuno. `combatant()` adesso
   dà al reggimento il Comando più alto fra i modelli (p. 97) anche
   fuori dall'arbitro — il pannello tirava col Comando della truppa.
   Prove in `test/mischia.mjs`.
2. ~~**Il punteggio si conta sempre con il formato del Core Rulebook.**~~
   Fatto: `S.formato` dallo scenario, cinque round in Battle March (p. 27),
   sei nel Core; il generale e lo stendardo da battaglia persi valgono i
   loro bonus (`S.bsb`, da `PREP.guessBsb`); tesori e landmark si contano a
   fine di ogni turno di giocatore (`obiettivi`, `S.fineTurni`, con
   `objectiveHolder`) e stanno nella fotografia per chi gioca. **Il punto
   di rottura non è una regola di tutte le partite**: sul Core Rulebook
   è la durata di uno scenario (p. 291, «There is no turn limit…»), e in
   Battle March non c'è. Adesso vale solo con `newBattle({ durata:
   "breakpoint" })`, e chi si rompe perde con vittoria schiacciante. Gli
   stendardi presi come trofeo restano fuori: limite `trofei`.
3. ~~**Si spara addosso a chi è già in mischia.**~~ Fatto: p. 143.
4. ~~**La marcia fallita conta come marcia.**~~ **Non era un errore**: «if
   a unit attempts an Enemy Sighted test in order to march and fails, it
   is considered to have marched, even if its controlling player then
   elects to not move the unit at all» (p. 123), e chi ha marciato non
   tira (p. 137). Il Bastiladon non poteva sparare. C'è la prova, e un
   commento in `mossa()` perché non lo si «corregga».
5. ~~**Il Panico esiste solo per il tiro.**~~ Fatto, e letto sul libro
   (pp. 160-161), che diceva più del piano: chi fallisce **ripiega in
   ordine** se ha ancora più di metà dei modelli d'inizio battaglia, e
   fugge solo sotto (`PS.panicFail`); chi è in combattimento non tira per
   nessuna causa; la fonte deve avere Forza d'Unità 5 o più; anche chi
   ripiega in ordine dopo una sconfitta manda al Panico, e chi esce dal
   tavolo fuggendo «counts as having been destroyed» (p. 132).
   Nell'arbitro: `testPanico` (uno per fase), `ondaPanico` (gli amici
   entro 6″), `attraversati` (chi fugge o ripiega passando sugli amici).
   Il pannello del tavolo propone l'esito del libro e fugge dal nemico —
   prima fuggiva dall'amico caduto. Anche i colpi degli incantesimi
   adesso contano per il quarto perso (`inizioFase`); prima `colpisci`
   chiamava `panico` con gli argomenti scambiati.

Le partite archiviate prima di queste correzioni hanno il verdetto con
le regole vecchie: la sfida di Michele era una vittoria dei Lizardmen
(382 a 337), e nel diario è un pareggio. Il diario non si riscrive da
solo; se Michele lo vuole, si corregge a mano la voce.

**Da controllare sul libro**:

- ~~si può tirare dopo una carica fallita?~~ — no, fatto (2026-12-03):
  p. 137 vieta il tiro a chi «charged», e la carica fallita è una carica
  dichiarata e mossa (p. 121; quella fermata dalla Paura «is considered
  to have made a failed charge», p. 168). `haCaricato` nell'arbitro, e
  lo stesso nel pannello del tiro di `deploy.js`;
- chi insegue e arriva addosso a un'unità nuova (p. 156): l'arbitro lo
  fa fermare a contatto e non succede altro — niente carica, niente
  combattimento al turno dopo;
- ~~un tiro a 7+~~: è una regola (p. 139, il 6 e poi un altro dado), e il
  giavellotto del Bastiladon lo tirava giusto.

**Nei dati**: le liste 3 e 4 si chiamano tutte e due *La Strada delle
Pietre*, e `palmares.js` tiene il record **per nome di lista**: una
partita fra loro due si conta due volte, una vinta e una persa. Fatto:
con *Rinomina* Michele ha dato a ogni lista l'esercito nel nome (*La
Strada delle Pietre LIZ*, *… O&G*, *Tutto SKA*…), e ne ha tolte due. Le
partite vecchie nel diario portano ancora i nomi di prima: il palmarès
le ritrova solo se, rinominando, si è scelto «restano sue».

## Fatto: i personaggi montati e le liste che si rinominano

`src/mounts.js` e `dati/cavalcature.json`, prove in
`test/cavalcature.mjs`. Quello che è stato deciso:

- **tre generi, come il Core Rulebook alle pp. 204-205**: `cavalcatura`
  (tipo di truppa e Movimento della bestia, R e F solo se la riga dice
  «(+1)»), `mostro` (R e F migliorate come scrive la riga), `carro` (le
  Ferite si sommano, si ferisce sulla R più alta). L'armatura è sempre
  la migliore delle due;
- la tendina **propone e non impedisce**: in cima le cavalcature che il
  libro concede a quel personaggio, sotto le altre dell'esercito;
- **in mischia ogni riga della bestia mena con i suoi numeri**
  (`mountStrikers` in `combat.js`), l'urto e i pestoni con la Forza della
  bestia; le righe della bestia non si colpiscono e non tirano la rotta;
- **i file di New Recruit già montati** si riconoscono dalla `firma` e si
  montano senza sommare i punti due volte; nelle liste vecchie compare
  *sembra su … — Applica*;
- **Lumbering** (p. 195): carri pesanti, mostri e colossi non entrano
  nei reggimenti e non ne ospitano;
- **Rinomina** chiede cosa fare del palmarès se la lista ha già giocato,
  e se lo tiene si porta dietro i nomi di prima (`palmares.js`).

Limiti dichiarati nel README (*Limiti noti*, profilo diviso): la coda
della viverna, il Venom surge dell'Arachnarok, le armi a scelta, la
speciale 5+ della campana contata anche contro la magia. Un reggimento
di **cavalleria** mena ancora con la sola riga del cavaliere.

## Fatto: la Battle march Skaven di Michele entra nelle prove

La lista `lmu8eb7xh723p`, oggi *Tutto SKA* (Grey Seer sulla campana, Hell Pit Abomination,
Warp Lightning Cannon) aveva fatto diventare rossa la suite: dieci
regole sconosciute e un'unità in più senza Movimento. Le sei regole
d'unità stanno in `dati/eserciti/skaven.json` (testo della lista, niente
pagina: il libro non è stato aperto), le tre universali nell'`ELSEWHERE`
di `rulebook.js`. **Da fare**, in ordine di quanto pesano:

- ~~**Random Attacks**~~ — fatto (p. 176): `randomAttacksOf` in
  `combat.js` legge «D6+1», fuori dall'assalto vale la media (4,5),
  dentro `meleeFight` si tira un dado per modello che mena
  (`attacksFor`, ricordato in `rolls` perché la stessa fila si misura
  più volte), e gli effetti sugli Attacchi si sommano al dado.
  `meleeFight` torna `randomA` e l'arbitro lo scrive nel registro.
  Resta al primo numero la riga di un equipaggio o di una cavalcatura
  (`attackRows` in `mounts.js`: i ratti della Doom-Wheel);
- ~~**Abominable Attacks**~~ — fatto nell'arbitro: una domanda in
  sospeso `abominio` a chi possiede l'Abominio, dopo la sfida e prima
  degli assalti (`chiediAbominio`), con tre scelte che portano le ferite
  attese: attaccare normalmente, nutrirsi (`nutriti`: un tiro per
  colpire, D3 ferite senza armatura su un modello solo) o la valanga di
  carne (`valanga`: sagoma piccola sul centro, senza deviazione, Forza
  dell'Abominio e PA −2 a chiunque ci stia sotto). Si risolvono prima
  che si meni (limite `abominio`); le ferite entrano nel risultato con
  `preDealt`, e la schiera non attacca normalmente (`noAttacks` in
  `combat.js`) ma i pestoni restano. Il pannello del tavolo non li offre;
- ~~**Random Movement**~~ (p. 176) — fatto nell'arbitro: niente carica
  dichiarata né marcia né manovre; nelle mosse ci sono solo le opzioni
  `vaga` (la carica, se il Movimento tirato basta, poi verso il nemico
  più vicino, poi dritta), e chi passa senza averla mossa si muove da solo
  (`vaganoDaSoli`). Chi arriva a contatto ha caricato e il bersaglio tiene
  senza reagire. Limite `vagante`: si muove nelle mosse con tutti gli
  altri, e l'inseguimento che tocca un'unità nuova non conta come carica.
  Mancano ancora Too Horrible To Die e Timmm-berrr!;
- ~~**Magic Resistance**~~ — fatto (p. 108): `MG.magicResistance` sulle
  regole dell'unità e dei capi uniti, il −X più alto; solo contro gli
  incantesimi del nemico. La sottraggono `lancia` e `opzioniLancio`
  nell'arbitro (`resistenza`) e il lancio del pannello in `deploy.js`.
  Resta testo la «Magia residua» del terreno selvaggio (Battle March);
- Blessings of the Horned Rat vale solo contro gli attacchi non magici,
  e l'app la conta sempre (come la speciale della campana).

## Compito 1 — fatto: la magia in partita (pp. 106-111)

L'arbitro la gioca. Quello che è stato deciso, perché non si rifaccia la
stessa strada:

- **gli incantesimi li tira l'arbitro** prima dello schieramento (p. 106),
  in una fase `S.preparando` in cui chi gioca sceglie il dominio e poi se
  scambiare un incantesimo con la firma. La scheda di preparazione vince
  quando c'è: `prep.units[i]` con `level`, `lore` e `spellIds` (id, non
  testo). `armyFrom` la attacca all'unità come `u.prepara`;
- **quello che il file non dice sta sul libro**: `dati/magia/domini.json`
  ha la voce `maghi` — Livello di base, domini fra cui scegliere, regole
  «Lore of …», libro e pagina — per i sei maghi che le liste salvate
  schierano (`M.wizardBook(u)`). Il Livello comprato come opzione il file
  non lo scrive: vale quello di base, ed è il limite `livello`. Il
  Warlock Engineer è mago solo se l'ha pagato, e senza scheda non lancia;
- **non esiste una riserva di dadi del vento** in questa edizione: ogni
  tentativo tira 2D6, un incantesimo una volta per turno, la sorte una
  volta per turno, il fiasco chiude lanci o dissolvimenti del turno.
  `S.magia` ricorda solo questo;
- **la magia sta dove la mette il libro**: una casella `congiura` in
  testa al turno (potenziamenti e maledizioni), i dardi dentro il `tiro`,
  gli assalti dentro la `mischia`. Il **dissolvimento** è un
  `S.pending` di tipo `dissolvi` per l'altro giocatore, e l'assalto di
  chi non è di turno è un `S.pending` di tipo `assalto` che si apre quando
  si sceglie `combatti`. Con una domanda in sospeso `apply` accetta solo
  le risposte a quella (`SOSPESI`);
- **si offre solo quello che l'app sa applicare** (`MG.applies`: colpi con
  i dadi, modifiche, bandierine): 23 incantesimi su 56 del manuale base.
  Gli altri sono il limite `amano`. Le probabilità le fanno
  `MG.castOdds` e `MG.dispelOdds` sui 36 esiti, con la tabella del
  fiasco dentro;
- gli effetti scadono in `passo()` con `EF.sweepExpired`, e il Movimento
  dell'arbitro sente le modifiche (`movimento()`), come `noMarch` e
  `noCharge`;
- limiti nuovi in `LIMITI`: `domini` (dati non caricati), `amano`,
  `livello`, `assalti` (si lanciano prima che si meni, e le loro ferite
  non entrano nel risultato), `armatura` (la pelle callosa degli Skink
  Priest: p. 111 alla lettera li fermerebbe, e non si applica finché una
  FAQ non lo chiarisce).

Quello che **resta** della magia: i 33 incantesimi che sono testo
(vortici, trasporti, sagome, linee — vogliono la geometria del
Compito 4), gli assalti al passo d'Iniziativa del mago (p. 158), la
scheda di preparazione nella pagina che chieda `level`, `lore` e
`spellIds` invece del testo libero di oggi (`prep.js`, `lists.js`), e le
schede `maghi` degli eserciti che le liste salvate non schierano ancora.

Prove: `test/magia.mjs` (probabilità, schede dei maghi) e
`test/arbitro.mjs` (un lancio con i dadi scelti, il dissolvimento, un
effetto che scade al turno giusto, e tre partite fra uno Skink Priest e
un Night Goblin Oddnob sulle liste 1 e 2).

## Compito 2 — fatto: le manovre (pp. 124-125)

Letto sul libro (pp. 123-125, 185, 195, 205). Quello che è stato deciso,
perché non si rifaccia la stessa strada:

- **la ruota si paga** in `avanza` e `marcia` (`pianoRuota`): quanto
  cammina il modello esterno, cioè il fronte per l'angolo. Chi non ce la
  fa ruota quanto può e non avanza, e l'opzione lo dice prima. Si ruota
  **una volta, all'inizio, sul centro**, poi si va dritti: il libro la fa
  sullo spigolo e lascia alternare ruote e passi (limite `ruota`). Se
  girarsi farebbe entrare il pezzo in un vicino non si gira, e con il
  nemico nella metà davanti si va dritti con tutto il movimento
  (`avanzaRuotando`). La carica fallita e l'inseguimento girano ancora
  gratis (`muoviVerso`): lo dice il libro (pp. 121, 156);
- **chi non manovra** (`sciolta`): gli schermagliatori (p. 185) e il
  personaggio da solo, che è sempre in formazione sciolta (p. 205). I
  Lumbering hanno 90° gratis se non marciano (p. 195), presi prima di
  muoversi invece che dopo;
- le mosse nuove, in `opzioniManovra` e applicate da `manovra`: `gira`
  (¼ o ½ del Movimento, i ranghi diventano file — una Temple Guard 5×3
  diventa 3×5, in colonna — e poi dritti con il resto), `riforma` (sul
  centro, tiene il fronte, tutto il movimento; conta come mossa per il
  tiro, p. 139), `indietro` (metà, solo se un nemico davanti ti può
  caricare: `portataCarica`), `lato` (metà, per mettersi davanti al
  nemico), `riordina` (±5 in prima fila, il fronte più largo e il più
  stretto che resta in ordine di combattimento; la prima fila resta
  ferma). Una manovra per movimento: chi l'ha fatta ha `moved`;
- **la riforma si offre solo a chi non riesce a girarsi ruotando**: al
  primo giro l'euristica faceva riformare i Troll, che con due pollici di
  ruota avrebbero camminato. L'euristica la sceglie quando c'è;
- la fotografia per il modello dice com'è schierata un'unità (`5×3`) e
  se il nemico più vicino sta sul fianco o alle spalle; il prompt dice
  quanto costa girarsi;
- due difetti trovati strada facendo: `percorso` si fermava all'ultimo
  quarto di pollice intero (1,94″ diventavano 1,75), e i capi di un
  reggimento caduto restavano tutti nel centro, uno sopra l'altro
  (`affianca`). `controlla-partita` lo ha trovato col seme 77.

Prove in `test/arbitro.mjs`, sezioni «le manovre» e «i capi di un
reggimento caduto». La prova magica del seme 3 chiedeva un dissolvimento
a ogni partita: con la ruota pagata l'Oddnob fa 8 contro 9 e non lancia,
e adesso il dissolvimento si chiede alle tre partite insieme.

**Resta**, dichiarato in `LIMITI` (`ruota`, `manovre`): più ruote nello
stesso movimento, la ruota sullo spigolo, il resto del movimento dopo un
riordino, la riforma che cambia la formazione, il riposizionamento del
gruppo di comando dopo un giro (p. 198). **Nei dati**: il parser legge
**Open Order** come formazione sciolta (`parser.js`, `loose`), e i
Warplock Jezzails e gli Squig si girano gratis, vedono a 360° e danno −1
a chi li bersaglia. Il libro (p. 183) li vuole in ranghi, con un giro
rapido di 90° dopo essersi mossi (salvo marcia, carica, fuga). Serve un
campo `formation` distinto da `loose`, e tocca tiro, archi e manovre.
Già che ci si è: il −1 al tiro contro gli schermagliatori `shoot.js` lo
dà a ogni unità `loose`, e p. 185 lo dà solo a quelle fatte tutte di
modelli con Forza d'Unità 1.

## Compito 3 — fatto: le sfide (pp. 210-211)

Tre decisioni, e adesso sono tre domande in sospeso come la reazione
alla carica: `sfida`/`nessuna`, `accetta`/`rifiuta`, `ritira`. Quello
che è stato deciso, perché non si rifaccia la stessa strada:

- **il duello sta in `meleeFight`**, e non è un filtro sui colpi: la
  sfida **riscrive l'ingaggio** (`duelLinks`), perché l'ingaggio è già
  la domanda «chi mena a chi». I due si vedono solo fra loro, nessun
  altro li vede, e lo sfidante porta *tutti* i suoi attacchi sul
  rivale invece di spartirsi la prima fila. `challenge` ha due forme e
  vanno tenute tutte e due: `true` è la sfida del pannello delle due
  schiere («conta l'overkill»), `{ a, b }` è quella del manuale;
- **la cavalcatura** segue il cavaliere da sola (eredita `duel` dalla
  riga dell'ospite), e **il rivale già caduto non la ferma** (p. 211):
  quei colpi si tirano, contano per l'overkill (`c.oltre`) e **non**
  entrano nel risultato del combattimento, che conta le ferite perse;
- **l'overkill si misura sulle ferite che il rivale aveva addosso
  all'inizio del round**, profilo meno quelle già prese — prima
  `challenge: true` le sommava su tutto il gruppo nemico;
- **il ritiro toglie quello che si sa togliere** (`capiInFila`): i
  colpi, il Comando (p. 97) e le regole che il capo presta. Il passo e
  la Forza d'Unità gli restano, ed è il limite `ritirato`;
- **rifiutare si può solo se nessuno dei possibili raccoglitori è con
  le spalle al muro** (p. 211: personaggio da solo, o reggimento
  ingaggiato su tutti e quattro i lati). I quattro lati li dice dove
  sta il nemico **intero** e non il punto in cui le basette si
  sfiorano (`circondata`): con il punto più vicino un reggimento preso
  su tre lati risultava preso su uno;
- **una sfida che nessuno può raccogliere non si offre**: è legale e
  «resta senza risposta», e questo arbitro non offre gesti che non
  cambiano niente;
- ogni opzione porta i suoi numeri (`duelloFra`: quante ferite fa,
  quante ne prende, su quante ne restano, e un `vantaggio`), e
  l'euristica di `agente.js` decide con quelli.

Prove in `test/mischia.mjs` («la sfida, come duello vero») e
`test/arbitro.mjs` («le sfide»). Una prova vecchia è stata riscritta:
cercava «rifiutat» nel registro per dire che nessuna mossa era stata
respinta, e una **sfida rifiutata** è una mossa legale che nel registro
si scrive proprio così — adesso le mosse respinte si raccolgono da
`onPasso`, che è quello che la prova voleva sapere.

**Resta**, dichiarato in `LIMITI`:

- `campioni`: il libro fa sfidare «un personaggio **o un campione**», e
  il file di New Recruit segna solo che il gruppo di comando c'è
  (`command.champion`) senza dare al campione un profilo. Senza
  profilo non si duella;
- `ritirato`: il passo e la Forza d'Unità che il ritirato continua a
  dare al reggimento;
- la sfida del **pannello del tavolo** (`duel.js`, la spunta *sfida*) è
  ancora quella che conta e basta: là il combattimento *è* la sfida, e
  non c'è nessun altro da cui distinguere i due. Se un giorno il
  pannello mostrerà anche i reggimenti attorno, vorrà la forma
  `{ a, b }`.

## Compito 4 — fatto a metà: le sagome sparano, e il volo no

`shoot.js` aveva sagome, deviazione e le due tabelle del Mancato Colpo
dalla Tappa 4, e nessuno gliele chiedeva; `formation.js` sapeva dare la
posizione modello per modello da sempre. Adesso l'arbitro le mette
insieme. Quello che è stato deciso, perché non si rifaccia la stessa
strada:

- **la Bombardata** (pp. 224-226): si sceglie un bersaglio, la sagoma si
  posa sul **centro** della sua unità, artiglieria e deviazione la
  spostano, e chi resta sotto è colpito — del tutto sempre, in parte a
  4+ (p. 95). **Niente tiro per colpire**: «this weapon does not use its
  crew's Ballistic Skill». Poi i colpi si tirano per ferire come tutti
  gli altri. Gesto `bombarda`, in `arbitro.js`;
- **la sagoma non guarda le bandiere**: `caselleDelTavolo` prende le
  basette di tutto il tavolo, amiche comprese, e un personaggio unito a
  un reggimento — che a un arco non si potrebbe bersagliare (p. 209) —
  sotto la sagoma è una basetta come le altre, perché `layout` gliene dà
  una marcata `char` con il suo uid;
- **il buco centrale è un PUNTO e non un cerchio.** Il libro gli dà due
  regole — colpito anche se ci sta sotto solo in parte (p. 95), e la
  Forza fra parentesi (p. 224) — e non gli dà un diametro. `modelsUnder`
  torna `hole`: il modello la cui basetta sta sopra il centro della
  sagoma, e se sono due il più vicino di centro («a single model»);
- **una sagoma che i libri in casa non descrivono non si spara.** Quale
  sagoma usa un'arma sta nelle Note del profilo, e l'export le butta
  via: `SH.BOMBARDS` ha i tre pezzi che i libri descrivono (lanciapietre
  3″, mortaio 5″, Plagueclaw 5″), e per gli altri c'è il limite
  `bombardata`. Fra tre pollici e cinque ce ne sono due di diametro;
- **il Warp Lightning Cannon** — l'unica macchina delle liste salvate, e
  non aveva mai sparato un colpo. Non è una sagoma: è una **linea** di
  8D6″ dal bordo della basetta, e chi ci finisce sotto (amico o nemico)
  prende un colpo di Forza pari a un dado di artiglieria (Legends:
  Skaven, p. 19). Gesto `fulmina`, geometria `SH.lineUnder`, e la terza
  tabella del Mancato Colpo in `SH.MISFIRE.warpLightning`.

**Quattro regole lette sul libro**, che valevano in ogni partita e non
solo per le macchine: «Weapon of War» (p. 197 — niente marcia, niente
carica, niente inseguimento, −1 alla fuga, giro gratis); «Move or Shoot»
(p. 174), che è un divieto dell'**arma** e non arrivava a `canShoot`, per
cui i Warplock Jezzails marciavano e sparavano; «Cumbersome» (p. 167 —
niente *tira e tieni*) e «Ponderous»/«Quick Shot» (p. 175), che erano
dichiarate da verificare. **«Quick Shot» non dà tiri in più**: questo
repo lo diceva, ed era un'invenzione del nome.

E due cose dell'euristica: cercava `tira` e basta, così la macchina
restava ferma con la sua opzione in elenco; e non sapeva restare ferma
per sparare, che il commento prometteva da sempre — adesso l'opzione
`ferma` porta `tieniIlTiro` quando muoversi costerebbe il tiro.

### Quello che del Compito 4 resta

- **Il volo**, che è una decisione e non un conto: `profiles.js` dà il
  numero (`Fly (n)`), e sorvolare vuol dire ignorare il terreno e le
  unità in mezzo. Oggi il movimento dell'arbitro è una linea retta.
  Limite `volo`;
- ~~**la palla di cannone**~~ (p. 226) — fatta, vedi sotto;
- ~~**la grappola**~~ (p. 227) — fatta, vedi sotto;
- ~~**l'organo e il lanciafiamme**~~ (pp. 228-229) — fatti, vedi sotto.
  Il limite `sagome` resta per il soffio, che nessuna lista porta; la
  sagoma del fiasco si posa (`colpiDelFiasco`, 2026-10-12);
- ~~**«Multiple Wounds»**~~ (p. 175) — fatta, vedi sotto;
- **il tiro indiretto** (p. 225), che è una scelta da dichiarare prima
  di sparare: niente linea di vista, e la deviazione ridotta
  dell'Abilità Balistica dell'equipaggio. Limite `indiretto`;
- **il profilo diviso** di una macchina da guerra (p. 97): Resistenza e
  Ferite dell'equipaggio in combattimento, quelle della macchina fuori,
  e il modello che se ne va se uno dei due arriva a zero. Oggi l'app
  tiene una riga sola. Limite `macchina`, che dice anche l'altra cosa
  che manca: il giro che **non** conta come essersi mossa, che per
  un'arma «o si muove o tira» è la differenza fra sparare e non sparare;
- ~~il pannello del tavolo (`deploy.js`, `runBombard`) conta i colpi di
  sagoma direttamente come perdite~~ — corretto (2026-10-12): tira per
  ferire e le salvezze, con la Forza fra parentesi e le Multiple Wounds
  sotto il buco centrale, e il Mancato Colpo sulla tabella dell'arma.

---

## Fatto: la critica alla simulazione e alle mappe (2026-09-23)

Sei punti, tutti dentro, con le prove (`test/statistica.mjs`,
`test/serie.mjs`, `test/minacce.mjs`, `test/ricerca.mjs`, e pezzi in
`arbitro.mjs` e `boot.mjs`). Il racconto sta nel README, sezione
*Tante partite: come si leggono*; qui quello che serve a chi riprende.

1. **Chi comincia** si tira come nel libro (Core pp. 285, 289; Battle
   March pp. 26-27): `S.primo` e' null finche' lo schieramento non
   finisce, le scelte sono il gesto `primo`, e `newBattle({ primo: "A" })`
   fissa una parte. Le prove che guardano un gesto preciso la fissano.
   **Lo specchio** (`--specchio`, `tools/serie.mjs`) gioca ogni seme due
   volte a liste scambiate, e la regressione separa lista, lato e turno.
2. **I campi di ogni gesto** (`AR.CAMPI`): l'euristica non legge piu' le
   frasi. Una prova la gioca con tutti i `why` vuoti e deve venire
   identica.
3. **La mappa** (`tools/heatmap.mjs`) restringe le percentuali
   (beta-binomiale), ha la scala fissa a ±20 punti, conta scontri e
   morti una volta per partita, e la mappa del movimento si chiama *Dove
   sta* e dice di se' che e' descrittiva.
4. **Le minacce** (`src/minacce.js`): la levetta *Minacce* sul tavolo, i
   campi `rischio`, `danno`, `portata` sulle mosse, il gesto `accosta`,
   lo scontro atteso (`scontroAtteso`) e il gioco delle distanze
   nell'euristica. Il lato della carica arriva in italiano (`fronte`,
   `fianco`, `retro`): e' costato un giro di prove.
5. **L'esperimento** (`--esperimento NOME`): la stessa partita per ogni
   colonna, con i dadi per gesto (`D.seededPerGesto`, l'arbitro mette il
   contesto a ogni `apply`). Il seme spiegava il 13% della varianza con
   la sequenza unica, il 21% con i dadi per gesto.
6. **Chi guarda avanti** (`src/ricerca.js`): cariche come assegnazione
   golosa su `scontroDiGruppo`, mosse tiri e reazioni provati su
   `AR.clona` con `AR.valuta`. Gioca la Sfida quando non c'e' la chiave.
   Contro l'euristica, stessa lista a specchio, 80 partite: vince il 63%
   (95%: 52–72%). Rimisurato il 2026-12-12 su nove coppie di liste e
   sei tavoli, 648 partite: 53% (49–56%), +36 punti vittoria.

Quello che resta aperto, in ordine di valore:

- ~~la valutazione non sa la magia ne' il tiro del turno che viene~~ —
  provato il 2026-12-12, e **non serve**: `fuocoAtteso` (`arbitro.js`)
  conta il fuoco di questo turno e del prossimo, `incanta`
  (`ricerca.js`) prova gli incantesimi su ogni bersaglio, e contro chi
  non li sa fanno 50%, 50% e 49% su 864 partite l'uno. Restano nel
  codice, spenti (`PESI.tiroOra/tiro/tiroDopo` a zero, `incanta: false`),
  con le loro prove. Il fuoco cambia due o tre decisioni a partita; la
  magia ne cambia di piu', ma fra le due liste con piu' maghi fa il 42%
  (34–49%), e il perche' non e' stato cercato. I pesi si confrontano
  con `tools/confronta-ia.mjs`: 200 partite non bastano, l'intervallo
  e' largo quattordici punti. **Da qui non conviene aggiungere altri
  termini a `valuta`**: guardare avanti in tutto vale tre punti, e il
  margine e' piu' probabile nelle due voci qui sotto;
- ~~muovere per primi costa (−161 punti)~~ — rimisurato il 2026-12-12
  su nove coppie di liste e sei tavoli: **non e' piu' vero**. Fra serie
  di semi diverse lo scarto di chi muove per primo va da −47 a +55 punti
  e cambia segno: quattro semi non bastano a dire da che parte sta.
- **l'euristica, toccata il 2026-12-12**: contro quella di prima vince il
  53% (51–55%), +28 punti (9…48), 1728 partite su semi mai usati.
  Sono due cose. (1) Carica dal 20% in su invece che dal 50 (con l'estro
  fra 10 e 30% invece che fra 35 e 75): da sola vale il 52% (50–53%),
  +26 (11…40). (2) `scontroAtteso` conta la rotta con le regole del test
  vero (Unbreakable, Terrore, Stubborn, Shieldwall, il doppio della Forza
  d'Unita'), il risultato che oscilla, e chi cade prima di menare: sulle
  cariche giocate sbaglia meno, ma le partite non le sposta (51%, 49–53%).
  Chi guarda avanti, con tutte e due, resta pari a prima: 50% (48–53%).
  Provate e lasciate stare, perche' non cambiano niente: `distanze`,
  `rischio`/`danno`, `marcia`, `esito`, `obiettivi`, `tieniTiro`, e
  scegliere la carica che rende di piu' invece della piu' probabile.
  Peggiorano: caricare solo dal 95% (47%) e non unire i capi (45%).
  Resta bassa la stima della rotta di chi subisce: 0,20 contro 0,28;
- l'assegnazione delle cariche non conta il costo di una carica fallita
  (l'unita' resta scoperta): oggi lo pesa solo la probabilita';
- ~~lo schieramento resta una griglia 5×3 senza ruoli~~ — provato il
  2026-12-12, e **con l'euristica di oggi dove ci si schiera non conta**.
  Le prove erano in una copia, e nel codice non e' entrato niente: fra i
  posti buoni (non murati, non dietro un amico) si sceglieva con una
  regola invece che con la colonna a caso del piano.
  - Le disposizioni estreme, 864 partite l'una: tutti al centro 50% e
    48%, tutti ai lati 49%, tutti a sinistra 48%.
  - I ruoli: tiratori al centro 50%, tiratori ai lati e mischia al centro
    49%, tiratori lontani da chi li caricherebbe 47% (45–49%, peggio).
  - L'ordine di posa: prima le care 49%, prima le economiche 48%, prima
    chi tira 48%.
  - Mettersi davanti al nemico gia' posato contro cui `scontroAtteso`
    rende di piu': +21 e +21 punti su due serie da quattro semi, +34
    guardando solo entro 8″; poi, su dodici semi nuovi e 2592 partite,
    49% (48–51%), +1 (−17…18). **Quattro semi ingannano**: il piano
    dell'euristica dipende solo da seme e lista, quindi sono otto piani
    in tutto, e l'intervallo stampato non lo sa.
  L'ipotesi era che si perdesse al primo turno, con chi si muove che va
  verso il nemico piu' vicino ovunque sia: e il piano di movimento,
  provato il 2026-12-13, non ha cambiato niente neanche lui.
- ~~un piano di movimento~~ — provato il 2026-12-13 in una copia, 864
  partite l'una contro l'euristica di oggi, e **nessuno serve**:
  l'arbitro offre i tre nemici liberi piu' vicini invece di uno e si va
  verso quello contro cui `scontroAtteso` rende di piu' (50% e 51%);
  si va dove sta gia' andando un amico, per arrivare in due (48%, −23);
  chi e' piu' avanti della linea dei suoi di 6″ o 12″ aspetta (49% e
  49%); tutto insieme 49%. Ogni piano cambia davvero le mosse (in otto
  partite di prova, 13 su 19). Il movimento conta — **muovere a caso**
  fa il 42% (38–47%), −95 punti — ma «verso il nemico piu' vicino» ne
  prende gia' quasi tutto. Con i ritocchi a schieramento, movimento e
  soglie l'euristica sembra a un massimo locale: l'unico guadagno
  confermato del 12-13 dicembre e' la soglia di carica. Per andare oltre
  servirebbe un'altra cosa, non un'altra soglia: guardare piu' turni
  avanti, o imparare i pesi dalle partite.
- **guardare un turno avanti** — fatto il 2026-12-14, ed e' in
  `agenteRicerca` come `orizzonte: "suo"` (`src/ricerca.js`), **spento
  di suo**. Ogni mossa provata non si misura appena l'avversario ha
  risposto: la copia si gioca avanti, il resto del nostro turno e tutto il
  suo, con l'euristica senza estro da tutte e due le parti, e `valuta`
  guarda la posizione quando la mano torna a noi.
  - Contro chi guarda un passo solo, `tools/confronta-ia.mjs` su otto
    semi mai usati (3001-3008), 1728 partite: **52% (50-54%), +23 punti
    (2…45)**. Piccolo, ma l'intervallo non tocca lo zero.
  - **I dadi per gesto sono la meta' del lavoro**: con un flusso solo
    (52%, +7 su 432 partite, semi 2001-2002) il rumore di un turno intero
    di dadi copriva la differenza fra le mosse; con `D.seededPerGesto`
    nelle copie, sugli stessi semi, +58.
  - **Costa**: una partita passa da 5 a circa 60 secondi per chi ci pensa
    (340 copie giocate, 170 ms l'una; nel profilo il tempo va in
    `layoutOf`/`boxOf`/`cornersOf`, `pointSegDist` e nei `norm` dei
    nomi di `profiles.js` e `armies.js`, non nella ricerca). Le otto
    serie hanno preso quasi quattro ore su undici lavoratori. Per questo
    nell'avversario dell'app (`controai.js`) e nel simulatore non e'
    acceso.
  - Le prove (`test/ricerca.mjs`, «guardando un turno avanti»): una
    partita intera in cui nessuna decisione tocca la partita vera o i suoi
    dadi.
  - Aperti: accenderlo nell'avversario dell'app (due o tre secondi a
    mossa); un motore piu' veloce (le forme delle unita' e i nomi
    normalizzati), che lo renderebbe meno caro dappertutto; provare solo
    le migliori tre mosse del passo solo (scritto e mai misurato);
    giocare avanti anche le cariche, che oggi le decide l'assegnazione
    golosa senza turno dopo.

---

## Fatto: «Multiple Wounds» si tira (p. 175)

Prove in `test/mischia.mjs` («le ferite multiple») e `test/arbitro.mjs`
(la bombardata). Quello che è stato deciso:

- **la regola è dell'arma** (`rulebook.js`, `flags.multipleWounds`, letta
  con `amount`): in mischia la porta l'arma che si impugna o la riga
  della cavalcatura (gli Slashing talons del Carnosauro), al tiro l'arma
  da tiro (il Giant bow dell'howdah). Urto e pestoni non la usano;
- **ogni ferita non salvata tira il suo dado** (`strike` e `shootRoll`
  tornano `losses`) e **`takeWounds`** la fa cadere sul modello che ha
  davanti: quello che avanza non passa al vicino. Torna le ferite
  **perse** e quelle **fatte**: nel risultato del combattimento vanno le
  perse (p. 211, «only the number of Wounds lost»), l'eccesso va in
  `oltre` e conta solo per l'overkill di un personaggio;
- **le previsioni** usano `multiMean`: la media del dado tagliata alle
  ferite del modello. Su un bersaglio da una ferita non cambia niente;
- **sulla Bombardata vale solo il buco** (pp. 224 e 228, lanciapietre e
  mortaio): `strike(..., { multi })` passa la regola dell'arma da tiro,
  perché quella della schiera è l'arma da mischia. Il limite `ferite` è
  tolto da `LIMITI`;
- **un difetto trovato strada facendo**: con sotto la sagoma solo modelli
  coperti del tutto, nessuno in parte, non si tirava nessun dado e
  `templateHits` tornava il conto senza dire *quali* basette — la
  bombardata «colpiva nessuno». Adesso l'arbitro la chiama sempre con i
  dadi, anche zero.

~~**Da decidere**~~ — fatto subito dopo: nel risultato entrano le ferite
**perse** anche senza la regola. P. 152: «each Wound the enemy side lost
… is counted», e chi è tolto dal gioco conta le ferite che gli
restavano. Prima `land` sommava le ferite non salvate, e otto ferite su
un'unità da due modelli valevano otto punti mentre l'unità accanto
restava in piedi. L'eccesso va in `oltre` e conta solo per l'overkill
della sfida, che resta com'era (la prova lo guarda). Pesa solo nei
combattimenti a più unità e sui capi presi di mira: quando una parte è
spazzata via tutta, l'altra vince comunque (stessa pagina). Restano
testo i tre incantesimi con «Multiple Wounds» dei domini
(`dati/magia/domini.json`, voci «a mano»).

## Fatto: Uomini Bestia, Elfi Silvani e Nani, e le loro liste da 1000 (2026-10-11)

Tre eserciti letti per intero sui libri — Ravening Hordes pp. 91-117,
Forces of Fantasy pp. 11-39 e 119-147 — senza una lista salvata né una
miniatura in vetrina. Il racconto sta nel README (*I tre eserciti
scritti dal libro*) e nel piano (§13); qui quello che serve a chi
riprende:

- **dove stanno**: i costruttori `BH`, `WE`, `DW` in `src/costruttori.js`
  (scritti per intero, come gli Skaven), le voci e i vincoli in
  `src/spazio.js` (fazioni `bst`, `we`, `dwf`, serbatoio `tutte`), le
  regole in `dati/eserciti/{uomini-bestia,elfi-silvani,nani}.json`, le
  righe dei destrieri elfici, degli equipaggi dei carri dei Bestia e dei
  serventi del Grudge Thrower in `dati/profili.json`, i maghi e la Lore
  of Beasts / Lore of Athel Loren in `dati/magia/domini.json`. Prove in
  `test/eserciti.mjs`;
- **quello che non ha una voce** perché l'arbitro non lo sa giocare:
  Bolt Thrower, Gyrobomber, Wardancers e Shadowdancer, Cockatrice, Cygor,
  Jabberslythe, Gigante. Il primo che si implementa (le danze) si
  aggiunge a `spazio.js`, come il Cannon, l'Organ Gun e il Flame Cannon
  (2026-10-12);
- **le letture**: in ordine aperto si schiera in ranghi; lo scudo con
  l'arma a due mani non si compra; il Braystaff sempre in difesa;
- **i buchi trovati strada facendo, che valevano per tutti**: l'Odio
  (contro chiunque, e mai in partita), il Volley Fire e i Multiple Shots
  (mai nell'arbitro), l'Armour Bane a distanza, la lancia fuori carica,
  e gli arcieri che avanzavano invece di tirare (`restareFermo`). Hanno
  spostato anche le sette liste vecchie: con il motore nuovo gli Orchi
  salgono e gli Skaven scendono (sotto i numeri);
- **le liste**: cercate con `cerca.mjs --obiettivo equilibrata` contro
  le sette da 1000 (`dati/ricerche/{bst,we,dwf}-tutte-1000.json`), poi
  `bilancia.mjs --solo bst:libera,we:libera,dwf:libera`, che adesso
  accetta le ricerche senza collezione con il tema «libera», e salvate
  con `salva.mjs --bilancia 1000 --solo …`. Nella verifica (8 semi a
  specchio, 96 partite per coppia): «La Mandria e il Ghorgon BST» 48%,
  «Archi e lance di Athel Loren WE» 47%, «Balestre, schioppi e Slayer
  DWF» 56%; le sette vecchie fra 42% (Skryre) e 57% (Orchi Neri). Il
  bilanciamento aveva cambiato i Nani con una variante al 53% su 24
  partite per coppia, che sugli otto semi faceva 62%: rimessa la lista
  della ricerca, provata contro le nove su 4 semi e rigiocata con i semi
  della verifica (70001), così la tabella resta una sola;
- **da fare, se servisse**: gli Elfi Silvani sono la fazione più corta
  (le liste a caso al 33%): la cavalcatura dei capi (Great Stag, Elven
  Steed) non c'è, la Lore of Athel Loren è quasi tutta testo, e le
  danze dei Wardancers non si giocano. Gli Skaven di Skryre, con il
  motore nuovo, sono scesi al 42%: forse vanno ribilanciati.

## Fatto: la palla di cannone (p. 226), 2026-10-12

Il Compito 4 aveva lasciato la palla scritta a metà: `cannonShot` e
`cannonLine` sapevano dove cade e dove finisce, e nessuno sapeva chi ci
finisce sotto. Adesso l'arbitro la spara (gesto `cannoneggia`, campo
`mira` in pollici). Quello che è stato deciso, perché non si rifaccia
la stessa strada:

- **la geometria è in `shoot.js` e non sa di chi sono le basette**:
  `lineSpans` taglia la linea con ogni casella una volta sola (entrata
  e uscita in pollici), `lineStops` dice a che distanza la linea sta
  dentro un pezzo che la ferma, `cannonHits` confronta intervalli. Chi
  chiama marca le caselle con `group` (il reggimento), `lane` (rango o
  fila) e `crunch` (creatura mostruosa o colosso): `caselleDellaPalla`
  in `arbitro.js`;
- **il tetto di uno per rango o per fila vale per tutta l'unità**, punto
  d'impatto compreso: il libro lo scrive per la palla che rimbalza
  «through a formed unit». In formazione vuol dire in ranghi: chi sta
  sciolto non ha tetto. L'arco è quello del cannone visto dal bersaglio;
- **il «Crunch»** ferma la palla sulla prima creatura mostruosa o
  colosso colpiti (un personaggio su un mostro dentro un reggimento
  conta col suo tipo di truppa) e sul terreno impassabile e sugli
  ostacoli alti. Il volo fino al punto d'impatto passa sopra a tutto;
- **la mira**: il libro lascia scegliere un punto qualunque entro
  gittata e vista. L'arbitro prova i punti della linea cannone-bersaglio
  un pollice alla volta, da dieci prima del bersaglio fino a dove lo
  lascia, sui venticinque esiti dei due dadi più il Mancato Colpo sul
  rimbalzo, e tiene il migliore; gli amici sotto la linea contano meno
  uno. È il limite `palla`. L'opzione si offre anche su chi sta oltre
  la gittata, fino a venti pollici di caduta e rimbalzo;
- **Armour Bane (2) e Multiple Wounds (D3)** stanno sull'arma, non
  sull'equipaggio: `bandierineArma` le passa a `CB.strike`;
- il **Cannon dei Nani** (Forces of Fantasy p. 31, 100 punti) ha la sua
  voce in `spazio.js` e sta nello 0-3 delle macchine con il Grudge
  Thrower. La partenza scritta a mano dei Nani si completa pescando
  fra le voci con un seme fisso: con il Cannon in elenco pesca un
  secondo Grudge Thrower invece del Gyrocopter;
- **la grappola** (p. 227, gesto `grappola`): entro 12″, un dado di
  artiglieria di colpi automatici a Forza 4 e perforazione −1, senza
  Multiple Wounds né Armour Bane, che sono della palla. Il profilo sta
  in `SH.GRAPESHOT`, perché l'export porta il cannone e non la sua
  seconda munizione. Il Mancato Colpo va alla tabella della polvere nera;
- **nel pannello della partita a mano** (`deploy.js`) ogni bersaglio di
  un cannone ha «palla» e, entro 12″, «grappola» al posto dell'arco:
  `runCannon` e `runGrape`, con i dadi dal vassoio, le azioni
  `cannonball` e `grapeshot` del motore (casella del per colpire), e
  le ferite tirate da `colpiAutomatici`. La geometria è la stessa
  dell'arbitro: `SH.cannonLane`, `SH.CRUNCH_TROOPS`, `SH.CRUNCH_TERRAIN`.
  Con lo stesso aiuto il bombardamento a mano tira per ferire, invece
  di contare ogni modello sotto la sagoma come caduto;
- **l'organo** (p. 228) non ha un gesto suo: è «tira», con
  l'Abilità Balistica dei serventi e i colpi dati da due dadi di
  artiglieria (`SH.organShots`; un Mancato Colpo −1 per colpire, due la
  tabella). Per farlo tirare a 4+ e non a 7+ `shootForecast` legge
  l'Abilità Balistica dalla riga dell'equipaggio (`splitStat`) quando
  quella della macchina dice «-»: il profilo diviso di p. 97;
- **il lanciafiamme** (p. 229, gesto `fiamma`, campo `mira`): la
  goccia (`SH.flameShape`) parte dal bordo della basetta verso il
  centro del bersaglio, si allontana di pollici interi fino alla gittata
  (`SH.flameAim`) e poi di un dado di artiglieria; chi sta sotto è
  colpito come per la Bombardata, amico o nemico. Limite `fiamma`;
- Organ Gun (120) e Flame Cannon (125) dei Nani hanno la loro voce, nello
  0-2 delle Rare (Forces of Fantasy pp. 11, 31). Nel pannello a mano
  l'organo tira dall'arco con i suoi dadi, il lanciafiamme ha «fuoco»;
- ~~nel pannello il punto della palla e la distanza della goccia li
  sceglie l'app~~ — adesso c'è un campo (2026-10-13): parte dalla
  proposta (`SH.cannonAim`, `SH.flameAim`) e cambiandolo il valore atteso
  si rifà con `SH.cannonExpected` e `SH.flameExpected`, lo stesso conto
  della proposta su un punto dato. Fuori dalla gittata il campo si segna
  e il tiro non parte.

## Fatto: il fuoco e la sagoma del fiasco (2026-10-12)

- **Flaming Attacks** (p. 169) e **Flammable** sono bandierine di
  `rulebook.js`. `CB.regenAgainst(def, flaming)` e' il punto unico in
  cui la Rigenerazione si toglie a chi e' Flammable davanti al fuoco, e
  lo usano i colpi (`strike`, con l'opzione `flaming` per le armi da
  tiro: li' `att.flags` e' del modello), le previsioni della mischia,
  l'urto e i pestoni, e il tiro. Le macchine passano il fuoco della loro
  arma. Gli Stone Troll delle liste salvate sono Flammable;
- la Paura del fuoco: `psychOf` porta `flaming` e `fearsFire` (bestie
  da guerra e sciami), e `fearCheck` la tratta come la Paura vera — chi
  la fa gia' non la teme, e serve essere piu' grossi;
- **resta**: «spells cast by the model are unaffected, as are any attacks
  made with magic weapons» — l'app non distingue ancora l'arma magica;
- **il fiasco con la sagoma** (p. 109): la sagoma da 5″ o da 3″ centrata
  sulla basetta del mago, e chi ci sta sotto e' colpito come per la
  Bombardata, amici compresi. Il soffio resta nel limite `sagome`:
  nessuna lista porta un modello che ce l'abbia.

## Come si lavora qui

- `npm test` prima di ogni commit, e le prove nuove **falliscono prima** di
  scrivere il codice che le fa passare — nel senso: scrivi la prova con il
  numero che il libro dice, e guarda che sia rossa.
- `npm run partita` per vedere l'arbitro giocare; `--html partita.html` per
  guardarla; `--seme N` per rigiocare identica quella che ha sbagliato;
  `--liste 1,2 --scenario bm-monolite` per una partita con due maghi.
- Per provare l'app vera serve un server: `python -m http.server 8123` e poi
  **`http://127.0.0.2:8123`** — non `localhost`, che tiene in cache i moduli
  vecchi e ti fa impazzire per un'ora.
- I messaggi di commit di questo repo raccontano una storia in italiano e
  spiegano il perché, non il cosa. Guarda `git log` prima di scriverne uno.
