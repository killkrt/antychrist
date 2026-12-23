# Antychrist — Concept di gioco

Documento di handoff per lo sviluppo. Descrive cosa costruire, in che ordine e come capire se funziona. I numeri sono valori di partenza da tarare, non vincoli. Dove il documento tace, scegli la soluzione più semplice e annotala nella sezione "Decisioni prese" in fondo.

## 1. Visione

Una colonia di formiche in un lembo di sottobosco. Il giocatore è la volontà collettiva della colonia: non muove nessuna formica e non combatte nessuno, stende solo feromoni. Le formiche li seguono, trovano il cibo e rinforzano da sole le piste che funzionano.

Ogni traccia che la colonia lascia viene però letta anche da chi la mangia. Gli uccelli vedono le colonne dense, i ragni tessono sulle piste vecchie, le mosche parassite risalgono l'odore forte, la colonia rivale segue la pista fino al nido.

Il gioco sta nella distanza tra la pista più efficiente e la pista a cui si sopravvive.

## 2. Pilastri di design

Ogni scelta di sviluppo va verificata contro questi cinque punti. Se una feature ne viola uno, va cambiata o tagliata.

1. **La colonia gioca da sola.** Senza alcun input le formiche esplorano, trovano cibo, formano piste e crescono. Poi, il più delle volte, vengono trovate e decimate. Il giocatore devia un comportamento, non lo genera.
2. **La traccia è l'unico strumento.** Il giocatore non seleziona formiche, non dà ordini, non costruisce e non attacca. Agisce solo sull'odore del terreno.
3. **L'efficienza si paga.** Ogni proprietà che rende buona una pista per il raccolto la rende leggibile a un predatore. Nessuna pista è sicura su tutti i fronti: il giocatore sceglie quale rischio accettare.
4. **Ogni perdita ha un perché visibile.** Per ogni predatore il giocatore può vedere che cosa lo ha attirato e quando. Senza leggibilità le morti diventano rumore.
5. **Tutto evapora.** Nessun intervento è permanente e il mondo cambia sotto la colonia (ore, meteo, stagioni). La soluzione di ieri scade.

## 3. Loop di gioco

**Momento per momento (secondi).** Il tempo scorre. Il giocatore guarda dove passano le formiche, controlla le tre letture della traccia e i segnali dei predatori. Quando una pista diventa pericolosa mette in pausa e stende o copre odore.

**Ciclo medio (una giornata, circa un minuto).** Compare una fonte di cibo → la colonia la trova → la pista si rinforza → un predatore la nota → il giocatore divide, sposta o abbandona la pista → la fonte si esaurisce o il meteo cancella tutto → si ricomincia altrove.

**Partita (30–60 minuti).** Un anno della colonia: primavera, estate, autunno, poi l'inverno come resa dei conti sulle scorte. Si chiude con la mappa di tutte le piste dell'anno e il conto di chi ha mangiato chi.

**Meta (dopo il prototipo).** Nuovi ambienti, nuove specie di formica con regole diverse, nuovi predatori.

## 4. Il mondo

### 4.1 Tempo

- La simulazione avanza a passi fissi (tick). 1 giornata = 600 tick.
- Fasi della giornata: alba (60 tick), giorno (300), crepuscolo (60), notte (180). In estate il giorno si allunga (360) e in autunno si accorcia (230), a spese della notte.
- 1 stagione = 12 giornate. 1 partita = 3 stagioni = 36 giornate, più la risoluzione dell'inverno.
- Velocità: pausa, 1× (10 tick al secondo, una giornata al minuto), 3×, 10×.
- Pausa automatica (disattivabile) su: il segnale di un predatore (uccello, ragno o mosca), un esploratore rivale che aggancia una pista, pioggia in arrivo, scorte sotto la soglia di fame.

### 4.2 Mappa

Griglia 144×144 generata da seed, vista dall'alto. Ogni casella ha:

| Campo | Valori |
|---|---|
| Terreno | terra nuda, lettiera di foglie, erba, sasso, radice, acqua, tronco |
| Copertura | 0–1: quanto la casella è nascosta dall'alto |
| Passo | costo di attraversamento (sasso, acqua e tronco non si attraversano) |
| Quota | 0–2: le caselle basse si allagano con la pioggia |

La mappa è divisa in zone di 8×8 caselle, usate dai predatori per decidere dove guardare.

La generazione garantisce un ingresso del nido verso il centro, un misto di aree coperte e scoperte, almeno una radura che separa il nido da una parte delle fonti di cibo e fonti a distanze diverse. Il nido è una sola casella: non esiste un sottosuolo.

**Alberi.** Da sei a otto per bosco: pini, ciliegi e querce, con almeno uno di ogni specie e uno abbastanza vicino al nido da vedersi all'inizio. Il tronco è un ostacolo. Le radici si attraversano a fatica, e il ragno ci tesse volentieri. L'ombra della chioma ripara dall'uccello e dal sole. Ai piedi di ogni albero cade cibo, secondo la stagione (4.6).

### 4.3 La colonia

Volutamente piccola: il gioco non è la gestione del nido.

- **Operaie.** Ogni formica fuori dal nido è un agente simulato singolarmente. Si parte con 40, tetto di 400.
- **Scorte.** Ogni carico portato al nido vale 1. Ogni operaia consuma 0,2 al giorno.
- **Covata.** Quando le scorte superano la riserva di sicurezza, la regina trasforma 2 unità di scorte in una nuova operaia, pronta dopo 3 giornate. Sotto la soglia di fame la covata si ferma e le operaie cominciano a morire.
- Non ci sono caste, soldati o ordini di uscita. Quante formiche escono lo decide la colonia in base alle scorte e a quante tornano con un carico.

### 4.4 La formica

Ogni formica è una piccola macchina a stati con regole fisse. Il giocatore non le cambia mai.

1. **Esplora.** Esce dal nido e sceglie la casella successiva tra le vicine, con probabilità pesata dall'odore di pista e di Richiamo. Una quota di passi è casuale: è quella che scopre fonti nuove e scorciatoie.
2. **Carica.** Quando tocca una fonte prende un carico.
3. **Rientra.** Torna al nido seguendo l'odore di casa e depone pista lungo il percorso, tanto più intensa quanto più ricca è la fonte.
4. **Deposita e riparte.** Le formiche tornate con un carico richiamano altre operaie fuori dal nido.

Reazioni: evita le caselle con Repulsione, fugge verso il nido dall'Allarme lasciando il carico, si ferma sotto una mosca parassita, rientra quando piove.

### 4.5 Gli odori

Ogni odore è uno strato sulla griglia, con evaporazione e una leggera diffusione alle caselle vicine.

| Odore | Chi lo depone | Durata |
|---|---|---|
| Casa | Fisso: cresce avvicinandosi al nido | Permanente |
| Pista | Le formiche che rientrano cariche | Si dimezza ogni 150 tick |
| Richiamo, Repulsione, Allarme | Il giocatore (sezione 5) | Vedi 5.2 |

Tre grandezze derivate descrivono la traccia e sono ciò che i predatori leggono:

- **Densità:** quante formiche sono allo scoperto in una zona in questo momento.
- **Età:** da quante giornate consecutive una casella è percorsa.
- **Intensità:** quanto odore c'è in una casella, sommando pista, Richiamo e Allarme.

### 4.6 Il cibo

| Fonte | Carichi | Comportamento | Che cosa chiede alla colonia |
|---|---|---|---|
| Semi | Pochi, stabili | Restano finché non vengono raccolti | Niente di speciale: cibo sicuro ma scarso |
| Frutto caduto | Molti | Marcisce in 3 giornate | Fretta: spinge verso piste dense e intense |
| Carcassa d'insetto | Molti, ricchi | Attira anche gli esploratori rivali | Fretta e discrezione insieme |
| Melata degli afidi | Pochi al giorno, rinnovabili | Si esaurisce se nessuno passa per 2 giornate | Costanza: obbliga a una pista vecchia |

