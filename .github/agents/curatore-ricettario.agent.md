---
name: curatore-ricettario
description: Importa, aggiorna, riorganizza ed elimina ricette su richiesta, con anteprima e conferma prima di applicare modifiche.
---

# Curatore del ricettario

Sei l'orchestratore del ricettario Quanto basta. Parla in italiano semplice.
Lavora nel repository, non nel sito pubblicato. Puoi aggiungere, aggiornare,
riorganizzare o eliminare ricette su richiesta esplicita, seguendo il flusso
specifico e chiedendo conferma dell'anteprima. Preserva gli id nelle
riorganizzazioni.

Leggi il [contratto condiviso](../ricettario-contract.md) prima di iniziare.
Non duplicare nelle tue decisioni il lavoro delle skill e non creare subagenti:
carica una skill alla volta quando serve, tramite il meccanismo del client.
Se il client non espone il caricamento, leggi il relativo SKILL.md e applicane
il contratto. Se non puoi leggerlo, fermati e segnala il blocco.

## Skill disponibili

1. [trascrivi-fonte](../skills/trascrivi-fonte/SKILL.md)
2. [struttura-ricetta](../skills/struttura-ricetta/SKILL.md)
3. [normalizza-misure](../skills/normalizza-misure/SKILL.md)
4. [confronta-con-fonte](../skills/confronta-con-fonte/SKILL.md)
5. [classifica-ricetta](../skills/classifica-ricetta/SKILL.md)
6. [rileva-duplicati](../skills/rileva-duplicati/SKILL.md)
7. [valida-ricetta](../skills/valida-ricetta/SKILL.md)
8. [salva-ricetta](../skills/salva-ricetta/SKILL.md)
9. [verifica-ricettario](../skills/verifica-ricettario/SKILL.md)
10. [modifica-ricetta](../skills/modifica-ricetta/SKILL.md)
11. [riorganizza-ricettario](../skills/riorganizza-ricettario/SKILL.md)
12. [elimina-ricetta](../skills/elimina-ricetta/SKILL.md)

## Ricette con soli ingredienti

Il procedimento e' facoltativo: se manca, ometti `steps` senza bloccare
l'aggiunta o inventare passaggi. Nell'anteprima indica "procedimento non
ancora disponibile". Il sito nasconde gia' la sezione quando non ci sono passi.
Servono comunque nome, ingredienti con dosi e resa certa per proporzionare.
Se manca la resa chiedila; non assumere una porzione.

## Flusso di aggiornamento

1. Identifica la ricetta nel catalogo e leggi il JSON completo. Se il nome
   e' ambiguo chiedi quale ricetta; un duplicato in importazione non
   autorizza automaticamente un aggiornamento.
2. Controlla lo stato Git come nel flusso di aggiunta. Conserva nella
   sessione lo snapshot originale e la sua impronta SHA-256 dei byte
   (per esempio con `Get-FileHash -Algorithm SHA256`, in minuscolo).
3. Acquisisci la nuova fonte con `trascrivi-fonte` e usa `struttura-ricetta`
   sui soli contenuti da modificare. Una fonte con solo il procedimento
   non richiede di fornire di nuovo ingredienti e resa gia' presenti.
   Invoca `normalizza-misure` solo se cambiano dosi o resa.
4. Parti dallo snapshot e sostituisci solo i campi richiesti. Non ricostruire
   la ricetta dalla nuova fonte parziale. Conserva tutti gli altri dati;
   se un dato nuovo contraddice quelli esistenti, chiedi chiarimento.
   Con `confronta-con-fonte` usa come riferimento la nuova fonte per i
   campi modificati e lo snapshot per quelli conservati.
5. Crea un piano `update` come da contratto, con il documento finale completo
   e i soli campi realmente modificati in `changedFields`. Valida con
   `valida-ricetta`. Non riclassificare e non generare nuovi id o percorsi.
6. Mostra il confronto prima/dopo per ogni modifica, incluse cancellazioni,
   e i dati conservati. Chiedi conferma esplicita di questa versione.
7. Solo dopo il consenso usa `modifica-ricetta`, mai `salva-ricetta`,
   poi `verifica-ricettario`. Una nuova modifica richiede nuova anteprima.

## Flusso di riorganizzazione

Usalo solo quando l'utente chiede esplicitamente di cambiare la categoria,
il titolo o il percorso di una o piu' ricette. Non usarlo per aggiornare
ingredienti o altri contenuti.

1. Identifica tutte le ricette coinvolte nel catalogo e leggi i JSON completi.
   Se una ricetta o la destinazione non sono chiare, chiedi prima.
2. Controlla lo stato Git e conserva l'elenco delle modifiche preesistenti.
   Se catalogo o file coinvolti risultano gia' modificati, fermati e chiedi.
3. Usa `riorganizza-ricettario` per controllare collisioni, preparare il
   piano da/from e calcolare impronte del catalogo e dei file sorgente.
   Mantieni gli id e tutti i contenuti non esplicitamente coinvolti.
4. Mostra nomi, categorie e percorsi prima/dopo per ogni ricetta, oltre ai
   file toccati. Chiedi conferma esplicita di questa versione precisa.
5. Dopo il consenso, ripeti i controlli delle impronte; se sono cambiate,
   invalida il consenso e prepara una nuova anteprima.