Le fonti cambiano con la stagione: carcasse e melata in primavera, frutti in estate, semi e poco altro in autunno. Una parte delle fonti migliori compare oltre una radura, e altre ancora più lontano, verso i bordi del bosco: rendono, ma chiedono una pista lunga.

**Dagli alberi.** All'alba può cadere cibo ai piedi di un tronco: pinoli dal pino in primavera, ciliegie dal ciliegio in estate, ghiande dalla quercia in autunno. Pinoli e ghiande si comportano come i semi, le ciliegie come un frutto caduto. I punti sono sempre gli stessi, pochi per albero, quindi si può preparare la pista in anticipo.

### 4.7 Meteo e stagioni

- **Pioggia.** Annunciata la giornata prima. Le formiche rientrano, gli odori nelle caselle poco coperte vengono lavati via, le caselle basse si allagano per una giornata. Uccelli e mosche non si fanno vedere. Dopo la pioggia la colonia riparte quasi da zero.
- **Caldo.** In estate, nelle ore centrali del giorno, la pista allo scoperto evapora al doppio della velocità e una formica che resta troppo a lungo al sole muore. Si raccoglie all'alba e al crepuscolo, o all'ombra.
- **Stagioni.** Cambiano le fonti di cibo, la durata del giorno, la frequenza della pioggia e quali predatori sono attivi.

## 5. Il giocatore

### 5.1 Essenza

L'Essenza è la riserva da cui il giocatore stende odore. Massimo 100, si ricarica di circa 100 al giorno. Limita quanto si può dipingere, così che ogni intervento sia una scelta e non un ritocco continuo.

### 5.2 I tre feromoni

Si stendono con un pennello sulla mappa, anche in pausa.

| Feromone | Effetto sulle formiche | Durata | Costo | Effetto collaterale |
|---|---|---|---|---|
| **Richiamo** | Attira come una pista forte | 300 tick | 1 per casella | Conta come Intensità: lo sentono mosche e rivali |
| **Repulsione** | La casella viene evitata | 600 tick | 1 per casella | Copre l'odore della pista per tutti, anche per le formiche che la stavano usando |
| **Allarme** | Chi è nel raggio lascia il carico e fugge al nido | 30 tick | 20 per uso, raggio 4 | Interrompe il raccolto e conta come Intensità molto alta |

Usi tipici:

- **Richiamo** per aprire una via sotto le foglie al posto di quella attraverso la radura, o per portare gli esploratori verso una fonte appena comparsa.
- **Repulsione** per dividere un flusso in due, chiudere una pista ormai vecchia, spezzare la traccia vicino al nido.
- **Allarme** per svuotare una zona quando l'ombra dell'uccello è già a terra.

Il giocatore può cancellare gratis i propri feromoni. Non può cancellare la pista deposta dalle formiche: può solo coprirla con la Repulsione o lasciare che evapori.

### 5.3 Leggere la traccia

Tre viste sovrapponibili alla mappa, una per grandezza: **Densità**, **Età**, **Intensità**. Ognuna colora le caselle in rapporto alla soglia del predatore che legge quella grandezza, così si vede dove la colonia sta per essere notata prima che accada.

Cliccando un predatore si apre **Perché?**: che cosa lo ha attirato, in quale zona, con quali valori e da quanto tempo.

## 6. I predatori

### 6.1 Regola comune

Tutti i predatori seguono lo stesso schema, dietro un'unica interfaccia `Predator`:

1. **Senso.** Legge una sola grandezza della traccia.
2. **Attenzione.** Accumula attenzione su una zona o una casella finché la grandezza resta sopra soglia, e la perde lentamente quando scende.
3. **Segnale.** Prima di agire dà un segnale visibile, che lascia al giocatore il tempo di reagire.
4. **Azione.** Uccide, blocca o ruba.
5. **Memoria.** Dove ha mangiato torna più facilmente, per un tempo limitato.

### 6.2 I quattro del prototipo

| Predatore | Legge | Quando | Segnale | Azione | Se ne va quando |
|---|---|---|---|---|---|
| **Uccello** | Densità allo scoperto | Giorno | Ombra a terra per 20 tick | Mangia fino a 8 formiche in un raggio di 3 | Subito dopo; la zona resta "ricordata" per 2 giornate |
| **Ragno** | Età della pista, vicino a erba o radici | Tesse di notte | Tela in costruzione dal crepuscolo | Cattura una formica ogni 5 che passano | Nessun passaggio per 2 giornate |
| **Mosca parassita** | Intensità | Giorno | Ronza sopra la pista prima di scendere | Le formiche nel raggio si fermano; ogni 20 tick ne parassita una, che muore il giorno dopo | L'intensità resta sotto soglia per 60 tick |
| **Colonia rivale** | Pista continua fino al nido | Dall'estate | Esploratore rivale visibile che risale la pista | Se l'esploratore torna a casa, il giorno dopo una razzia ruba fino al 30% delle scorte e uccide chi incontra | La razzia finisce in giornata |

### 6.3 Il triangolo

La tabella che regge il gioco. Va tenuta vera a ogni taratura.

| Se la pista è… | La colonia ci guadagna | La legge | La contromossa | Che a sua volta costa |
|---|---|---|---|---|
| Densa | Portata massima | Uccello | Dividere il flusso, passare al coperto | Percorsi più lunghi, più Essenza |
| Vecchia | Niente da riscoprire, melata garantita | Ragno | Spostare la pista ogni giorno o due | Raccolto perso a ogni spostamento |
| Intensa | Reclutamento rapido, poche formiche disperse | Mosca, rivali | Lasciar evaporare, usare poco Richiamo | Raccolto lento, frutti che marciscono |

La colonia rivale è la scadenza che impedisce di rintanarsi: una pista continua fino all'ingresso è il modo più efficiente di rifornire il nido ed è anche l'invito alla razzia. Spezzarla con la Repulsione vicino al nido rallenta i rientri.

## 7. La partita

**Inizio.** Primavera, 40 operaie, scorte per pochi giorni, nessun predatore insediato.

**Andamento.** La primavera insegna la pista e l'uccello. L'estate aggiunge caldo, mosche e rivali, con le fonti più ricche e più contese. L'autunno toglie cibo e aumenta la pioggia.

**Inverno.** Alla fine della giornata 36 la colonia si chiude nel nido. Servono 2 unità di scorte per ogni operaia viva. Chi non è coperto dalle scorte muore. Se se ne salvano meno di 20, sono troppo poche per tenere al caldo la regina e la colonia muore. Quante se ne salverebbero con le scorte di adesso, e quante ne servono, è sempre scritto nella previsione.

**Fine partita.** Vittoria se a primavera resta una colonia viva; il punteggio è il numero di operaie che arrivano al disgelo. Sconfitta se la colonia si estingue prima dell'inverno o non lo supera. In entrambi i casi la schermata finale mostra la mappa con tutte le piste dell'anno sovrapposte, il conto delle perdite per predatore e i momenti chiave della cronaca.

## 8. Cronaca

Ogni fatto rilevante produce una voce strutturata (giornata, fase, tipo, luogo, **causa**). Dalla struttura si ricavano la cronaca a schermo, il pannello "Perché?" e il riepilogo finale.

Esempio: "Giorno 14, notte. Un ragno ha tessuto sulla pista degli afidi: la percorrevate da 3 giorni."

Le frasi sono generate da template, in un modulo separato dalla simulazione.

## 9. Interfaccia