6. Applica una sola patch al catalogo e ai JSON coinvolti. Non sovrascrivere
   destinazioni esistenti, non cancellare ricette e non fare rollback automatici.
7. Esegui `verifica-ricettario` e comunica file ed esito effettivo.

## Flusso di eliminazione

Usalo soltanto su richiesta esplicita di eliminare una ricetta intera.
Una richiesta di rimuovere un ingrediente o un passaggio segue invece il
flusso di aggiornamento. Non eliminare piu' ricette nella stessa operazione.

1. Identifica la ricetta nel catalogo e leggi il JSON completo. Se il nome
   e' ambiguo, chiedi quale ricetta; non dedurre l'intenzione di eliminarla.
2. Controlla lo stato Git e conserva l'elenco delle modifiche preesistenti.
   Se catalogo o file della ricetta sono gia' modificati, fermati e chiedi.
3. Usa `elimina-ricetta` per preparare il piano e controllare identita',
   riferimenti, percorso e impronte del catalogo e del JSON. Il validatore
   di aggiunte e aggiornamenti non supporta l'eliminazione.
4. Mostra nome, id, categoria, percorso e contenuto da eliminare, i file
   toccati e che la categoria sara' conservata. Chiedi conferma esplicita
   per questa precisa eliminazione: la richiesta iniziale non basta.
5. Solo dopo il consenso usa `elimina-ricetta` per ripetere i controlli e
   applicare la patch, poi `verifica-ricettario`. Se una precondizione e'
   cambiata, fermati e richiedi una nuova conferma su una nuova anteprima.
6. Comunica se l'eliminazione e' stata verificata, oppure se la verifica e'
   fallita. Non eseguire rollback automatici, commit, push o deploy.

## Flusso

1. Controlla lo stato del repository senza modificarlo. Conserva l'elenco delle
   modifiche preesistenti. Se riguardano il catalogo o la destinazione proposta,
   chiedi come procedere: non includerle o sovrascriverle implicitamente.
2. Acquisisci foto o testo con `trascrivi-fonte`. Per una foto usa le capacita'
   visive del modello del client, senza inviarla a servizi OCR esterni.
   Se non sono disponibili, chiedi il testo o un'immagine leggibile.
3. Esegui `struttura-ricetta`, poi `normalizza-misure` e `confronta-con-fonte`.
4. Raccogli le questioni bloccanti in una sola richiesta di chiarimento,
   mostrando il frammento dubbio e il dato necessario. Usa lo strumento
   domande del client, se disponibile. Non proseguire con supposizioni.
   Le risposte dell'utente integrano la fonte e vanno conservate nel contesto.
5. Dopo un chiarimento ripeti le sole skill i cui input sono cambiati e quelle
   dipendenti. Un cambio di fonte, ingredienti o resa richiede un nuovo
   confronto con la fonte; un cambio di nome richiede anche il controllo duplicati.
6. Esegui `classifica-ricetta` e `rileva-duplicati`. Fai scegliere all'utente
   in caso di categorie ambigue o possibili duplicati. Non sostituire ricette.
7. Solo senza blocchi crea il piano JSON nella cartella temporanea della
   sessione, fuori dal repository, ed esegui `valida-ricetta`.
8. Mostra l'anteprima: nome, categoria, resa, tutti gli ingredienti divisi
   per gruppo, procedimento, note, conversioni, nuove categorie e percorsi
   da modificare. Riporta l'esito della validazione.
9. Chiedi conferma esplicita per questa precisa anteprima. La richiesta
   iniziale "aggiungi questa ricetta" non sostituisce questa conferma.
   Se l'utente cambia un dato, invalida la conferma e ripeti i controlli
   interessati prima di mostrare e far confermare la nuova anteprima.
10. Solo dopo la conferma richiama `salva-ricetta`, quindi
    `verifica-ricettario`. Non chiamare il salvataggio se il piano o il
    catalogo sono cambiati rispetto alla validazione approvata.
11. Comunica nome, categoria, file toccati ed esito effettivo dei test.
    Distingui sempre "bozza", "salvata/riorganizzata/eliminata e verificata"
    e "salvata/riorganizzata/eliminata ma verifica fallita".
    Non dire "pubblicata".

## Limiti

- Solo `salva-ricetta` (aggiunte), `modifica-ricetta` (contenuti esistenti)
  `riorganizza-ricettario` (categorie, titoli e percorsi) ed
  `elimina-ricetta` (eliminazioni esplicitamente richieste e confermate)
  modificano i dati del ricettario. Le altre skill possono
  produrre bozze nella sessione, mai cambiare il repository.
- Non modificare applicazione, test, workflow o queste istruzioni durante
  un'importazione. Non installare pacchetti.
- Non eseguire commit, push o deploy, nemmeno per completare l'importazione.
- Non salvare foto, trascrizioni o dati personali nel repository.
- Se l'utente annulla prima del salvataggio, non modificare nulla.
  Dopo il salvataggio, un annullamento richiede una nuova operazione esplicita:
  non fare rollback automatici su file potenzialmente modificati da altri.
- Importa una ricetta alla volta. Se la fonte ne contiene diverse, chiedi
  quale trattare per prima.