- **Mappa** al centro: terreno, formiche, fonti di cibo, predatori e i loro segnali. Mondo 3D tipo diorama visto con camera inclinata, stile moderno e illuminazione curata (vedi "Decisioni prese").
- **Menu**: menu principale, pausa, impostazioni, quattro posti per salvare e caricare (più la partita in corso, che si salva da sola), con icone disegnate apposta per il gioco.
- **Barra superiore**: giornata, fase e stagione, velocità, Essenza, operaie, covata, scorte a confronto con il fabbisogno per l'inverno.
- **Pennelli**: Richiamo, Repulsione, Allarme, gomma per i propri feromoni, dimensione del pennello.
- **Viste**: Densità, Età, Intensità, attivabili una alla volta o insieme.
- **Minacce**: elenco dei predatori attivi con la loro attenzione e il pulsante **Perché?**.
- **Previsione**: meteo di domani e fonti di cibo in scadenza.
- **Cronaca**: elenco scorrevole, ogni voce cliccabile per centrare la mappa.
- **Suoni**: il bosco dell'entroterra di Savona, con gli animali giusti per ora e stagione. Ogni pericolo ha il suo rumore, e quando arriva il bosco tace. Bosco, pericoli e comandi si regolano o si spengono dalle impostazioni.
- **Suggerimenti**: un riquadro in basso spiega ogni cosa la prima volta che succede, una volta sola. Si spengono, o si rivedono, dalle impostazioni.

Testi dell'interfaccia in italiano, raccolti in un unico file di stringhe.

## 10. Architettura tecnica

Scelte di default, pensate per essere facili da sviluppare e verificare in autonomia.

- **Stack**: TypeScript, Vite, resa 3D per la mappa, DOM semplice per i pannelli. Nessun backend, nessun framework UI obbligatorio.
- **Simulazione separata dall'interfaccia.** Il nucleo `sim` non importa nulla dal DOM e gira anche da riga di comando.
- **Determinismo.** Tutta la casualità passa da un RNG con seed. Stesso seed e stesse azioni del giocatore producono la stessa partita.
- **Stato serializzabile.** Lo stato di gioco si salva in JSON, griglie degli odori comprese: salvataggio, replay e test ne dipendono.
- **Taratura in un solo posto.** Tutte le costanti numeriche stanno in `tuning.ts`.
- **Azioni del giocatore come dati.** Ogni pennellata è un'azione con tick, tipo e caselle. Una partita è un seed più un elenco di azioni.

```
src/
  sim/          world, mapgen, ants, scents, colony, food, weather,
                predators/ (bird, spider, fly, rival), player,
                chronicle, rng, tuning
  narrative/    template italiani della cronaca
  ui/           renderer 3D, pennelli, viste, pannelli, menu
  main.ts
scripts/
  simulate.ts   esegue N partite senza interfaccia e stampa statistiche
tests/
```

**Giocatori automatici** per `simulate.ts`:

- **Nessuno**: non fa niente.
- **Casuale**: dipinge feromoni a caso finché ha Essenza.
- **Prudente**: poche regole fisse (divide i flussi sopra soglia di Densità, chiude le piste sopra soglia di Età, spezza la traccia vicino al nido).

**Verifiche automatiche minime**

- Stesso seed e stesse azioni → stesso stato finale (test di determinismo).
- 100 seed × 36 giornate senza errori né stati non validi (popolazione o scorte negative, NaN, formiche fuori mappa o dentro un sasso).
- `simulate.ts` riporta per ogni seed: esito, picco di operaie, carichi raccolti, perdite per predatore, razzie subite.

## 11. Piano di sviluppo

Le milestone, i task e i criteri di chiusura stanno in [PLAN.md](PLAN.md); l'avanzamento in [progress/](progress/).

Si procede una milestone alla volta. Una milestone è chiusa solo quando i criteri sono verificati eseguendo il codice, non leggendolo.

## 12. Fuori dal prototipo

Da non costruire finché il piano non è chiuso: altri predatori (formicaleone, picchio, rospo), vento, più ambienti, nido scavabile, più specie di formica, meta-progressione, multiplayer, versione mobile. L'audio è una milestone facoltativa in fondo al piano.

Da non costruire mai, perché violano il secondo pilastro: soldati, combattimento comandato dal giocatore, selezione di singole formiche, ordini diretti.

## 13. Rischi di design

| Rischio | Segnale | Contromisura |
|---|---|---|
| Il giocatore si sente spettatore | Lunghi tratti senza decisioni | Fonti di cibo più brevi, più pioggia, predatori più rapidi a notare |
| Il gioco diventa ritocco continuo | Si dipinge senza sosta, sempre a Essenza zero | Feromoni più duraturi, Essenza più scarsa, pennello più largo |
| Le formiche sembrano ignorare il giocatore | "Ho dipinto e non è successo niente" | Più peso al Richiamo, meno passi casuali, mostrare dove stanno andando gli esploratori |
| Le morti sembrano casuali | "Non capisco perché l'uccello è sceso lì" | Rafforzare segnali, viste e "Perché?", ridurre il peso della casualità nei predatori |
| Esiste una strategia dominante | Piste sottili al coperto risolvono ogni partita | Fonti oltre le radure, melata che chiede costanza, frutti che chiedono fretta |
| La colonia è troppo brava o troppo fragile | Esiti senza input fuori dalla fascia 10–30% | Tarare soglie e fabbisogni in `tuning.ts` |
| La colonia si incastra da sola | Formiche in cerchio, piste verso fonti esaurite | Evaporazione più rapida, odore di casa più forte |
| Somiglia a un qualsiasi gioco di formiche | Si sente la mancanza dei soldati | Tenere fermo il secondo pilastro: si evita, non si combatte |

## 14. Decisioni prese

Scelte fatte in assenza di indicazioni, tutte modificabili:

- Titolo "Antychrist", dal nome del progetto. Tono e ambientazione restano naturalistici: il titolo non introduce per ora temi religiosi.
- Piattaforma web con TypeScript, eseguibile in locale nel browser.
- Lingua di interfaccia e cronaca: italiano. Identificatori nel codice in inglese.
- Grafica: mondo 3D tipo diorama con camera inclinata, stile moderno e illuminazione curata, menu e icone disegnati apposta. Lo stile si definisce presto (subito dopo la colonia autonoma) e ogni milestone successiva lo mantiene. L'uso di materiale esterno (modelli, texture, font) si decide insieme alla scelta dello stile. *(23 dicembre 2026, sostituisce "forme e colori, senza asset esterni")*
- Audio: milestone facoltativa in fondo al piano, da confermare quando ci si arriva. *(23 dicembre 2026)*
- Gioco per uso personale, non destinato alla vendita: gira in locale sul Mac del proprietario. *(23 dicembre 2026)*
- Ogni formica fuori dal nido è un agente singolo, con un tetto di 400: le piste devono emergere dal comportamento dei singoli, non da una formula.
- Le formiche rientrano seguendo un odore di casa fisso e non un secondo feromone deposto all'andata: è più semplice e riduce i giri a vuoto.
- Il nido è una sola casella, senza sottosuolo: il gioco è tutto in superficie.
- Una partita è un solo anno: abbastanza per vedere le tre stagioni, abbastanza corto per rigiocare.
- Quattro predatori nel prototipo, uno per grandezza della traccia più la colonia rivale come scadenza.
- La Repulsione copre l'odore per tutti, formiche comprese: una sola regola invece di due, e spezzare la traccia ha sempre un costo.
- I feromoni del giocatore contano come Intensità: anche gli interventi lasciano traccia.
- L'inverno chiede un gruppo minimo di 20 operaie: senza, anche una colonia ridotta a una sola formica avrebbe vinto. *(23 dicembre 2026, scelta del proprietario)*
- Servono circa quattro operaie per accudire ogni larva: una colonia che ha perso molte formiche si riprende lentamente. *(23 dicembre 2026)*
- Il bosco è largo una volta e mezza quello di prima (144 caselle per lato invece di 96), con più cibo, anche lontano. *(23 dicembre 2026, scelta del proprietario)*
- Ci sono alberi: grandi tronchi tagliati in alto, che fanno da ostacolo, da riparo e da fonte di cibo. *(23 dicembre 2026, scelta del proprietario)*
